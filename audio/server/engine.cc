#include "audio/server/engine.h"

#include <algorithm>
#include <chrono>
#include <cmath>
#include <cstring>

#include "audio/engine/builtin/builtin_dsp_node.h"
#include "audio/engine/spectrum_analyser_processor.h"
#include "spdlog/spdlog.h"

namespace ducks::native
{
    NativeEngine::NativeEngine(MessageLoop *messageLoop)
        : shuttingDownFlag_(std::make_shared<std::atomic<bool>>(false)),
          messageLoop_(messageLoop),
          mainProcessor_(std::make_shared<AudioGraph>()),
          mixerSlicer_(std::make_shared<SpectrumAnalyserSlicer>())
    {
        mixerSlicerThread_ = std::thread([this]() {
            while (!mixerSlicerStop_.load(std::memory_order_acquire))
            {
                if (mixerSlicer_ != nullptr)
                {
                    mixerSlicer_->processAvailableFrames();
                }
                std::this_thread::sleep_for(std::chrono::milliseconds(5));
            }
        });

        mixerEngine_.setSpectrumCallback([this](const float *left, const float *right, int numFrames) {
            if (mixerSlicer_ == nullptr || left == nullptr || numFrames <= 0)
            {
                return;
            }
            for (int i = 0; i < numFrames; ++i)
            {
                const float l = left[i];
                const float r = right != nullptr ? right[i] : l;
                mixerSlicer_->pushNextSampleIntoFifo(0.5f * (l + r));
            }
        });

        mixerEngine_.setGraphFactory(
            [this](std::string_view graphId, double sampleRate, int blockSize)
                -> std::unique_ptr<AudioProcessor> {
                std::lock_guard<std::mutex> lock(mutex_);
                const auto it = graphMap_.find(std::string(graphId));
                if (it == graphMap_.end())
                {
                    spdlog::warn("MixerEngine: referenced graph '{}' not found", graphId);
                    return nullptr;
                }
                auto factory = [this, sampleRate, blockSize](
                                   const audio::proto::v1::audio::AudioProcessorGraph::Node &node)
                    -> std::unique_ptr<AudioProcessor> {
                    return pluginRegistry_.createAndRestoreInstance(
                        node.instance(), sampleRate, blockSize);
                };
                auto built = GraphBuilder::buildGraph(it->second, graphMap_, factory);
                if (built != nullptr)
                {
                    built->prepare(sampleRate, blockSize);
                }
                return built;
            });

        deviceController_.setDeviceChangedCallback([this](double sampleRate, int bufferSize) {
            std::shared_ptr<AudioGraph> proc;
            {
                std::lock_guard<std::mutex> lock(mutex_);
                proc = mainProcessor_;
            }
            if (proc != nullptr)
            {
                proc->prepare(sampleRate, bufferSize);
            }
        });
    }

    NativeEngine::~NativeEngine()
    {
        shutdown();
    }

    void NativeEngine::setUseMessageThread(bool enabled)
    {
        useMessageThread_.store(enabled, std::memory_order_release);
    }

    void NativeEngine::setOpenMixerEndpoints(bool openEndpoints) noexcept
    {
        mixerEngine_.setOpenEndpoints(openEndpoints);
    }

    bool NativeEngine::runOnMessageThread(std::function<void()> fn)
    {
        if (shuttingDownFlag_->load(std::memory_order_acquire))
        {
            return false;
        }
        if (!useMessageThread_.load(std::memory_order_acquire) ||
            messageLoop_ == nullptr ||
            !messageLoop_->isEnabled() ||
            messageLoop_->isCurrentThread())
        {
            fn();
            return true;
        }
        return messageLoop_->runSync(std::move(fn));
    }

    void NativeEngine::closeAllPluginWindows()
    {
        std::vector<std::unique_ptr<PluginWindow>> windows;
        {
            std::lock_guard<std::mutex> lock(windowsMutex_);
            windows.swap(activePluginWindows_);
        }
        for (auto &w : windows)
        {
            if (w != nullptr)
            {
                w->close();
            }
        }
    }

    void NativeEngine::shutdown()
    {
        if (shuttingDownFlag_->exchange(true, std::memory_order_acq_rel))
        {
            return;
        }

        mixerSlicerStop_.store(true, std::memory_order_release);
        if (mixerSlicerThread_.joinable())
        {
            mixerSlicerThread_.join();
        }

        mixerEngine_.shutdown();

        if (!useMessageThread_.load(std::memory_order_acquire) ||
            messageLoop_ == nullptr ||
            !messageLoop_->isEnabled() ||
            messageLoop_->isCurrentThread())
        {
            closeAllPluginWindows();
        }

        deviceController_.clearAudioCallback();
        deviceController_.shutdown();

        std::lock_guard<std::mutex> lock(mutex_);
        if (mainProcessor_ != nullptr)
        {
            mainProcessor_->clear();
            mainProcessor_.reset();
        }
        currentlyRunningGraph_.clear();
    }

    void NativeEngine::setConfig(std::shared_ptr<ducks::Config> config)
    {
        std::lock_guard<std::mutex> lock(mutex_);
        cfg_ = std::move(config);
    }

    void NativeEngine::setExtraPluginDirectories(std::vector<std::string> dirs)
    {
        std::lock_guard<std::mutex> lock(mutex_);
        extraPluginDirectories_ = std::move(dirs);
    }

    void NativeEngine::StartAndLoad(int inputChannels, int outputChannels)
    {
        spdlog::info("Starting native audio device controller and loading plugins");
        Start(inputChannels, outputChannels);
        runOnMessageThread([this]() {
            deviceController_.setupDefaultMidiDevices();
            std::lock_guard<std::mutex> lock(mutex_);
            pluginRegistry_.scanPlugins(cfg_.get(), extraPluginDirectories_, false);
        });
    }

    std::string NativeEngine::Start(int inputChannels, int outputChannels)
    {
        std::string result;
        runOnMessageThread([this, inputChannels, outputChannels, &result]() {
            result = deviceController_.initialiseDefaultDevices(inputChannels, outputChannels);
        });
        return result;
    }

    std::vector<DeviceType> NativeEngine::ListAudioDevices(std::string_view typeFilter)
    {
        bool shouldRefresh = false;
        if (!mixerEngine_.isEnabled())
        {
            std::lock_guard<std::mutex> lock(mutex_);
            if (currentlyRunningGraph_.empty())
            {
                const auto now = std::chrono::steady_clock::now();
                if (lastDeviceRefresh_.time_since_epoch().count() == 0 ||
                    now - lastDeviceRefresh_ >= std::chrono::milliseconds(1500))
                {
                    lastDeviceRefresh_ = now;
                    shouldRefresh = true;
                }
            }
        }

        std::vector<DeviceType> deviceTypes;
        std::string filterCopy(typeFilter);
        runOnMessageThread([this, shouldRefresh, filterCopy = std::move(filterCopy), &deviceTypes]() {
            if (shouldRefresh)
            {
                deviceController_.refreshDevices();
            }
            deviceTypes = deviceController_.listAudioDevices(filterCopy);
        });
        return deviceTypes;
    }

    std::string NativeEngine::setAudioDevice(std::string_view type,
                                             std::string_view input,
                                             std::string_view output,
                                             double sampleRate,
                                             int bufferSize)
    {
        std::string errorStr;
        std::string typeCopy(type);
        std::string inputCopy(input);
        std::string outputCopy(output);
        runOnMessageThread([this,
                            typeCopy = std::move(typeCopy),
                            inputCopy = std::move(inputCopy),
                            outputCopy = std::move(outputCopy),
                            sampleRate,
                            bufferSize,
                            &errorStr]() {
            // If Studio Mixer is active and the caller is updating sample rate / buffer size
            // (with matching/empty device), apply directly to the live Mixer master stream.
            if (mixerEngine_.isEnabled() && (sampleRate > 0.0 || bufferSize > 0))
            {
                std::string mixerErr;
                if (!mixerEngine_.setPreferredAudioSetup(sampleRate, bufferSize, &mixerErr))
                {
                    errorStr = std::move(mixerErr);
                }
                return;
            }
            if (sampleRate > 0.0 || bufferSize > 0)
            {
                (void)mixerEngine_.setPreferredAudioSetup(sampleRate, bufferSize, nullptr);
            }
            errorStr = deviceController_.setAudioDevice(typeCopy, inputCopy, outputCopy, sampleRate, bufferSize);
        });
        return errorStr;
    }

    std::optional<CurrentDeviceInfo> NativeEngine::CurrentAudioDeviceInfo() const
    {
        if (auto mixerInfo = mixerEngine_.activeMasterDeviceInfo(); mixerInfo.has_value())
        {
            return mixerInfo;
        }
        return deviceController_.currentAudioDeviceInfo();
    }

    std::vector<PluginDescription> NativeEngine::getPluginListCopy(bool forceRescan)
    {
        std::vector<PluginDescription> copy;
        runOnMessageThread([this, forceRescan, &copy]() {
            std::lock_guard<std::mutex> lock(mutex_);
            if (forceRescan || !pluginRegistry_.hasScannedExternalPlugins())
            {
                pluginRegistry_.scanPlugins(cfg_.get(), extraPluginDirectories_, forceRescan);
            }
            copy = pluginRegistry_.getPluginListCopy();
        });
        return copy;
    }

    std::unique_ptr<AudioProcessor> NativeEngine::getPluginInstance(std::string_view name,
                                                                    double rate,
                                                                    int blockSize)
    {
        std::unique_ptr<AudioProcessor> instance;
        std::string nameCopy(name);
        runOnMessageThread([this, nameCopy = std::move(nameCopy), rate, blockSize, &instance]() {
            std::lock_guard<std::mutex> lock(mutex_);
            instance = pluginRegistry_.createInstance(nameCopy, rate, blockSize);
        });
        return instance;
    }

    std::optional<PluginDescription> NativeEngine::getPlugin(std::string_view name) const
    {
        std::lock_guard<std::mutex> lock(mutex_);
        return pluginRegistry_.findPlugin(name);
    }

    GraphBuilder::PluginNodeFactory NativeEngine::makePluginNodeFactoryUnlocked() const
    {
        return [this](const audio::proto::v1::audio::AudioProcessorGraph::Node &node)
                   -> std::unique_ptr<AudioProcessor> {
            const auto [sampleRate, blockSize] = deviceController_.audioSetupOrDefault();
            return pluginRegistry_.createAndRestoreInstance(node.instance(), sampleRate, blockSize);
        };
    }

    uint32_t NativeEngine::stringToUint(std::string_view s) noexcept
    {
        return GraphBuilder::hashNodeId(s);
    }

    AudioGraph::NodeId NativeEngine::stringToNodeID(std::string_view str) noexcept
    {
        return GraphBuilder::toNodeId(str);
    }

    audio::proto::v1::audio::AudioProcessorGraph NativeEngine::GenerateWrapperGraph(std::string_view id)
    {
        return GraphBuilder::buildWrapperGraph(id);
    }

    namespace
    {
        bool connectionsEqual(
            const audio::proto::v1::audio::AudioProcessorGraph::Connection &a,
            const audio::proto::v1::audio::AudioProcessorGraph::Connection &b)
        {
            return a.from().nodeid() == b.from().nodeid() &&
                   a.from().channel() == b.from().channel() &&
                   a.from().ismidi() == b.from().ismidi() &&
                   a.to().nodeid() == b.to().nodeid() &&
                   a.to().channel() == b.to().channel() &&
                   a.to().ismidi() == b.to().ismidi();
        }

        audio::proto::v1::audio::AudioProcessorGraph deduplicateGraphConnections(
            const audio::proto::v1::audio::AudioProcessorGraph &graph)
        {
            audio::proto::v1::audio::AudioProcessorGraph clean;
            clean.set_id(graph.id());
            for (const auto &node : graph.nodes())
            {
                clean.add_nodes()->CopyFrom(node);
            }
            for (const auto &con : graph.connections())
            {
                bool duplicate = false;
                for (const auto &existing : clean.connections())
                {
                    if (connectionsEqual(existing, con))
                    {
                        duplicate = true;
                        break;
                    }
                }
                if (!duplicate)
                {
                    clean.add_connections()->CopyFrom(con);
                }
            }
            return clean;
        }
    } // namespace

    bool NativeEngine::CreateGraph(const audio::proto::v1::audio::AudioProcessorGraph &graph)
    {
        if (graph.id().empty())
        {
            return false;
        }
        const auto cleanGraph = deduplicateGraphConnections(graph);
        bool changed = true;
        {
            std::lock_guard<std::mutex> lock(mutex_);
            const auto it = graphMap_.find(cleanGraph.id());
            if (it != graphMap_.end() &&
                it->second.SerializeAsString() == cleanGraph.SerializeAsString())
            {
                changed = false;
            }
            else
            {
                graphMap_[cleanGraph.id()] = cleanGraph;
            }
        }
        if (changed)
        {
            mixerEngine_.rebuildGraphUsers(cleanGraph.id());
        }
        return true;
    }

    void NativeEngine::attachGraphAudioCallbackUnlocked()
    {
        std::shared_ptr<AudioGraph> proc = mainProcessor_;
        if (proc == nullptr)
        {
            deviceController_.clearAudioCallback();
            return;
        }

        const auto [sampleRate, blockSize] = deviceController_.audioSetupOrDefault();
        const int maxBlock = std::max(blockSize, 4096);
        callbackBuffer_.resize(2, maxBlock);
        callbackMidi_.reserve(256);
        proc->prepare(sampleRate, maxBlock);

        deviceController_.setAudioCallback(
            [this, proc](const float *const *inputs,
                         int numInputChannels,
                         float *const *outputs,
                         int numOutputChannels,
                         int numFrames,
                         const MidiBuffer &midi) {
                if (numFrames <= 0)
                {
                    return;
                }
                const int n = std::min(numFrames, 4096);
                callbackBuffer_.setNumSamplesNoAlloc(n);
                callbackBuffer_.clear();

                if (inputs != nullptr && numInputChannels > 0)
                {
                    if (inputs[0] != nullptr)
                    {
                        callbackBuffer_.copyFrom(0, inputs[0], n);
                    }
                    if (numInputChannels > 1 && inputs[1] != nullptr)
                    {
                        callbackBuffer_.copyFrom(1, inputs[1], n);
                    }
                    else if (inputs[0] != nullptr)
                    {
                        callbackBuffer_.copyFrom(1, inputs[0], n);
                    }
                }

                callbackMidi_ = midi;
                proc->process(callbackBuffer_, callbackMidi_);

                if (outputs != nullptr && numOutputChannels > 0)
                {
                    const float *outL = callbackBuffer_.getReadPointer(0);
                    const float *outR = callbackBuffer_.getReadPointer(1);
                    if (outputs[0] != nullptr && outL != nullptr)
                    {
                        std::memcpy(outputs[0], outL, static_cast<size_t>(n) * sizeof(float));
                    }
                    if (numOutputChannels > 1 && outputs[1] != nullptr && outR != nullptr)
                    {
                        std::memcpy(outputs[1], outR, static_cast<size_t>(n) * sizeof(float));
                    }
                    for (int ch = 2; ch < numOutputChannels; ++ch)
                    {
                        if (outputs[ch] != nullptr)
                        {
                            std::memset(outputs[ch], 0, static_cast<size_t>(n) * sizeof(float));
                        }
                    }
                }
            });
    }

    bool NativeEngine::EnableGraph(std::string_view id, std::string *errorOut)
    {
        bool ok = false;
        std::string idCopy(id);
        runOnMessageThread([this, idCopy = std::move(idCopy), errorOut, &ok]() {
            std::lock_guard<std::mutex> lock(mutex_);
            if (graphMap_.find(idCopy) == graphMap_.end())
            {
                spdlog::error("Unable to find specified graph: {}", idCopy);
                if (errorOut != nullptr)
                {
                    *errorOut = "Graph not found: " + idCopy;
                }
                return;
            }

            deviceController_.clearAudioCallback();
            if (!mixerEngine_.isEnabled() && deviceController_.isSuspended())
            {
                deviceController_.resumeStreams();
            }

            if (mainProcessor_ == nullptr)
            {
                mainProcessor_ = std::make_shared<AudioGraph>();
            }
            const auto wrapper = GraphBuilder::buildWrapperGraph(idCopy);
            GraphBuilder::populateGraph(*mainProcessor_, wrapper, graphMap_, makePluginNodeFactoryUnlocked(), mixerSlicer_);

            attachGraphAudioCallbackUnlocked();
            currentlyRunningGraph_ = idCopy;
            ok = true;
        });
        return ok;
    }

    AudioProcessorGraphMap NativeEngine::ListGraphs() const
    {
        std::lock_guard<std::mutex> lock(mutex_);
        return graphMap_;
    }

    bool NativeEngine::GetCurrentGraph(audio::proto::v1::audio::AudioProcessorGraph *graph) const
    {
        if (graph == nullptr)
        {
            return false;
        }
        std::lock_guard<std::mutex> lock(mutex_);
        if (currentlyRunningGraph_.empty())
        {
            return false;
        }
        return generateProtoGraphUnlocked(currentlyRunningGraph_, graph);
    }

    bool NativeEngine::GenerateProtoGraph(std::string_view id,
                                          audio::proto::v1::audio::AudioProcessorGraph *graph) const
    {
        if (graph == nullptr)
        {
            return false;
        }
        std::lock_guard<std::mutex> lock(mutex_);
        return generateProtoGraphUnlocked(id, graph);
    }

    bool NativeEngine::generateProtoGraphUnlocked(std::string_view id,
                                                  audio::proto::v1::audio::AudioProcessorGraph *graph) const
    {
        const auto it = graphMap_.find(std::string(id));
        if (it == graphMap_.end())
        {
            spdlog::error("Unable to find specified graph: {}", id);
            return false;
        }
        graph->CopyFrom(it->second);
        if (auto *liveGraph = getGraphUnlocked(id))
        {
            GraphBuilder::snapshotPluginStates(*liveGraph, graph);
        }
        return true;
    }

    AudioGraph *NativeEngine::getGraphUnlocked(std::string_view id) const
    {
        if (mainProcessor_ == nullptr)
        {
            return nullptr;
        }
        auto *nested = mainProcessor_->getNodeForId(GraphBuilder::toNodeId(id));
        if (nested == nullptr)
        {
            return nullptr;
        }
        return dynamic_cast<AudioGraph *>(nested->getProcessor());
    }

    AudioGraph *NativeEngine::getGraph(std::string_view id)
    {
        std::lock_guard<std::mutex> lock(mutex_);
        return getGraphUnlocked(id);
    }

    AudioGraph::Node *NativeEngine::getNodeUnlocked(std::string_view nodePath) const
    {
        if (mainProcessor_ == nullptr || nodePath.empty())
        {
            return nullptr;
        }
        const auto parts = GraphBuilder::splitNodePath(nodePath);
        if (parts.size() == 1)
        {
            return mainProcessor_->getNodeForId(GraphBuilder::toNodeId(parts[0]));
        }
        if (parts.size() != 2)
        {
            spdlog::error("Must provide a nodeid in form 'node' or 'graph.node': {}", nodePath);
            return nullptr;
        }
        auto *graphProc = getGraphUnlocked(parts[0]);
        if (graphProc == nullptr)
        {
            return nullptr;
        }
        return graphProc->getNodeForId(GraphBuilder::toNodeId(parts[1]));
    }

    AudioGraph::Node *NativeEngine::getNode(std::string_view nodePath)
    {
        std::lock_guard<std::mutex> lock(mutex_);
        return getNodeUnlocked(nodePath);
    }

    bool NativeEngine::setNodeParam(std::string_view nodePath, std::string_view param, float value)
    {
        const auto parts = GraphBuilder::splitNodePath(nodePath);
        bool updatedMain = false;
        {
            std::lock_guard<std::mutex> lock(mutex_);
            auto *node = getNodeUnlocked(nodePath);
            if (node != nullptr && node->getProcessor() != nullptr)
            {
                updatedMain = node->getProcessor()->setParameterByName(param, value);
            }
            // Keep stored proto graph parameters in sync so subsequent live cable/node
            // edits (which rebuild Mixer strip graphs from graphMap_) preserve knob tweaks.
            if (parts.size() == 2)
            {
                if (auto git = graphMap_.find(std::string(parts[0])); git != graphMap_.end())
                {
                    for (auto &protoNode : *git->second.mutable_nodes())
                    {
                        if (protoNode.id() == parts[1] && protoNode.has_instance())
                        {
                            bool foundParam = false;
                            for (auto &p : *protoNode.mutable_instance()->mutable_parameters())
                            {
                                if (p.name() == param)
                                {
                                    p.set_value(value);
                                    foundParam = true;
                                    break;
                                }
                            }
                            if (!foundParam)
                            {
                                auto *added = protoNode.mutable_instance()->add_parameters();
                                added->set_name(std::string(param));
                                added->set_value(value);
                            }
                            break;
                        }
                    }
                }
            }
        }
        if (parts.size() == 2)
        {
            mixerEngine_.syncGraphNodeParam(parts[0], parts[1], param, value);
        }
        if (!updatedMain)
        {
            spdlog::debug("Parameter '{}' not updated on main graph node '{}'", param, nodePath);
        }
        return updatedMain;
    }

    std::shared_ptr<SpectrumAnalyserSlicer> NativeEngine::getSlicer() const
    {
        return mixerSlicer_;
    }

    void NativeEngine::setSpectrumTapSource(std::string_view sourceId)
    {
        mixerEngine_.setSpectrumTapSource(std::string(sourceId));
    }

    void NativeEngine::addMidiDevice(std::string_view device)
    {
        std::string deviceCopy(device);
        runOnMessageThread([this, deviceCopy = std::move(deviceCopy)]() {
            deviceController_.addMidiDevice(deviceCopy);
        });
    }

    void NativeEngine::ToggleMidiDevice(std::string_view device, bool enabled)
    {
        std::string deviceCopy(device);
        runOnMessageThread([this, deviceCopy = std::move(deviceCopy), enabled]() {
            deviceController_.toggleMidiDevice(deviceCopy, enabled);
        });
    }

    std::vector<MidiDeviceInfo> NativeEngine::listMidiDevices()
    {
        return AudioDeviceController::listMidiDevices();
    }

    bool NativeEngine::launchPluginEditor(
        std::string_view id,
        const audio::proto::v1::audio::AudioProcessorGraph::GUIData::Position &pos,
        std::shared_ptr<EditSession> session,
        std::string *errorOut)
    {
        const auto parts = GraphBuilder::splitNodePath(id);
        if (parts.size() != 2)
        {
            if (errorOut != nullptr)
            {
                *errorOut = "Node ID must be in form 'graphId.nodeId'";
            }
            return false;
        }

        const std::string graphId(parts[0]);
        const std::string nodeId(parts[1]);
        std::shared_ptr<AudioProcessor> procShared;
        audio::proto::v1::audio::AudioProcessorGraph::Node protoSnapshot;

        {
            std::lock_guard<std::mutex> lock(mutex_);
            auto *node = getNodeUnlocked(id);
            if (node == nullptr || node->processor == nullptr)
            {
                if (errorOut != nullptr)
                {
                    *errorOut = "Node not found: " + std::string(id);
                }
                return false;
            }
            if (!node->processor->hasEditor())
            {
                if (errorOut != nullptr)
                {
                    *errorOut = "Plugin does not provide a native editor window: " + node->processor->getName();
                }
                return false;
            }
            procShared = node->processor;

            if (const auto graphIt = graphMap_.find(graphId); graphIt != graphMap_.end())
            {
                for (const auto &n : graphIt->second.nodes())
                {
                    if (n.id() == nodeId)
                    {
                        protoSnapshot = n;
                        break;
                    }
                }
            }
            if (protoSnapshot.id().empty())
            {
                protoSnapshot.set_id(nodeId);
            }
        }

        auto onSaved = [this, graphId](std::string_view savedNodeId, std::string_view stateBase64) {
            std::lock_guard<std::mutex> lock(mutex_);
            auto it = graphMap_.find(graphId);
            if (it == graphMap_.end())
            {
                return;
            }
            for (auto &n : *it->second.mutable_nodes())
            {
                if (n.id() == savedNodeId)
                {
                    n.mutable_instance()->set_state(stateBase64.data(), stateBase64.size());
                    break;
                }
            }
        };

        auto flag = shuttingDownFlag_;
        const int posX = pos.x();
        const int posY = pos.y();

        auto openWindow = [this,
                           procShared = std::move(procShared),
                           protoSnapshot = std::move(protoSnapshot),
                           posX,
                           posY,
                           session,
                           onSaved = std::move(onSaved),
                           flag]() mutable {
            if (flag->load(std::memory_order_acquire))
            {
                if (session != nullptr)
                {
                    session->markClosed();
                }
                return;
            }

            auto onClosed = [this](PluginWindow *closedWin) {
                std::lock_guard<std::mutex> lock(windowsMutex_);
                activePluginWindows_.erase(
                    std::remove_if(activePluginWindows_.begin(),
                                   activePluginWindows_.end(),
                                   [closedWin](const std::unique_ptr<PluginWindow> &w) {
                                       return w.get() == closedWin;
                                   }),
                    activePluginWindows_.end());
            };

            auto window = std::make_unique<PluginWindow>(std::move(procShared),
                                                         std::move(protoSnapshot),
                                                         posX,
                                                         posY,
                                                         session,
                                                         std::move(onSaved),
                                                         std::move(onClosed));
            std::string openErr;
            if (!window->open(&openErr))
            {
                spdlog::error("Failed opening native VST3 plugin window: {}", openErr);
                if (session != nullptr)
                {
                    session->markClosed();
                }
                return;
            }
            window->bringToFront();
            std::lock_guard<std::mutex> lock(windowsMutex_);
            activePluginWindows_.push_back(std::move(window));
        };

        if (useMessageThread_.load(std::memory_order_acquire) &&
            messageLoop_ != nullptr &&
            messageLoop_->isEnabled() &&
            !messageLoop_->isCurrentThread())
        {
            messageLoop_->postAsync(std::move(openWindow));
        }
        else
        {
            openWindow();
        }
        return true;
    }

    bool NativeEngine::AddNode(std::string_view id,
                               const audio::proto::v1::audio::AudioProcessorGraph::Node &node,
                               std::string *errorOut)
    {
        bool ok = false;
        std::string idCopy(id);
        runOnMessageThread([this, idCopy = std::move(idCopy), &node, errorOut, &ok]() {
            std::lock_guard<std::mutex> lock(mutex_);
            auto it = graphMap_.find(idCopy);
            if (it == graphMap_.end())
            {
                if (errorOut != nullptr)
                {
                    *errorOut = "Graph not found: " + idCopy;
                }
                return;
            }

            if (auto *graphProc = getGraphUnlocked(idCopy))
            {
                const auto kind = GraphBuilder::nodeKindForProtoType(node.type());
                std::unique_ptr<AudioProcessor> processor;
                if (kind == AudioGraph::NodeKind::Processor)
                {
                    processor = GraphBuilder::createProcessorForNode(
                        node, graphMap_, makePluginNodeFactoryUnlocked(), mixerSlicer_);
                    if (processor == nullptr)
                    {
                        if (errorOut != nullptr)
                        {
                            *errorOut = "Failed to instantiate processor for node: " + node.id();
                        }
                        return;
                    }
                }
                graphProc->addNode(node.id(), std::move(processor), kind);
            }

            it->second.add_nodes()->CopyFrom(node);
            ok = true;
        });
        if (ok)
        {
            mixerEngine_.rebuildGraphUsers(id);
        }
        return ok;
    }

    bool NativeEngine::DeleteNode(std::string_view id,
                                  const audio::proto::v1::audio::AudioProcessorGraph::Node &node,
                                  std::string *errorOut)
    {
        bool ok = false;
        std::string idCopy(id);
        runOnMessageThread([this, idCopy = std::move(idCopy), &node, errorOut, &ok]() {
            std::lock_guard<std::mutex> lock(mutex_);
            auto it = graphMap_.find(idCopy);
            if (it == graphMap_.end())
            {
                if (errorOut != nullptr)
                {
                    *errorOut = "Graph not found: " + idCopy;
                }
                return;
            }

            if (auto *graphProc = getGraphUnlocked(idCopy))
            {
                graphProc->removeNode(GraphBuilder::toNodeId(node.id()));
            }

            int index = -1;
            auto &protoGraph = it->second;
            for (int i = 0; i < protoGraph.nodes_size(); ++i)
            {
                if (protoGraph.nodes(i).id() == node.id())
                {
                    index = i;
                    break;
                }
            }
            if (index < 0)
            {
                if (errorOut != nullptr)
                {
                    *errorOut = "Node not found: " + node.id();
                }
                return;
            }

            protoGraph.mutable_nodes()->SwapElements(index, protoGraph.nodes_size() - 1);
            protoGraph.mutable_nodes()->RemoveLast();
            ok = true;
        });
        if (ok)
        {
            mixerEngine_.rebuildGraphUsers(id);
        }
        return ok;
    }

    bool NativeEngine::AddConnection(std::string_view id,
                                     const audio::proto::v1::audio::AudioProcessorGraph::Connection &con,
                                     std::string *errorOut)
    {
        bool ok = false;
        bool mutated = false;
        std::string idCopy(id);
        runOnMessageThread([this, idCopy = std::move(idCopy), &con, errorOut, &ok, &mutated]() {
            std::lock_guard<std::mutex> lock(mutex_);
            auto it = graphMap_.find(idCopy);
            if (it == graphMap_.end())
            {
                if (errorOut != nullptr)
                {
                    *errorOut = "Graph not found: " + idCopy;
                }
                return;
            }

            // Idempotent: ignore duplicate connections so repeated events never stack ghost edges.
            for (const auto &existing : it->second.connections())
            {
                if (connectionsEqual(existing, con))
                {
                    ok = true;
                    return;
                }
            }

            if (auto *graphProc = getGraphUnlocked(idCopy))
            {
                AudioGraphNodeMap nodeMap;
                nodeMap[con.from().nodeid()] = graphProc->getNodeForId(GraphBuilder::toNodeId(con.from().nodeid()));
                nodeMap[con.to().nodeid()] = graphProc->getNodeForId(GraphBuilder::toNodeId(con.to().nodeid()));
                const auto mapped = GraphBuilder::mapConnection(nodeMap, con);
                if (!mapped || !graphProc->addConnection(*mapped))
                {
                    if (errorOut != nullptr)
                    {
                        *errorOut = "Unable to connect nodes";
                    }
                    return;
                }
            }

            it->second.add_connections()->CopyFrom(con);
            ok = true;
            mutated = true;
        });
        if (mutated)
        {
            mixerEngine_.rebuildGraphUsers(id);
        }
        return ok;
    }

    bool NativeEngine::DeleteConnection(std::string_view id,
                                        const audio::proto::v1::audio::AudioProcessorGraph::Connection &con,
                                        std::string *errorOut)
    {
        bool ok = false;
        std::string idCopy(id);
        runOnMessageThread([this, idCopy = std::move(idCopy), &con, errorOut, &ok]() {
            std::lock_guard<std::mutex> lock(mutex_);
            auto it = graphMap_.find(idCopy);
            if (it == graphMap_.end())
            {
                if (errorOut != nullptr)
                {
                    *errorOut = "Graph not found: " + idCopy;
                }
                return;
            }

            if (auto *graphProc = getGraphUnlocked(idCopy))
            {
                AudioGraphNodeMap nodeMap;
                nodeMap[con.from().nodeid()] = graphProc->getNodeForId(GraphBuilder::toNodeId(con.from().nodeid()));
                nodeMap[con.to().nodeid()] = graphProc->getNodeForId(GraphBuilder::toNodeId(con.to().nodeid()));
                if (const auto mapped = GraphBuilder::mapConnection(nodeMap, con))
                {
                    graphProc->removeConnection(*mapped);
                }
            }

            auto *conns = it->second.mutable_connections();
            int removed = 0;
            for (int i = conns->size() - 1; i >= 0; --i)
            {
                if (connectionsEqual(conns->Get(i), con))
                {
                    conns->SwapElements(i, conns->size() - 1);
                    conns->RemoveLast();
                    ++removed;
                }
            }
            if (removed == 0)
            {
                if (errorOut != nullptr)
                {
                    *errorOut = "Connection not found";
                }
                return;
            }

            ok = true;
        });
        if (ok)
        {
            mixerEngine_.rebuildGraphUsers(id);
        }
        return ok;
    }

    void NativeEngine::StopGraph()
    {
        runOnMessageThread([this]() {
            closeAllPluginWindows();
            deviceController_.clearAudioCallback();
            std::lock_guard<std::mutex> lock(mutex_);
            if (mainProcessor_ != nullptr)
            {
                mainProcessor_->clear();
            }
            currentlyRunningGraph_.clear();
        });
    }

    std::vector<ducks::AudioAppInfo> NativeEngine::ListAudioApps() const
    {
        return ducks::listRunningAudioApps();
    }

    bool NativeEngine::SetMixerState(const audio::proto::v1::audio::MixerState &state, std::string *errorOut)
    {
        // Lock-free fast path for fader drags, mute, solo, mono, fxBypass, and route updates:
        // avoids hopping to the Win32 MessageLoop thread and never blocks the real-time audio callback.
        if (state.enabled() && mixerEngine_.tryFastUpdate(state))
        {
            return true;
        }

        bool mixerUsesAsio = false;
        for (const auto &strip : state.strips())
        {
            if (strip.sourcekind() == audio::proto::v1::audio::MIXER_SOURCE_DEVICE &&
                isAsioDeviceType(strip.devicetype()) &&
                !strip.devicename().empty())
            {
                mixerUsesAsio = true;
                break;
            }
        }
        if (!mixerUsesAsio)
        {
            for (const auto &bus : state.buses())
            {
                if (isAsioDeviceType(bus.devicetype()) && !bus.devicename().empty())
                {
                    mixerUsesAsio = true;
                    break;
                }
            }
        }

        if (state.enabled())
        {
            bool hasRunning = false;
            {
                std::lock_guard<std::mutex> lock(mutex_);
                hasRunning = !currentlyRunningGraph_.empty();
            }
            if (hasRunning)
            {
                StopGraph();
            }
        }

        bool ok = false;
        runOnMessageThread([this, &state, mixerUsesAsio, errorOut, &ok]() {
            if (state.enabled())
            {
                const auto curDev = deviceController_.currentAudioDeviceInfo();
                const bool controllerOnAsio = curDev.has_value() && isAsioDeviceType(curDev->type);
                if (mixerUsesAsio || controllerOnAsio)
                {
                    // Yield the main AudioDeviceController stream so Studio Mixer can own
                    // the exclusive ASIO hardware driver via SharedAsioDuplexEndpoint.
                    deviceController_.suspendStreams();

                    // If Mixer is requesting an ASIO driver that wasn't visible at startup
                    // (e.g. another app like Voicemeeter just released its exclusive ASIO lock),
                    // re-probe PortAudio before opening the shared ASIO master stream.
                    if (mixerUsesAsio && mixerEngine_.sharedAsioEndpointCount() == 0)
                    {
                        const auto asioHost = findHostApiIndex(paASIO);
                        bool missingAsioDevice = (asioHost < 0);
                        if (!missingAsioDevice)
                        {
                            for (const auto &strip : state.strips())
                            {
                                if (strip.sourcekind() == audio::proto::v1::audio::MIXER_SOURCE_DEVICE &&
                                    isAsioDeviceType(strip.devicetype()) &&
                                    !strip.devicename().empty() &&
                                    findDeviceByName(asioHost, strip.devicename(), false, false) == paNoDevice)
                                {
                                    missingAsioDevice = true;
                                    break;
                                }
                            }
                        }
                        if (!missingAsioDevice)
                        {
                            for (const auto &bus : state.buses())
                            {
                                if (isAsioDeviceType(bus.devicetype()) &&
                                    !bus.devicename().empty() &&
                                    findDeviceByName(asioHost, bus.devicename(), false, false) == paNoDevice)
                                {
                                    missingAsioDevice = true;
                                    break;
                                }
                            }
                        }
                        if (missingAsioDevice)
                        {
                            deviceController_.refreshDevices();
                        }
                    }
                }
                ok = mixerEngine_.applyState(state, errorOut);
            }
            else
            {
                ok = mixerEngine_.applyState(state, errorOut);
                if (deviceController_.isSuspended())
                {
                    deviceController_.resumeStreams();
                }
            }
        });
        return ok;
    }

    audio::proto::v1::audio::MixerState NativeEngine::GetMixerState() const
    {
        return mixerEngine_.getState();
    }

    audio::proto::v1::audio::MixerMetersResponse NativeEngine::GetMixerMeters() const
    {
        return mixerEngine_.getMeters();
    }

    audio::proto::v1::audio::NodeMetersResponse NativeEngine::GetNodeMeters(std::string_view graphId) const
    {
        audio::proto::v1::audio::NodeMetersResponse resp;
        std::lock_guard<std::mutex> lock(mutex_);
        const std::string targetId = graphId.empty() ? currentlyRunningGraph_ : std::string(graphId);
        if (targetId.empty())
        {
            return resp;
        }
        auto *liveGraph = getGraphUnlocked(targetId);
        if (liveGraph == nullptr)
        {
            return resp;
        }
        const auto graphIt = graphMap_.find(targetId);
        if (graphIt == graphMap_.end())
        {
            return resp;
        }
        for (const auto &protoNode : graphIt->second.nodes())
        {
            auto *liveNode = liveGraph->getNodeForId(GraphBuilder::toNodeId(protoNode.id()));
            if (liveNode == nullptr || liveNode->getProcessor() == nullptr)
            {
                continue;
            }
            if (auto *builtinNode = dynamic_cast<builtin::BuiltinDspNode *>(liveNode->getProcessor()))
            {
                auto *entry = resp.add_nodes();
                entry->set_nodeid(protoNode.id());
                entry->set_pluginname(protoNode.instance().name());
                entry->set_gainreductiondb(builtinNode->getGainReductionDb());
            }
        }
        return resp;
    }

    audio::proto::v1::audio::MicCheckResponse NativeEngine::MicCheckControl(
        audio::proto::v1::audio::MicCheckAction action)
    {
        audio::proto::v1::audio::MicCheckResponse resp;
        std::lock_guard<std::mutex> lock(mutex_);
        if (mainProcessor_ == nullptr)
        {
            resp.set_phase("idle");
            return resp;
        }
        auto *node = mainProcessor_->getNodeForId(GraphBuilder::toNodeId(GraphBuilder::kMicCheck));
        auto *mc = node != nullptr ? dynamic_cast<MicCheckProcessor *>(node->getProcessor()) : nullptr;
        if (mc == nullptr)
        {
            resp.set_phase("idle");
            return resp;
        }
        switch (action)
        {
        case audio::proto::v1::audio::MIC_CHECK_RECORD:
            mc->startRecord();
            break;
        case audio::proto::v1::audio::MIC_CHECK_LOOP:
            mc->startLoop();
            break;
        case audio::proto::v1::audio::MIC_CHECK_STOP:
            mc->stop();
            break;
        case audio::proto::v1::audio::MIC_CHECK_CALIBRATE:
            mc->startCalibrate();
            break;
        case audio::proto::v1::audio::MIC_CHECK_STATUS:
        default:
            break;
        }
        const auto s = mc->getStatus();
        resp.set_phase(s.phase);
        resp.set_progress(s.progress);
        resp.set_durationsec(s.durationSec);
        resp.set_noisefloordb(s.noiseFloorDb);
        resp.set_speechrmsdb(s.speechRmsDb);
        resp.set_speechpeakdb(s.speechPeakDb);
        resp.set_suggestedgatethresholddb(s.suggestedGateThresholdDb);
        resp.set_suggestedcompthresholddb(s.suggestedCompThresholdDb);
        resp.set_suggestedcompmakeupdb(s.suggestedCompMakeupDb);
        resp.set_suggesteddenoisestrength(s.suggestedDenoiseStrength);
        resp.set_hasrecording(s.hasRecording);
        return resp;
    }

    bool NativeEngine::PlaySoundboardClip(std::string_view clipId,
                                          std::string_view filePath,
                                          float volume,
                                          std::string *errorOut)
    {
        return mixerEngine_.playSoundboardClip(clipId, filePath, volume, errorOut);
    }

    void NativeEngine::StopSoundboardClips(std::string_view clipId)
    {
        mixerEngine_.stopSoundboardClips(clipId);
    }

    ducks::AppRouteResult NativeEngine::RouteAppToDevice(uint32_t pid, std::string_view deviceName) const
    {
        return ducks::routeAppToDevice(pid, deviceName);
    }

    ducks::SystemDefaultAudioDevices NativeEngine::GetSystemDefaultAudioDevices() const
    {
        return ducks::getSystemDefaultAudioDevices();
    }

    ducks::AppRouteResult NativeEngine::SetSystemDefaultAudioDevice(ducks::SystemDefaultRole role,
                                                                    std::string_view deviceName) const
    {
        return ducks::setSystemDefaultAudioDevice(role, deviceName);
    }

    ducks::VirtualDriverDetection NativeEngine::GetVirtualDriverStatus()
    {
        const auto types = ListAudioDevices();
        std::vector<std::string> names;
        for (const auto &t : types)
        {
            for (const auto &d : t.inputs)
            {
                names.push_back(d.name);
            }
            for (const auto &d : t.outputs)
            {
                names.push_back(d.name);
            }
        }
        return ducks::VirtualDriverBridge::detectVirtualDevices(names);
    }
} // namespace ducks::native
