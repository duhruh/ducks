#include "ducks.h"

#include <algorithm>
#include <cctype>
#include <chrono>
#include <filesystem>
#include <future>

#include "spdlog/spdlog.h"

#include "gain_processor.h"
#include "spectrum_analyser_processor.h"

namespace ducks
{
    namespace
    {
        std::string toLowerCopy(std::string s)
        {
            std::transform(s.begin(), s.end(), s.begin(),
                           [](unsigned char c) { return static_cast<char>(std::tolower(c)); });
            return s;
        }

        bool isBundleExtension(const std::string &lowerExt)
        {
            return lowerExt == ".vst3" || lowerExt == ".component" || lowerExt == ".lv2";
        }
    } // namespace

    Ducks::Ducks()
        : shuttingDownFlag(std::make_shared<std::atomic<bool>>(false)),
          deviceManager(std::make_unique<juce::AudioDeviceManager>()),
          mainProcessor(std::make_unique<juce::AudioProcessorGraph>())
    {
        juce::addDefaultFormatsToManager(pluginFormatManager);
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

        auto closeWindows = [this]() {
            activePluginWindows.clear(true);
        };
        if (useMessageThread.load() && juce::MessageManager::existsAndIsCurrentThread())
        {
            closeWindows();
        }
        else if (!useMessageThread.load())
        {
            closeWindows();
        }

        std::lock_guard<std::mutex> lock(mutex);
        if (deviceManager != nullptr)
        {
            deviceManager->removeAudioCallback(&player);
            for (const auto &id : enabledMidiInputIds)
            {
                deviceManager->removeMidiInputDeviceCallback(id, &player);
            }
            enabledMidiInputIds.clear();
        }
        player.setProcessor(nullptr);
        mainProcessor.reset();
        deviceManager.reset();
        currentlyRunningGraph.clear();
    }

    void Ducks::StartAndLoad(int inputChannels, int outputChannels)
    {
        spdlog::info("Starting device manager and loading plugins");
        Start(inputChannels, outputChannels);
        runOnMessageThread([this]() {
            std::lock_guard<std::mutex> lock(mutex);
            setupDefaultMidiDevicesUnlocked();
            loadPluginsUnlocked();
        });
    }

    std::string Ducks::Start(int inputChannels, int outputChannels)
    {
        std::string result;
        runOnMessageThread([this, inputChannels, outputChannels, &result]() {
            std::lock_guard<std::mutex> lock(mutex);
            if (deviceManager == nullptr)
            {
                result = "Audio device manager is not initialized";
                return;
            }
            auto status = deviceManager->initialiseWithDefaultDevices(inputChannels, outputChannels);
            result = status.toStdString();
            const std::string logMsg = result.empty() ? "no errors" : result;
            spdlog::info("Device initializing inputs[{0}] outputs[{1}]: {2}", inputChannels, outputChannels, logMsg);
        });
        return result;
    }

    void Ducks::setConfig(std::shared_ptr<Config> c)
    {
        std::lock_guard<std::mutex> lock(mutex);
        this->cfg = std::move(c);
    }

    std::optional<ducks::Device> Ducks::generateDevice(juce::AudioIODeviceType *type, const juce::String &deviceName)
    {
        if (type == nullptr)
        {
            return std::nullopt;
        }

        ducks::Device device;
        device.name = deviceName;

        spdlog::debug("Generating Device: {0}:{1}", type->getTypeName().toStdString(), device.name.toStdString());

        std::unique_ptr<juce::AudioIODevice> ioDevice(type->createDevice(device.name, device.name));
        if (ioDevice == nullptr)
        {
            spdlog::error("Cannot create io device: {0}:{1}", type->getTypeName().toStdString(), device.name.toStdString());
            return std::nullopt;
        }

        device.defaultBufferSize = ioDevice->getDefaultBufferSize();
        device.inputChannelNames = ioDevice->getInputChannelNames();
        device.outputChannelNames = ioDevice->getOutputChannelNames();
        device.availableBufferSizes = ioDevice->getAvailableBufferSizes();
        device.availableSampleRate = ioDevice->getAvailableSampleRates();
        return device;
    }

    ducks::DeviceType Ducks::generateDeviceType(juce::AudioIODeviceType *type)
    {
        ducks::DeviceType deviceType;
        if (type == nullptr)
        {
            return deviceType;
        }
        deviceType.name = type->getTypeName();
        deviceType.hasSeparateInputsAndOutputs = type->hasSeparateInputsAndOutputs();
        spdlog::debug("Generating DeviceType: {0} separate In/Out: {1}", deviceType.name.toStdString(), deviceType.hasSeparateInputsAndOutputs);

        for (const auto &out : type->getDeviceNames(false))
        {
            if (auto output = generateDevice(type, out))
            {
                deviceType.outputs.push_back(std::move(*output));
            }
        }

        for (const auto &in : type->getDeviceNames(true))
        {
            if (auto input = generateDevice(type, in))
            {
                deviceType.inputs.push_back(std::move(*input));
            }
        }

        return deviceType;
    }

    std::vector<ducks::DeviceType> Ducks::ListAudioDevices()
    {
        std::vector<ducks::DeviceType> deviceTypes;
        runOnMessageThread([this, &deviceTypes]() {
            std::lock_guard<std::mutex> lock(mutex);
            if (deviceManager == nullptr)
            {
                return;
            }
            for (auto *type : deviceManager->getAvailableDeviceTypes())
            {
                if (type != nullptr)
                {
                    deviceTypes.push_back(generateDeviceType(type));
                }
            }
        });
        return deviceTypes;
    }

    std::vector<juce::PluginDescription> Ducks::getPluginListCopy()
    {
        std::vector<juce::PluginDescription> copy;
        runOnMessageThread([this, &copy]() {
            std::lock_guard<std::mutex> lock(mutex);
            if (pluginDescriptions.isEmpty())
            {
                loadPluginsUnlocked();
            }
            else
            {
                spdlog::debug("Plugins already loaded, using cache");
            }
            copy.reserve(static_cast<size_t>(pluginDescriptions.size()));
            for (const auto *desc : pluginDescriptions)
            {
                if (desc != nullptr)
                {
                    copy.push_back(*desc);
                }
            }
        });
        return copy;
    }

    void Ducks::loadPluginsUnlocked()
    {
        spdlog::debug("Loading/Reloading plugins");
        const auto files = getFilesByExtension();
        for (const auto &file : files)
        {
            for (int i = 0; i < pluginFormatManager.getNumFormats(); ++i)
            {
                auto *format = pluginFormatManager.getFormat(i);
                if (format == nullptr)
                {
                    continue;
                }
                if (!format->fileMightContainThisPluginType(file))
                {
                    continue;
                }
                spdlog::debug("Scanning plugin ({0}): {1}", format->getName().toStdString(), file);
                pluginList.scanAndAddFile(file, true, pluginDescriptions, *format);
            }
        }
    }

    std::vector<std::string> Ducks::getFilesByExtension() const
    {
        std::vector<std::string> files;
        if (cfg == nullptr)
        {
            return files;
        }

        const auto directories = cfg->pluginDirectories();
        const auto extensions = cfg->pluginExtensions();

        for (const auto &dir : directories)
        {
            std::error_code ec;
            if (!std::filesystem::exists(dir, ec) || !std::filesystem::is_directory(dir, ec))
            {
                spdlog::warn("Plugin directory does not exist or is not a directory: {0}", dir);
                continue;
            }

            std::filesystem::recursive_directory_iterator it(
                dir, std::filesystem::directory_options::skip_permission_denied, ec);
            std::filesystem::recursive_directory_iterator end;

            for (; !ec && it != end; it.increment(ec))
            {
                const auto &entry = *it;
                const std::string ext = toLowerCopy(entry.path().extension().string());
                const bool matchesExt = std::find(extensions.begin(), extensions.end(), ext) != extensions.end();

                if (entry.is_directory(ec) && isBundleExtension(ext))
                {
                    if (matchesExt)
                    {
                        files.push_back(entry.path().string());
                    }
                    it.disable_recursion_pending();
                }
                else if (entry.is_regular_file(ec) && matchesExt)
                {
                    files.push_back(entry.path().string());
                }
            }

            if (ec)
            {
                spdlog::error("Problem scanning plugin directory '{0}': {1}", dir, ec.message());
            }
        }

        return files;
    }

    std::unique_ptr<juce::AudioProcessor> Ducks::getPluginInstanceUnlocked(const std::string &name, double rate, int blockSize)
    {
        const int index = pluginIndexByNameUnlocked(name);
        if (index < 0 || index >= pluginDescriptions.size())
        {
            spdlog::error("Plugin either doesn't exist or isn't loaded: {0}", name);
            return nullptr;
        }

        juce::String errorMessage;
        auto instance = pluginFormatManager.createPluginInstance(*pluginDescriptions[index], rate, blockSize, errorMessage);
        if (instance == nullptr || errorMessage.isNotEmpty())
        {
            spdlog::error("Problem creating plugin '{0}': {1}", name, errorMessage.toStdString());
        }
        return instance;
    }

    std::unique_ptr<juce::AudioProcessor> Ducks::getPluginInstance(const std::string &name, double rate, int blockSize)
    {
        std::unique_ptr<juce::AudioProcessor> instance;
        runOnMessageThread([this, &name, rate, blockSize, &instance]() {
            std::lock_guard<std::mutex> lock(mutex);
            instance = getPluginInstanceUnlocked(name, rate, blockSize);
        });
        return instance;
    }

    int Ducks::pluginIndexByNameUnlocked(const std::string &name) const
    {
        for (int i = 0; i < pluginDescriptions.size(); ++i)
        {
            if (pluginDescriptions[i] != nullptr && pluginDescriptions[i]->name.toStdString() == name)
            {
                return i;
            }
        }
        return -1;
    }

    std::optional<juce::PluginDescription> Ducks::getPlugin(const std::string &name)
    {
        std::lock_guard<std::mutex> lock(mutex);
        const int i = pluginIndexByNameUnlocked(name);
        if (i < 0 || i >= pluginDescriptions.size() || pluginDescriptions[i] == nullptr)
        {
            spdlog::error("Plugin either doesn't exist or isn't loaded: {0}", name);
            return std::nullopt;
        }
        return *pluginDescriptions[i];
    }

    std::string Ducks::setAudioDevice(const std::string &type, const std::string &input, const std::string &output)
    {
        std::string errorStr;
        runOnMessageThread([this, &type, &input, &output, &errorStr]() {
            std::lock_guard<std::mutex> lock(mutex);
            if (deviceManager == nullptr)
            {
                errorStr = "Audio device manager is not initialized";
                return;
            }

            deviceManager->setCurrentAudioDeviceType(type, true);

            auto config = deviceManager->getAudioDeviceSetup();
            config.inputDeviceName = input;
            config.outputDeviceName = output;
            config.useDefaultInputChannels = true;
            config.useDefaultOutputChannels = true;

            const auto error = deviceManager->setAudioDeviceSetup(config, true);
            errorStr = error.toStdString();
            if (!errorStr.empty())
            {
                spdlog::error("Problem setting audio device: type[{0}] input[{1}] output[{2}] : {3}", type, input, output, errorStr);
            }
            else
            {
                spdlog::debug("Successfully set audio device: input[{0}] output[{1}]", input, output);
            }
        });
        return errorStr;
    }

    std::optional<CurrentDeviceInfo> Ducks::CurrentAudioDeviceInfo()
    {
        std::lock_guard<std::mutex> lock(mutex);
        if (deviceManager == nullptr)
        {
            return std::nullopt;
        }
        auto *device = deviceManager->getCurrentAudioDevice();
        if (device == nullptr)
        {
            spdlog::error("Audio device not selected");
            return std::nullopt;
        }

        CurrentDeviceInfo info;
        info.type = device->getTypeName().toStdString();
        info.name = device->getName().toStdString();
        info.sampleRate = device->getCurrentSampleRate();
        info.bufferSize = device->getCurrentBufferSizeSamples();
        for (double sr : device->getAvailableSampleRates())
        {
            info.sampleRates.push_back(sr);
        }
        for (int bs : device->getAvailableBufferSizes())
        {
            info.bufferSizes.push_back(bs);
        }
        return info;
    }

    std::unique_ptr<juce::AudioProcessor> Ducks::GenerateGraphNodeUnlocked(const audio::proto::v1::audio::AudioProcessorGraph::Node &node)
    {
        switch (node.type())
        {
        case audio::proto::v1::audio::AudioProcessorGraph::Node::InputAudio:
            return GenerateInputNode();
        case audio::proto::v1::audio::AudioProcessorGraph::Node::OutputAudio:
            return GenerateOutputNode();
        case audio::proto::v1::audio::AudioProcessorGraph::Node::Plugin:
            return GeneratePluginNodeUnlocked(node);
        case audio::proto::v1::audio::AudioProcessorGraph::Node::InputMidi:
            return GenerateMidiInputNode();
        case audio::proto::v1::audio::AudioProcessorGraph::Node::OutputMidi:
            return GenerateMidiOutputNode();
        case audio::proto::v1::audio::AudioProcessorGraph::Node::MasterGain:
            return GenerateMasterGainNode();
        case audio::proto::v1::audio::AudioProcessorGraph::Node::Analyser:
            return GenerateSpectrumAnalyser();
        case audio::proto::v1::audio::AudioProcessorGraph::Node::Graph:
            if (auto it = graphMap.find(node.id()); it != graphMap.end())
            {
                return GenerateGraphUnlocked(it->second, false);
            }
            spdlog::error("Nested graph not found: {0}", node.id());
            return nullptr;
        default:
            spdlog::error("Could not match node type {0}", static_cast<int>(node.type()));
            return nullptr;
        }
    }

    std::unique_ptr<juce::AudioProcessor> Ducks::GenerateSpectrumAnalyser()
    {
        return std::make_unique<SpectrumAnalyserProcessor>();
    }

    std::unique_ptr<juce::AudioProcessor> Ducks::GenerateMasterGainNode()
    {
        return std::make_unique<GainProcessor>();
    }

    std::unique_ptr<juce::AudioProcessor> Ducks::GenerateMidiInputNode()
    {
        return GenerateNode(juce::AudioProcessorGraph::AudioGraphIOProcessor::midiInputNode);
    }

    std::unique_ptr<juce::AudioProcessor> Ducks::GenerateMidiOutputNode()
    {
        return GenerateNode(juce::AudioProcessorGraph::AudioGraphIOProcessor::midiOutputNode);
    }

    std::unique_ptr<juce::AudioProcessor> Ducks::GenerateInputNode()
    {
        return GenerateNode(juce::AudioProcessorGraph::AudioGraphIOProcessor::audioInputNode);
    }

    std::unique_ptr<juce::AudioProcessor> Ducks::GenerateOutputNode()
    {
        return GenerateNode(juce::AudioProcessorGraph::AudioGraphIOProcessor::audioOutputNode);
    }

    std::unique_ptr<juce::AudioProcessor> Ducks::GenerateNode(juce::AudioProcessorGraph::AudioGraphIOProcessor::IODeviceType type)
    {
        return std::make_unique<juce::AudioProcessorGraph::AudioGraphIOProcessor>(type);
    }

    std::unique_ptr<juce::AudioProcessor> Ducks::GeneratePluginNodeUnlocked(const audio::proto::v1::audio::AudioProcessorGraph::Node &node)
    {
        if (deviceManager == nullptr)
        {
            spdlog::error("Device manager is null while creating plugin node: {0}", node.id());
            return nullptr;
        }

        const auto &pluginInstanceMeta = node.instance();
        const auto setup = deviceManager->getAudioDeviceSetup();
        const double sampleRate = setup.sampleRate > 0 ? setup.sampleRate : 48000.0;
        const int blockSize = setup.bufferSize > 0 ? setup.bufferSize : 512;

        auto instance = getPluginInstanceUnlocked(pluginInstanceMeta.name(), sampleRate, blockSize);
        if (instance == nullptr)
        {
            return nullptr;
        }

        for (const auto &param : pluginInstanceMeta.parameters())
        {
            for (auto *in : instance->getParameters())
            {
                if (in != nullptr && in->getName(kaudioProcessorMaximumStringLength).toStdString() == param.name())
                {
                    in->setValue(param.value());
                    break;
                }
            }
        }

        if (!pluginInstanceMeta.state().empty())
        {
            juce::MemoryBlock m;
            m.fromBase64Encoding(pluginInstanceMeta.state());
            if (m.getSize() > 0)
            {
                instance->setStateInformation(m.getData(), static_cast<int>(m.getSize()));
            }
        }

        instance->enableAllBuses();
        return instance;
    }

    std::optional<juce::AudioProcessorGraph::NodeAndChannel> Ducks::GenerateNodeAndChannelFromPort(
        const AudioProcessorGraphNodeMap &nodeMap,
        const audio::proto::v1::audio::AudioProcessorGraph::Port &port) const
    {
        const auto it = nodeMap.find(port.nodeid());
        if (it == nodeMap.end() || it->second == nullptr)
        {
            spdlog::error("Node not found for connection port: {0}", port.nodeid());
            return std::nullopt;
        }

        int channel = port.channel();
        if (port.ismidi())
        {
            channel = juce::AudioProcessorGraph::midiChannelIndex;
        }

        return juce::AudioProcessorGraph::NodeAndChannel{it->second->nodeID, channel};
    }

    std::optional<juce::AudioProcessorGraph::Connection> Ducks::GenerateConnectionFromProto(
        const AudioProcessorGraphNodeMap &nodeMap,
        const audio::proto::v1::audio::AudioProcessorGraph::Connection &connection) const
    {
        const auto from = GenerateNodeAndChannelFromPort(nodeMap, connection.from());
        const auto to = GenerateNodeAndChannelFromPort(nodeMap, connection.to());
        if (!from || !to)
        {
            return std::nullopt;
        }
        return juce::AudioProcessorGraph::Connection{*from, *to};
    }

    std::unique_ptr<juce::AudioProcessorGraph> Ducks::GenerateGraphUnlocked(
        const audio::proto::v1::audio::AudioProcessorGraph &graph,
        bool useMain)
    {
        juce::AudioProcessorGraph *target = nullptr;
        std::unique_ptr<juce::AudioProcessorGraph> newGraph;

        spdlog::debug("Creating AudioProcessorGraph {0}", graph.id());
        if (useMain)
        {
            if (mainProcessor == nullptr)
            {
                mainProcessor = std::make_unique<juce::AudioProcessorGraph>();
            }
            target = mainProcessor.get();
        }
        else
        {
            newGraph = std::make_unique<juce::AudioProcessorGraph>();
            target = newGraph.get();
        }

        target->enableAllBuses();
        target->clear();

        AudioProcessorGraphNodeMap nodeMap;
        for (const auto &node : graph.nodes())
        {
            spdlog::debug("Generating graph node: {0}", node.id());
            auto processor = GenerateGraphNodeUnlocked(node);
            if (processor == nullptr)
            {
                spdlog::error("Skipping node '{0}': failed to create processor", node.id());
                continue;
            }
            const auto id = stringToNodeID(node.id());
            auto addedNode = target->addNode(std::move(processor), id);
            if (addedNode != nullptr)
            {
                nodeMap[node.id()] = addedNode;
            }
        }

        for (const auto &con : graph.connections())
        {
            const auto juceCon = GenerateConnectionFromProto(nodeMap, con);
            if (!juceCon)
            {
                continue;
            }
            if (!target->addConnection(*juceCon))
            {
                spdlog::error("Unable to connect graph node: {0}:{1}->{2}:{3}",
                              con.from().nodeid(),
                              con.from().channel(),
                              con.to().nodeid(),
                              con.to().channel());
            }
        }

        return useMain ? nullptr : std::move(newGraph);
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
        return GenerateProtoGraphUnlocked(currentlyRunningGraph, graph);
    }

    bool Ducks::GenerateProtoGraph(const std::string &id, audio::proto::v1::audio::AudioProcessorGraph *graph) const
    {
        if (graph == nullptr)
        {
            return false;
        }
        std::lock_guard<std::mutex> lock(mutex);
        return GenerateProtoGraphUnlocked(id, graph);
    }

    bool Ducks::GenerateProtoGraphUnlocked(const std::string &id, audio::proto::v1::audio::AudioProcessorGraph *graph) const
    {
        const auto it = graphMap.find(id);
        if (it == graphMap.end())
        {
            spdlog::error("Unable to find specified graph: {0}", id);
            return false;
        }

        graph->CopyFrom(it->second);

        auto *g = getGraphUnlocked(id);
        if (g == nullptr)
        {
            return true;
        }

        for (auto &c : *graph->mutable_nodes())
        {
            if (c.type() == audio::proto::v1::audio::AudioProcessorGraph::Node::Plugin)
            {
                auto *n = g->getNodeForId(stringToNodeID(c.id()));
                if (n != nullptr && n->getProcessor() != nullptr)
                {
                    juce::MemoryBlock m;
                    n->getProcessor()->getStateInformation(m);
                    c.mutable_instance()->set_state(m.toBase64Encoding().toStdString());
                }
            }
        }
        return true;
    }

    bool Ducks::CreateGraph(const audio::proto::v1::audio::AudioProcessorGraph &graph)
    {
        if (graph.id().empty())
        {
            return false;
        }
        std::lock_guard<std::mutex> lock(mutex);
        graphMap[graph.id()] = graph;
        return true;
    }

    audio::proto::v1::audio::AudioProcessorGraph Ducks::GenerateWrapperGraph(const std::string &id)
    {
        using ProtoGraph = audio::proto::v1::audio::AudioProcessorGraph;
        using NodeType = ProtoGraph::Node;

        ProtoGraph wrapper;
        wrapper.set_id(kWrapperGraphId);

        auto addNode = [&wrapper](const std::string &nodeId, NodeType::Type type) {
            auto *n = wrapper.add_nodes();
            n->set_id(nodeId);
            n->set_type(type);
        };

        auto addConnection = [&wrapper](const std::string &fromId, int fromCh,
                                        const std::string &toId, int toCh,
                                        bool isMidi = false) {
            auto *c = wrapper.add_connections();
            c->mutable_from()->set_nodeid(fromId);
            c->mutable_from()->set_channel(fromCh);
            c->mutable_from()->set_ismidi(isMidi);
            c->mutable_to()->set_nodeid(toId);
            c->mutable_to()->set_channel(toCh);
            c->mutable_to()->set_ismidi(isMidi);
        };

        addNode(kMainAudioInput, NodeType::InputAudio);
        addNode(kMainAudioOutput, NodeType::OutputAudio);
        addNode(kMainMidiInput, NodeType::InputMidi);
        addNode(kMainMidiOutput, NodeType::OutputMidi);
        addNode(kMasterGain, NodeType::MasterGain);
        addNode(kSpectrumAnalyser, NodeType::Analyser);
        addNode(id, NodeType::Graph);

        // in -> custom graph -> MasterGain -> SpectrumAnalyser -> out
        addConnection(kMainAudioInput, 0, id, 0);
        addConnection(kMainAudioInput, 1, id, 1);
        addConnection(kMainMidiInput, 0, id, 0, true);
        addConnection(id, 0, kMasterGain, 0);
        addConnection(id, 1, kMasterGain, 1);
        addConnection(kMasterGain, 0, kSpectrumAnalyser, 0);
        addConnection(kMasterGain, 1, kSpectrumAnalyser, 1);
        addConnection(kSpectrumAnalyser, 0, kMainAudioOutput, 0);
        addConnection(kSpectrumAnalyser, 1, kMainAudioOutput, 1);
        addConnection(id, 0, kMainMidiOutput, 0, true);

        return wrapper;
    }

    bool Ducks::EnableGraph(const std::string &id, std::string *errorOut)
    {
        bool ok = false;
        runOnMessageThread([this, &id, errorOut, &ok]() {
            std::lock_guard<std::mutex> lock(mutex);
            if (graphMap.find(id) == graphMap.end())
            {
                spdlog::error("Unable to find specified graph: {0}", id);
                if (errorOut != nullptr)
                {
                    *errorOut = "Graph not found: " + id;
                }
                return;
            }

            if (deviceManager != nullptr)
            {
                deviceManager->removeAudioCallback(&player);
            }

            const auto wrapper = GenerateWrapperGraph(id);
            GenerateGraphUnlocked(wrapper, true);

            player.setProcessor(mainProcessor.get());
            if (deviceManager != nullptr)
            {
                deviceManager->addAudioCallback(&player);
            }
            currentlyRunningGraph = id;
            ok = true;
        });
        return ok;
    }

    AudioProcessorGraphMap Ducks::ListGraphs() const
    {
        std::lock_guard<std::mutex> lock(mutex);
        return graphMap;
    }

    juce::AudioProcessorGraph::NodeID Ducks::stringToNodeID(const std::string &str)
    {
        return juce::AudioProcessorGraph::NodeID(stringToUint(str));
    }

    juce::uint32 Ducks::stringToUint(const std::string &s)
    {
        uint32_t hash = 0x811c9dc5u;
        constexpr uint32_t prime = 0x1000193u;

        for (unsigned char value : s)
        {
            hash ^= value;
            hash *= prime;
        }
        return hash;
    }

    std::vector<std::string> Ducks::splitString(const std::string &str, char delim)
    {
        std::vector<std::string> strings;
        size_t start = 0;
        size_t end = 0;

        while ((start = str.find_first_not_of(delim, end)) != std::string::npos)
        {
            end = str.find(delim, start);
            strings.push_back(str.substr(start, end - start));
        }
        return strings;
    }

    juce::AudioProcessorGraph *Ducks::getGraphUnlocked(const std::string &id) const
    {
        if (mainProcessor == nullptr)
        {
            return nullptr;
        }
        auto *nestedGraph = mainProcessor->getNodeForId(stringToNodeID(id));
        if (nestedGraph == nullptr)
        {
            return nullptr;
        }
        return dynamic_cast<juce::AudioProcessorGraph *>(nestedGraph->getProcessor());
    }

    juce::AudioProcessorGraph *Ducks::getGraph(const std::string &id)
    {
        std::lock_guard<std::mutex> lock(mutex);
        return getGraphUnlocked(id);
    }

    juce::AudioProcessorGraph::Node *Ducks::getNodeUnlocked(const std::string &s) const
    {
        if (mainProcessor == nullptr || s.empty())
        {
            return nullptr;
        }

        const auto parts = splitString(s, '.');
        if (parts.size() == 1)
        {
            return mainProcessor->getNodeForId(stringToNodeID(parts[0]));
        }

        if (parts.size() != 2)
        {
            spdlog::error("Must provide a nodeid in form 'node' or 'graph.node': {0}", s);
            return nullptr;
        }

        auto *graphProc = getGraphUnlocked(parts[0]);
        if (graphProc == nullptr)
        {
            spdlog::error("Unable to locate graph: {0}", parts[0]);
            return nullptr;
        }

        auto *node = graphProc->getNodeForId(stringToNodeID(parts[1]));
        if (node == nullptr)
        {
            spdlog::error("Unable to locate node '{0}' in graph '{1}'", parts[1], parts[0]);
        }
        return node;
    }

    juce::AudioProcessorGraph::Node *Ducks::getNode(const std::string &s)
    {
        std::lock_guard<std::mutex> lock(mutex);
        return getNodeUnlocked(s);
    }

    bool Ducks::setNodeParam(const std::string &s, const std::string &param, float value)
    {
        std::lock_guard<std::mutex> lock(mutex);
        auto *node = getNodeUnlocked(s);
        if (node == nullptr || node->getProcessor() == nullptr)
        {
            spdlog::error("Unable to locate node in the graph: {0}", s);
            return false;
        }

        for (auto *in : node->getProcessor()->getParameters())
        {
            if (in != nullptr && in->getName(kaudioProcessorMaximumStringLength).toStdString() == param)
            {
                in->setValue(value);
                return true;
            }
        }
        spdlog::error("Parameter '{0}' not found on node '{1}'", param, s);
        return false;
    }

    void Ducks::setupDefaultMidiDevicesUnlocked()
    {
        if (deviceManager == nullptr)
        {
            return;
        }
        const auto inputDevice = juce::MidiInput::getDefaultDevice();
        const auto outputDevice = juce::MidiOutput::getDefaultDevice();
        if (inputDevice.identifier.isNotEmpty())
        {
            deviceManager->setMidiInputDeviceEnabled(inputDevice.identifier, true);
            deviceManager->addMidiInputDeviceCallback(inputDevice.identifier, &player);
            enabledMidiInputIds.push_back(inputDevice.identifier);
        }
        if (outputDevice.identifier.isNotEmpty())
        {
            deviceManager->setDefaultMidiOutputDevice(outputDevice.identifier);
        }
    }

    void Ducks::addMidiDevice(const std::string &device)
    {
        runOnMessageThread([this, &device]() {
            std::lock_guard<std::mutex> lock(mutex);
            if (deviceManager == nullptr || device.empty())
            {
                return;
            }
            const juce::String id(device);
            deviceManager->setMidiInputDeviceEnabled(id, true);
            deviceManager->removeMidiInputDeviceCallback(id, &player);
            deviceManager->addMidiInputDeviceCallback(id, &player);
            if (std::find(enabledMidiInputIds.begin(), enabledMidiInputIds.end(), id) == enabledMidiInputIds.end())
            {
                enabledMidiInputIds.push_back(id);
            }
            spdlog::info("Successfully added midi device {0}", device);
        });
    }

    void Ducks::ToggleMidiDevice(const std::string &device, bool enabled)
    {
        runOnMessageThread([this, &device, enabled]() {
            std::lock_guard<std::mutex> lock(mutex);
            if (deviceManager == nullptr || device.empty())
            {
                return;
            }
            deviceManager->setMidiInputDeviceEnabled(device, enabled);
        });
    }

    juce::Array<juce::MidiDeviceInfo> Ducks::listMidiDevices()
    {
        return juce::MidiInput::getAvailableDevices();
    }

    std::shared_ptr<SpectrumAnalyserSlicer> Ducks::getSlicer()
    {
        std::lock_guard<std::mutex> lock(mutex);
        if (mainProcessor == nullptr)
        {
            return nullptr;
        }
        auto *node = mainProcessor->getNodeForId(stringToNodeID(kSpectrumAnalyser));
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

    bool Ducks::launchPluginEditor(const std::string &id,
                                   const audio::proto::v1::audio::AudioProcessorGraph::GUIData::Position &pos,
                                   std::shared_ptr<EditSession> session,
                                   std::string *errorOut)
    {
        juce::AudioProcessorGraph::Node::Ptr nodePtr;
        audio::proto::v1::audio::AudioProcessorGraph::Node protoSnapshot;
        std::string graphId;

        const auto parts = splitString(id, '.');
        if (parts.size() != 2)
        {
            if (errorOut != nullptr)
            {
                *errorOut = "Node ID must be in form 'graphId.nodeId'";
            }
            return false;
        }
        graphId = parts[0];

        {
            std::lock_guard<std::mutex> lock(mutex);
            auto *node = getNodeUnlocked(id);
            if (node == nullptr || node->getProcessor() == nullptr)
            {
                if (errorOut != nullptr)
                {
                    *errorOut = "Node not found: " + id;
                }
                return false;
            }
            nodePtr = node;

            const auto graphIt = graphMap.find(graphId);
            if (graphIt != graphMap.end())
            {
                for (const auto &n : graphIt->second.nodes())
                {
                    if (n.id() == parts[1])
                    {
                        protoSnapshot = n;
                        break;
                    }
                }
            }
            if (protoSnapshot.id().empty())
            {
                protoSnapshot.set_id(parts[1]);
            }
        }

        const juce::Point<int> topLeft(pos.x(), pos.y());
        auto onSaved = [this, graphId](const std::string &savedNodeId, const std::string &stateBase64) {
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
                    n.mutable_instance()->set_state(stateBase64);
                    break;
                }
            }
        };

        auto flag = shuttingDownFlag;
        auto openWindow = [this, nodePtr, protoSnapshot = std::move(protoSnapshot), topLeft, session, onSaved = std::move(onSaved), flag]() mutable {
            if (flag->load())
            {
                if (session != nullptr)
                {
                    session->markClosed();
                }
                return;
            }
            auto *window = activePluginWindows.add(
                new PluginWindow(nodePtr.get(),
                                 PluginWindow::Type::normal,
                                 activePluginWindows,
                                 std::move(protoSnapshot),
                                 topLeft,
                                 session,
                                 std::move(onSaved)));
            window->setAlwaysOnTop(true);
            window->toFront(true);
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

    bool Ducks::AddNode(const std::string &id, const audio::proto::v1::audio::AudioProcessorGraph::Node &node, std::string *errorOut)
    {
        bool ok = false;
        runOnMessageThread([this, &id, &node, errorOut, &ok]() {
            std::lock_guard<std::mutex> lock(mutex);
            auto it = graphMap.find(id);
            if (it == graphMap.end())
            {
                if (errorOut != nullptr)
                {
                    *errorOut = "Graph not found: " + id;
                }
                return;
            }

            if (auto *graphProc = getGraphUnlocked(id))
            {
                auto processor = GenerateGraphNodeUnlocked(node);
                if (processor == nullptr)
                {
                    if (errorOut != nullptr)
                    {
                        *errorOut = "Failed to instantiate processor for node: " + node.id();
                    }
                    return;
                }
                graphProc->addNode(std::move(processor), stringToNodeID(node.id()));
            }

            auto *nodeToAdd = it->second.add_nodes();
            nodeToAdd->CopyFrom(node);
            ok = true;
        });
        return ok;
    }

    bool Ducks::DeleteNode(const std::string &id, const audio::proto::v1::audio::AudioProcessorGraph::Node &node, std::string *errorOut)
    {
        bool ok = false;
        runOnMessageThread([this, &id, &node, errorOut, &ok]() {
            std::lock_guard<std::mutex> lock(mutex);
            auto it = graphMap.find(id);
            if (it == graphMap.end())
            {
                if (errorOut != nullptr)
                {
                    *errorOut = "Graph not found: " + id;
                }
                return;
            }

            if (auto *graphProc = getGraphUnlocked(id))
            {
                if (auto *n = graphProc->getNodeForId(stringToNodeID(node.id())))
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

    bool Ducks::AddConnection(const std::string &id, const audio::proto::v1::audio::AudioProcessorGraph::Connection &con, std::string *errorOut)
    {
        bool ok = false;
        runOnMessageThread([this, &id, &con, errorOut, &ok]() {
            std::lock_guard<std::mutex> lock(mutex);
            auto it = graphMap.find(id);
            if (it == graphMap.end())
            {
                if (errorOut != nullptr)
                {
                    *errorOut = "Graph not found: " + id;
                }
                return;
            }

            if (auto *graphProc = getGraphUnlocked(id))
            {
                AudioProcessorGraphNodeMap nodeMap;
                nodeMap[con.from().nodeid()] = graphProc->getNodeForId(stringToNodeID(con.from().nodeid()));
                nodeMap[con.to().nodeid()] = graphProc->getNodeForId(stringToNodeID(con.to().nodeid()));
                const auto juceCon = GenerateConnectionFromProto(nodeMap, con);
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

            auto *conToAdd = it->second.add_connections();
            conToAdd->CopyFrom(con);
            ok = true;
        });
        return ok;
    }

    bool Ducks::DeleteConnection(const std::string &id, const audio::proto::v1::audio::AudioProcessorGraph::Connection &con, std::string *errorOut)
    {
        bool ok = false;
        runOnMessageThread([this, &id, &con, errorOut, &ok]() {
            std::lock_guard<std::mutex> lock(mutex);
            auto it = graphMap.find(id);
            if (it == graphMap.end())
            {
                if (errorOut != nullptr)
                {
                    *errorOut = "Graph not found: " + id;
                }
                return;
            }

            if (auto *graphProc = getGraphUnlocked(id))
            {
                AudioProcessorGraphNodeMap nodeMap;
                nodeMap[con.from().nodeid()] = graphProc->getNodeForId(stringToNodeID(con.from().nodeid()));
                nodeMap[con.to().nodeid()] = graphProc->getNodeForId(stringToNodeID(con.to().nodeid()));
                if (const auto juceCon = GenerateConnectionFromProto(nodeMap, con))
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
            if (deviceManager != nullptr)
            {
                deviceManager->removeAudioCallback(&player);
            }
            player.setProcessor(nullptr);
            if (mainProcessor != nullptr)
            {
                mainProcessor->enableAllBuses();
                mainProcessor->clear();
            }
            currentlyRunningGraph.clear();
        });
    }
} // namespace ducks
