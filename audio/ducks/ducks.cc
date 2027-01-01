#include "ducks.h"

#include <chrono>
#include <future>

#include "spdlog/spdlog.h"

#include "builtin/builtin_dsp_node.h"
#include "spectrum_analyser_processor.h"

namespace ducks
{
    Ducks::Ducks()
        : shuttingDownFlag(std::make_shared<std::atomic<bool>>(false)),
          mainProcessor(std::make_unique<juce::AudioProcessorGraph>()),
          mixerSlicer(std::make_shared<SpectrumAnalyserSlicer>())
    {
        mixerEngine.setGraphFactory(
            [this](std::string_view graphId, double sampleRate, int blockSize)
                -> std::unique_ptr<juce::AudioProcessorGraph> {
                std::lock_guard<std::mutex> lock(mutex);
                auto it = graphMap.find(std::string(graphId));
                if (it == graphMap.end())
                {
                    return nullptr;
                }
                auto factory = [this, sampleRate, blockSize](
                                   const audio::proto::v1::audio::AudioProcessorGraph::Node &node)
                    -> std::unique_ptr<juce::AudioProcessor> {
                    return pluginRegistry.createAndRestoreInstance(node.instance(), sampleRate, blockSize);
                };
                return GraphBuilder::buildGraph(it->second, graphMap, factory);
            });

        mixerEngine.setSpectrumCallback(
            [slicer = mixerSlicer](const float *left, const float *right, int numFrames) {
                if (slicer == nullptr || left == nullptr || right == nullptr || numFrames <= 0)
                {
                    return;
                }
                for (int i = 0; i < numFrames; ++i)
                {
                    slicer->pushNextSampleIntoFifo(0.5f * (left[i] + right[i]));
                }
                slicer->useTimeSlice();
            });
    }

    Ducks::~Ducks()
    {
        shutdown();
    }

    void Ducks::setUseMessageThread(bool enabled)
    {
        useMessageThread.store(enabled);
    }

    bool Ducks::runOnMessageThread(std::function<void()> fn)
    {
        if (shuttingDownFlag->load())
        {
            return false;
        }

        if (!useMessageThread.load() || juce::MessageManager::existsAndIsCurrentThread())
        {
            fn();
            return true;
        }

        auto promise = std::make_shared<std::promise<void>>();
        auto future = promise->get_future();
        auto flag = shuttingDownFlag;

        juce::MessageManager::callAsync([fn = std::move(fn), promise, flag]() mutable {
            if (!flag->load())
            {
                fn();
            }
            promise->set_value();
        });

        while (future.wait_for(std::chrono::milliseconds(50)) != std::future_status::ready)
        {
            if (shuttingDownFlag->load())
            {
                return false;
            }
        }
        return true;
    }

    void Ducks::shutdown()
    {
        if (shuttingDownFlag->exchange(true))
        {
            return;
        }

        if (!useMessageThread.load() || juce::MessageManager::existsAndIsCurrentThread())
        {
            activePluginWindows.clear(true);
        }

        mixerEngine.shutdown();

        std::lock_guard<std::mutex> lock(mutex);
        deviceController.shutdown(&player, &player);
        player.setProcessor(nullptr);
        mainProcessor.reset();
        currentlyRunningGraph.clear();
    }

    void Ducks::setConfig(std::shared_ptr<Config> config)
    {
        std::lock_guard<std::mutex> lock(mutex);
        cfg = std::move(config);
    }

    void Ducks::setExtraPluginDirectories(std::vector<std::string> dirs)
    {
        std::lock_guard<std::mutex> lock(mutex);
        extraPluginDirectories = std::move(dirs);
    }

    void Ducks::StartAndLoad(int inputChannels, int outputChannels)
    {
        spdlog::info("Starting device manager and loading plugins");
        Start(inputChannels, outputChannels);
        runOnMessageThread([this]() {
            std::lock_guard<std::mutex> lock(mutex);
            deviceController.setupDefaultMidiDevices(&player);
            pluginRegistry.scanPlugins(cfg.get(), false, extraPluginDirectories);
        });
    }

    std::string Ducks::Start(int inputChannels, int outputChannels)
    {
        std::string result;
        runOnMessageThread([this, inputChannels, outputChannels, &result]() {
            std::lock_guard<std::mutex> lock(mutex);
            result = deviceController.initialiseDefaultDevices(inputChannels, outputChannels);
        });
        return result;
    }

    std::vector<DeviceType> Ducks::ListAudioDevices(std::string_view typeFilter)
    {
        std::vector<DeviceType> deviceTypes;
        std::string filterCopy(typeFilter);
        runOnMessageThread([this, filterCopy = std::move(filterCopy), &deviceTypes]() {
            std::lock_guard<std::mutex> lock(mutex);
            deviceTypes = deviceController.listAudioDevices(filterCopy);
        });
        return deviceTypes;
    }

    std::string Ducks::setAudioDevice(std::string_view type,
                                      std::string_view input,
                                      std::string_view output)
    {
        std::string errorStr;
        std::string typeCopy(type);
        std::string inputCopy(input);
        std::string outputCopy(output);
        runOnMessageThread([this, typeCopy = std::move(typeCopy), inputCopy = std::move(inputCopy),
                            outputCopy = std::move(outputCopy), &errorStr]() {
            std::lock_guard<std::mutex> lock(mutex);
            errorStr = deviceController.setAudioDevice(typeCopy, inputCopy, outputCopy);
        });
        return errorStr;
    }

    std::optional<CurrentDeviceInfo> Ducks::CurrentAudioDeviceInfo() const
    {
        std::lock_guard<std::mutex> lock(mutex);
        return deviceController.currentAudioDeviceInfo();
    }

    std::vector<juce::PluginDescription> Ducks::getPluginListCopy(bool forceRescan)
    {
        std::vector<juce::PluginDescription> copy;
        runOnMessageThread([this, forceRescan, &copy]() {
            std::lock_guard<std::mutex> lock(mutex);
            if (forceRescan || !pluginRegistry.hasScannedExternalPlugins())
            {
                pluginRegistry.scanPlugins(cfg.get(), forceRescan, extraPluginDirectories);
            }
            else
            {
                spdlog::debug("Plugins already loaded, using cache");
            }
            copy = pluginRegistry.getPluginListCopy();
        });
        return copy;
    }

    std::unique_ptr<juce::AudioProcessor> Ducks::getPluginInstance(std::string_view name,
                                                                   double rate,
                                                                   int blockSize)
    {
        std::unique_ptr<juce::AudioProcessor> instance;
        std::string nameCopy(name);
        runOnMessageThread([this, nameCopy = std::move(nameCopy), rate, blockSize, &instance]() {
            std::lock_guard<std::mutex> lock(mutex);
            instance = pluginRegistry.createInstance(nameCopy, rate, blockSize);
        });
        return instance;
    }

    std::optional<juce::PluginDescription> Ducks::getPlugin(std::string_view name) const
    {
        std::lock_guard<std::mutex> lock(mutex);
        return pluginRegistry.findPlugin(name);
    }

    GraphBuilder::PluginNodeFactory Ducks::makePluginNodeFactoryUnlocked() const
    {
        return [this](const audio::proto::v1::audio::AudioProcessorGraph::Node &node)
                   -> std::unique_ptr<juce::AudioProcessor> {
            if (!deviceController.isInitialised())
            {
                spdlog::error("Device manager is null while creating plugin node: {0}", node.id());
                return nullptr;
            }
            const auto [sampleRate, blockSize] = deviceController.audioSetupOrDefault();
            return pluginRegistry.createAndRestoreInstance(node.instance(), sampleRate, blockSize);
        };
    }

    juce::uint32 Ducks::stringToUint(std::string_view s) noexcept
    {
        return GraphBuilder::hashNodeId(s);
    }

    juce::AudioProcessorGraph::NodeID Ducks::stringToNodeID(std::string_view str) noexcept
    {
        return GraphBuilder::toNodeId(str);
    }

    audio::proto::v1::audio::AudioProcessorGraph Ducks::GenerateWrapperGraph(std::string_view id)
    {
        return GraphBuilder::buildWrapperGraph(id);
    }

    bool Ducks::CreateGraph(const audio::proto::v1::audio::AudioProcessorGraph &graph)
    {
        if (graph.id().empty())
        {
            return false;
        }
        {
            std::lock_guard<std::mutex> lock(mutex);
            graphMap[graph.id()] = graph;
        }
        mixerEngine.rebuildGraphUsers(graph.id());
        return true;
    }

    bool Ducks::EnableGraph(std::string_view id, std::string *errorOut)
    {
        bool ok = false;
        std::string idCopy(id);
        runOnMessageThread([this, idCopy = std::move(idCopy), errorOut, &ok]() {
            std::lock_guard<std::mutex> lock(mutex);
            if (graphMap.find(idCopy) == graphMap.end())
            {
                spdlog::error("Unable to find specified graph: {0}", idCopy);
                if (errorOut != nullptr)
                {
                    *errorOut = "Graph not found: " + idCopy;
                }
                return;
            }

            deviceController.detachAudioCallback(&player);

            if (mainProcessor == nullptr)
            {
                mainProcessor = std::make_unique<juce::AudioProcessorGraph>();
            }
            const auto wrapper = GraphBuilder::buildWrapperGraph(idCopy);
            GraphBuilder::populateGraph(*mainProcessor, wrapper, graphMap, makePluginNodeFactoryUnlocked());

            player.setProcessor(mainProcessor.get());
            deviceController.attachAudioCallback(&player);
            currentlyRunningGraph = idCopy;
            ok = true;
        });
        return ok;
    }

    AudioProcessorGraphMap Ducks::ListGraphs() const
    {
        std::lock_guard<std::mutex> lock(mutex);
        return graphMap;
    }

    bool Ducks::GetCurrentGraph(audio::proto::v1::audio::AudioProcessorGraph *graph) const
    {
        if (graph == nullptr)
        {
            return false;
        }
        std::lock_guard<std::mutex> lock(mutex);
        if (currentlyRunningGraph.empty())
        {
            spdlog::info("No graph currently running.");
            return false;
        }
        return generateProtoGraphUnlocked(currentlyRunningGraph, graph);
    }

    bool Ducks::GenerateProtoGraph(std::string_view id,
                                   audio::proto::v1::audio::AudioProcessorGraph *graph) const
    {
        if (graph == nullptr)
        {
            return false;
        }
        std::lock_guard<std::mutex> lock(mutex);
        return generateProtoGraphUnlocked(id, graph);
    }

    bool Ducks::generateProtoGraphUnlocked(std::string_view id,
                                           audio::proto::v1::audio::AudioProcessorGraph *graph) const
    {
        const auto it = graphMap.find(std::string(id));
        if (it == graphMap.end())
        {
            spdlog::error("Unable to find specified graph: {0}", id);
            return false;
        }

        graph->CopyFrom(it->second);
        if (auto *liveGraph = getGraphUnlocked(id))
        {
            GraphBuilder::snapshotPluginStates(*liveGraph, graph);
        }
        return true;
    }

    juce::AudioProcessorGraph *Ducks::getGraphUnlocked(std::string_view id) const
    {
        if (mainProcessor == nullptr)
        {
            return nullptr;
        }
        auto *nestedGraph = mainProcessor->getNodeForId(GraphBuilder::toNodeId(id));
        if (nestedGraph == nullptr)
        {
            return nullptr;
        }
        return dynamic_cast<juce::AudioProcessorGraph *>(nestedGraph->getProcessor());
    }

    juce::AudioProcessorGraph *Ducks::getGraph(std::string_view id)
    {
        std::lock_guard<std::mutex> lock(mutex);
        return getGraphUnlocked(id);
    }

    juce::AudioProcessorGraph::Node *Ducks::getNodeUnlocked(std::string_view nodePath) const
    {
        if (mainProcessor == nullptr || nodePath.empty())
        {
            return nullptr;
        }

        const auto parts = GraphBuilder::splitNodePath(nodePath);
        if (parts.size() == 1)
        {
            return mainProcessor->getNodeForId(GraphBuilder::toNodeId(parts[0]));
        }

        if (parts.size() != 2)
        {
            spdlog::error("Must provide a nodeid in form 'node' or 'graph.node': {0}", nodePath);
            return nullptr;
        }

        auto *graphProc = getGraphUnlocked(parts[0]);
        if (graphProc == nullptr)
        {
            spdlog::error("Unable to locate graph: {0}", parts[0]);
            return nullptr;
        }

        auto *node = graphProc->getNodeForId(GraphBuilder::toNodeId(parts[1]));
        if (node == nullptr)
        {
            spdlog::error("Unable to locate node '{0}' in graph '{1}'", parts[1], parts[0]);
        }
        return node;
    }

    juce::AudioProcessorGraph::Node *Ducks::getNode(std::string_view nodePath)
    {
        std::lock_guard<std::mutex> lock(mutex);
        return getNodeUnlocked(nodePath);
    }

    bool Ducks::setNodeParam(std::string_view nodePath, std::string_view param, float value)
    {
        bool updatedLive = false;
        std::string graphIdCopy;
        std::string nodeIdCopy;
        {
            std::lock_guard<std::mutex> lock(mutex);
            const auto parts = GraphBuilder::splitNodePath(nodePath);
            if (parts.size() == 2)
            {
                graphIdCopy = std::string(parts[0]);
                nodeIdCopy = std::string(parts[1]);
                if (auto graphIt = graphMap.find(graphIdCopy); graphIt != graphMap.end())
                {
                    for (auto &protoNode : *graphIt->second.mutable_nodes())
                    {
                        if (protoNode.id() != nodeIdCopy)
                        {
                            continue;
                        }
                        bool updated = false;
                        for (auto &protoParam : *protoNode.mutable_instance()->mutable_parameters())
                        {
                            if (protoParam.name() == param)
                            {
                                protoParam.set_value(value);
                                updated = true;
                                break;
                            }
                        }
                        if (!updated)
                        {
                            auto *added = protoNode.mutable_instance()->add_parameters();
                            added->set_name(param.data(), param.size());
                            added->set_value(value);
                        }
                        updatedLive = true;
                        break;
                    }
                }
            }

            auto *node = getNodeUnlocked(nodePath);
            if (node != nullptr && node->getProcessor() != nullptr)
            {
                for (auto *in : node->getProcessor()->getParameters())
                {
                    if (in != nullptr && in->getName(kaudioProcessorMaximumStringLength).toStdString() == param)
                    {
                        in->setValue(value);
                        updatedLive = true;
                        break;
                    }
                }
            }
        }

        if (!graphIdCopy.empty() && !nodeIdCopy.empty())
        {
            mixerEngine.syncGraphNodeParam(graphIdCopy, nodeIdCopy, param, value);
        }

        if (!updatedLive)
        {
            spdlog::error("Parameter '{0}' not found on node '{1}'", param, nodePath);
        }
        return updatedLive;
    }

    std::shared_ptr<SpectrumAnalyserSlicer> Ducks::getSlicer() const
    {
        if (mixerEngine.getState().enabled() && mixerSlicer != nullptr)
        {
            return mixerSlicer;
        }
        std::lock_guard<std::mutex> lock(mutex);
        if (mainProcessor == nullptr)
        {
            return nullptr;
        }
        auto *node = mainProcessor->getNodeForId(GraphBuilder::toNodeId(kSpectrumAnalyser));
        if (node == nullptr)
        {
            spdlog::error("Unable to locate spectrum analyser in the graph");
            return nullptr;
        }
        auto *processor = dynamic_cast<SpectrumAnalyserProcessor *>(node->getProcessor());
        if (processor == nullptr)
        {
            spdlog::error("Spectrum analyser node has unexpected processor type");
            return nullptr;
        }
        return processor->getSlicer();
    }

    void Ducks::addMidiDevice(std::string_view device)
    {
        std::string deviceCopy(device);
        runOnMessageThread([this, deviceCopy = std::move(deviceCopy)]() {
            std::lock_guard<std::mutex> lock(mutex);
            deviceController.addMidiDevice(deviceCopy, &player);
        });
    }

    void Ducks::ToggleMidiDevice(std::string_view device, bool enabled)
    {
        std::string deviceCopy(device);
        runOnMessageThread([this, deviceCopy = std::move(deviceCopy), enabled]() {
            std::lock_guard<std::mutex> lock(mutex);
            deviceController.toggleMidiDevice(deviceCopy, enabled);
        });
    }

    juce::Array<juce::MidiDeviceInfo> Ducks::listMidiDevices()
    {
        return AudioDeviceController::listMidiDevices();
    }

    bool Ducks::launchPluginEditor(std::string_view id,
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
        juce::AudioProcessorGraph::Node::Ptr nodePtr;
        audio::proto::v1::audio::AudioProcessorGraph::Node protoSnapshot;

        {
            std::lock_guard<std::mutex> lock(mutex);
            auto *node = getNodeUnlocked(id);
            if (node == nullptr || node->getProcessor() == nullptr)
            {
                if (errorOut != nullptr)
                {
                    *errorOut = "Node not found: " + std::string(id);
                }
                return false;
            }
            nodePtr = node;

            if (const auto graphIt = graphMap.find(graphId); graphIt != graphMap.end())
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

        const juce::Point<int> topLeft(pos.x(), pos.y());
        auto onSaved = [this, graphId](std::string_view savedNodeId, std::string_view stateBase64) {
            std::lock_guard<std::mutex> lock(mutex);
            auto it = graphMap.find(graphId);
            if (it == graphMap.end())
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

        auto flag = shuttingDownFlag;
        auto openWindow = [this, nodePtr, protoSnapshot = std::move(protoSnapshot), topLeft, session,
                           onSaved = std::move(onSaved), flag]() mutable {
            if (flag->load())
            {
                if (session != nullptr)
                {
                    session->markClosed();
                }
                return;
            }
            auto window = std::make_unique<PluginWindow>(nodePtr.get(),
                                                         PluginWindow::Type::normal,
                                                         activePluginWindows,
                                                         std::move(protoSnapshot),
                                                         topLeft,
                                                         session,
                                                         std::move(onSaved));
            auto *added = activePluginWindows.add(window.release());
            added->setAlwaysOnTop(true);
            added->toFront(true);
        };

        if (useMessageThread.load() && !juce::MessageManager::existsAndIsCurrentThread())
        {
            juce::MessageManager::callAsync(std::move(openWindow));
        }
        else
        {
            openWindow();
        }
        return true;
    }

    bool Ducks::AddNode(std::string_view id,
                        const audio::proto::v1::audio::AudioProcessorGraph::Node &node,
                        std::string *errorOut)
    {
        bool ok = false;
        std::string idCopy(id);
        runOnMessageThread([this, idCopy = std::move(idCopy), &node, errorOut, &ok]() {
            std::lock_guard<std::mutex> lock(mutex);
            auto it = graphMap.find(idCopy);
            if (it == graphMap.end())
            {
                if (errorOut != nullptr)
                {
                    *errorOut = "Graph not found: " + idCopy;
                }
                return;
            }

            if (auto *graphProc = getGraphUnlocked(idCopy))
            {
                auto processor = GraphBuilder::createProcessorForNode(
                    node, graphMap, makePluginNodeFactoryUnlocked());
                if (processor == nullptr)
                {
                    if (errorOut != nullptr)
                    {
                        *errorOut = "Failed to instantiate processor for node: " + node.id();
                    }
                    return;
                }
                graphProc->addNode(std::move(processor), GraphBuilder::toNodeId(node.id()));
            }

            it->second.add_nodes()->CopyFrom(node);
            ok = true;
        });
        return ok;
    }

    bool Ducks::DeleteNode(std::string_view id,
                           const audio::proto::v1::audio::AudioProcessorGraph::Node &node,
                           std::string *errorOut)
    {
        bool ok = false;
        std::string idCopy(id);
        runOnMessageThread([this, idCopy = std::move(idCopy), &node, errorOut, &ok]() {
            std::lock_guard<std::mutex> lock(mutex);
            auto it = graphMap.find(idCopy);
            if (it == graphMap.end())
            {
                if (errorOut != nullptr)
                {
                    *errorOut = "Graph not found: " + idCopy;
                }
                return;
            }

            if (auto *graphProc = getGraphUnlocked(idCopy))
            {
                if (auto *n = graphProc->getNodeForId(GraphBuilder::toNodeId(node.id())))
                {
                    graphProc->removeNode(n);
                }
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
        return ok;
    }

    bool Ducks::AddConnection(std::string_view id,
                              const audio::proto::v1::audio::AudioProcessorGraph::Connection &con,
                              std::string *errorOut)
    {
        bool ok = false;
        std::string idCopy(id);
        runOnMessageThread([this, idCopy = std::move(idCopy), &con, errorOut, &ok]() {
            std::lock_guard<std::mutex> lock(mutex);
            auto it = graphMap.find(idCopy);
            if (it == graphMap.end())
            {
                if (errorOut != nullptr)
                {
                    *errorOut = "Graph not found: " + idCopy;
                }
                return;
            }

            if (auto *graphProc = getGraphUnlocked(idCopy))
            {
                AudioProcessorGraphNodeMap nodeMap;
                nodeMap[con.from().nodeid()] = graphProc->getNodeForId(GraphBuilder::toNodeId(con.from().nodeid()));
                nodeMap[con.to().nodeid()] = graphProc->getNodeForId(GraphBuilder::toNodeId(con.to().nodeid()));
                const auto juceCon = GraphBuilder::mapConnection(nodeMap, con);
                if (!juceCon || !graphProc->addConnection(*juceCon))
                {
                    spdlog::error("Unable to connect graph node: {0}:{1}->{2}:{3}",
                                  con.from().nodeid(),
                                  con.from().channel(),
                                  con.to().nodeid(),
                                  con.to().channel());
                    if (errorOut != nullptr)
                    {
                        *errorOut = "Unable to connect nodes";
                    }
                    return;
                }
            }

            it->second.add_connections()->CopyFrom(con);
            ok = true;
        });
        return ok;
    }

    bool Ducks::DeleteConnection(std::string_view id,
                                 const audio::proto::v1::audio::AudioProcessorGraph::Connection &con,
                                 std::string *errorOut)
    {
        bool ok = false;
        std::string idCopy(id);
        runOnMessageThread([this, idCopy = std::move(idCopy), &con, errorOut, &ok]() {
            std::lock_guard<std::mutex> lock(mutex);
            auto it = graphMap.find(idCopy);
            if (it == graphMap.end())
            {
                if (errorOut != nullptr)
                {
                    *errorOut = "Graph not found: " + idCopy;
                }
                return;
            }

            if (auto *graphProc = getGraphUnlocked(idCopy))
            {
                AudioProcessorGraphNodeMap nodeMap;
                nodeMap[con.from().nodeid()] = graphProc->getNodeForId(GraphBuilder::toNodeId(con.from().nodeid()));
                nodeMap[con.to().nodeid()] = graphProc->getNodeForId(GraphBuilder::toNodeId(con.to().nodeid()));
                if (const auto juceCon = GraphBuilder::mapConnection(nodeMap, con))
                {
                    graphProc->removeConnection(*juceCon);
                }
            }

            int index = -1;
            auto &protoGraph = it->second;
            for (int i = 0; i < protoGraph.connections_size(); ++i)
            {
                const auto &existing = protoGraph.connections(i);
                if (existing.from().nodeid() == con.from().nodeid() &&
                    existing.from().channel() == con.from().channel() &&
                    existing.from().ismidi() == con.from().ismidi() &&
                    existing.to().nodeid() == con.to().nodeid() &&
                    existing.to().channel() == con.to().channel() &&
                    existing.to().ismidi() == con.to().ismidi())
                {
                    index = i;
                    break;
                }
            }

            if (index < 0)
            {
                if (errorOut != nullptr)
                {
                    *errorOut = "Connection not found";
                }
                return;
            }

            protoGraph.mutable_connections()->SwapElements(index, protoGraph.connections_size() - 1);
            protoGraph.mutable_connections()->RemoveLast();
            ok = true;
        });
        return ok;
    }

    void Ducks::StopGraph()
    {
        runOnMessageThread([this]() {
            activePluginWindows.clear(true);
            std::lock_guard<std::mutex> lock(mutex);
            deviceController.detachAudioCallback(&player);
            player.setProcessor(nullptr);
            if (mainProcessor != nullptr)
            {
                mainProcessor->enableAllBuses();
                mainProcessor->clear();
            }
            currentlyRunningGraph.clear();
        });
    }

    std::vector<AudioAppInfo> Ducks::ListAudioApps() const
    {
        return listRunningAudioApps();
    }

    bool Ducks::SetMixerState(const audio::proto::v1::audio::MixerState &state, std::string *errorOut)
    {
        if (state.enabled())
        {
            bool hasLegacyRunning = false;
            {
                std::lock_guard<std::mutex> lock(mutex);
                hasLegacyRunning = !currentlyRunningGraph.empty();
            }
            if (hasLegacyRunning)
            {
                StopGraph();
            }
        }

        bool ok = false;
        runOnMessageThread([this, &state, errorOut, &ok]() {
            ok = mixerEngine.applyState(state, errorOut);
        });
        return ok;
    }

    audio::proto::v1::audio::MixerState Ducks::GetMixerState() const
    {
        return mixerEngine.getState();
    }

    audio::proto::v1::audio::MixerMetersResponse Ducks::GetMixerMeters() const
    {
        return mixerEngine.getMeters();
    }

    audio::proto::v1::audio::NodeMetersResponse Ducks::GetNodeMeters(std::string_view graphId) const
    {
        audio::proto::v1::audio::NodeMetersResponse resp;
        std::lock_guard<std::mutex> lock(mutex);
        const std::string targetId = graphId.empty() ? currentlyRunningGraph : std::string(graphId);
        if (targetId.empty())
        {
            return resp;
        }
        auto *liveGraph = getGraphUnlocked(targetId);
        if (liveGraph == nullptr)
        {
            return resp;
        }
        auto graphIt = graphMap.find(targetId);
        if (graphIt == graphMap.end())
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
            if (auto *builtin = dynamic_cast<builtin::BuiltinDspNode *>(liveNode->getProcessor()))
            {
                auto *entry = resp.add_nodes();
                entry->set_nodeid(protoNode.id());
                entry->set_pluginname(protoNode.instance().name());
                entry->set_gainreductiondb(builtin->getGainReductionDb());
            }
        }
        return resp;
    }

    audio::proto::v1::audio::MicCheckResponse Ducks::MicCheckControl(
        audio::proto::v1::audio::MicCheckAction action)
    {
        audio::proto::v1::audio::MicCheckResponse resp;
        std::lock_guard<std::mutex> lock(mutex);
        if (mainProcessor == nullptr)
        {
            resp.set_phase("idle");
            return resp;
        }
        auto *node = mainProcessor->getNodeForId(GraphBuilder::toNodeId(GraphBuilder::kMicCheck));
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

    bool Ducks::PlaySoundboardClip(std::string_view clipId,
                                   std::string_view filePath,
                                   float volume,
                                   std::string *errorOut)
    {
        return mixerEngine.playSoundboardClip(clipId, filePath, volume, errorOut);
    }

    void Ducks::StopSoundboardClips(std::string_view clipId)
    {
        mixerEngine.stopSoundboardClips(clipId);
    }

    AppRouteResult Ducks::RouteAppToDevice(uint32_t pid, std::string_view deviceName) const
    {
        return routeAppToDevice(pid, deviceName);
    }

    SystemDefaultAudioDevices Ducks::GetSystemDefaultAudioDevices() const
    {
        return getSystemDefaultAudioDevices();
    }

    AppRouteResult Ducks::SetSystemDefaultAudioDevice(SystemDefaultRole role,
                                                      std::string_view deviceName) const
    {
        return setSystemDefaultAudioDevice(role, deviceName);
    }

    VirtualDriverDetection Ducks::GetVirtualDriverStatus()
    {
        const auto types = ListAudioDevices();
        std::vector<std::string> names;
        for (const auto &t : types)
        {
            for (const auto &d : t.inputs)
            {
                names.push_back(d.name.toStdString());
            }
            for (const auto &d : t.outputs)
            {
                names.push_back(d.name.toStdString());
            }
        }
        return VirtualDriverBridge::detectVirtualDevices(names);
    }
} // namespace ducks
