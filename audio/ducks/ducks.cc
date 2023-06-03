#include <string>
#include <iostream>
#include <filesystem>

#include <google/protobuf/text_format.h>

#include "spdlog/spdlog.h"

#include "ducks.h"
#include "gain_processor.h"
#include "spectrum_analyser_processor.h"
// #include "utils.h"

namespace ducks
{
    Ducks::Ducks()
        : deviceManager(std::make_unique<juce::AudioDeviceManager>()),
          mainProcessor(std::make_unique<juce::AudioProcessorGraph>()),
          pool(3){};

    void Ducks::shutdown()
    {
        deviceManager = nullptr;
        mainProcessor = nullptr;
    }

    void Ducks::StartAndLoad(int inputChannels, int outputChannels)
    {
        spdlog::info("Starting device manage and loading plugins");
        Start(inputChannels, outputChannels);
        setupDefaultMidiDevices();
        loadPlugins();
    }
    std::string Ducks::Start(int inputChannels, int outputChannels)
    {
        auto status = deviceManager->initialiseWithDefaultDevices(inputChannels, outputChannels);
        auto errorMessage = status.toStdString();
        if (errorMessage == "")
        {
            errorMessage = "no errors";
        }
        spdlog::info("Device initialzing inputs[{0}] outputs[{1}]: {2}", inputChannels, outputChannels, errorMessage);
        return status.toStdString();
    }
    void Ducks::setConfig(std::shared_ptr<Config> cfg)
    {
        this->cfg = cfg;
    }

    // i'm pretty sure i'm auto casting from juce::StringArray to juce::String lol
    ducks::Device Ducks::generateDevice(juce::AudioIODeviceType *type, juce::String deviceNames)
    {
        ducks::Device device;
        device.name = deviceNames;

        spdlog::debug("Generating Device: {0}:{1}", type->getTypeName().toStdString(), device.name.toStdString());

        auto ioDevice = type->createDevice(device.name, device.name);
        if (ioDevice == nullptr)
        {
            spdlog::error("Cannot create io device: {0}:{1}", type->getTypeName().toStdString(), device.name.toStdString());
        }

        device.defaultBufferSize = ioDevice->getDefaultBufferSize();
        device.inputChannelNames = ioDevice->getInputChannelNames();
        device.outputChannelNames = ioDevice->getOutputChannelNames();
        device.availableBufferSizes = ioDevice->getAvailableBufferSizes();
        device.availableSampleRate = ioDevice->getAvailableSampleRates();
        delete ioDevice;
        return device;
    }

    ducks::DeviceType Ducks::generateDeviceType(juce::AudioIODeviceType *type)
    {
        ducks::DeviceType deviceType;
        deviceType.name = type->getTypeName();
        deviceType.hasSeparateInputsAndOutputs = type->hasSeparateInputsAndOutputs();
        spdlog::debug("Generating DeviceType: {0} seperated In/Out: {1}", deviceType.name.toStdString(), deviceType.hasSeparateInputsAndOutputs);

        for (auto &out : type->getDeviceNames(false))
        {
            auto output = generateDevice(type, out);
            deviceType.outputs.push_back(output);
        }

        for (auto &out : type->getDeviceNames(true))
        {
            auto input = generateDevice(type, out);
            deviceType.inputs.push_back(input);
        }

        return deviceType;
    }

    std::vector<ducks::DeviceType> Ducks::ListAudioDevices()
    {
        std::vector<ducks::DeviceType> deviceTypes;
        for (auto *type : deviceManager->getAvailableDeviceTypes())
        {
            auto deviceType = generateDeviceType(type);
            deviceTypes.push_back(deviceType);
        }
        return deviceTypes;
    }

    juce::OwnedArray<juce::PluginDescription> const &Ducks::getPluginList()
    {
        if (pluginDescriptions.size() == 0)
        {
            loadPlugins();
        }
        else
        {
            spdlog::debug("Plugins already loaded, using cache");
        }
        return pluginDescriptions;
    }

    void Ducks::loadPlugins()
    {
        spdlog::debug("Loading/Reloading plugins");

        pluginFormatManager.addDefaultFormats();

        const auto list = getFilesByExtension();
        for (auto const &file : std::as_const(list))
        {
            for (int i = 0; i < pluginFormatManager.getNumFormats(); ++i)
            {
                spdlog::debug("Loading plugin: {0}", file);
                pluginList.scanAndAddFile(file, true, pluginDescriptions,
                                          *pluginFormatManager.getFormat(i));
            }
        }
    }

    std::vector<std::string> Ducks::getFilesByExtension()
    {
        std::vector<std::string> files;
        try
        {
            for (const auto &entry : std::filesystem::recursive_directory_iterator(cfg->pluginDirectory()))
            {
                if (entry.is_regular_file() && entry.path().extension() == cfg->pluginExtension())
                {
                    files.push_back(entry.path().string());
                }
            }
        }
        catch (std::exception &e)
        {
            spdlog::error("Problem loading plugins by file extension: {0}", e.what());
        }

        return files;
    }

    std::unique_ptr<juce::AudioProcessor> Ducks::getPluginInstance(std::string name, double rate, int blockSize)
    {
        auto index = pluginIndexByName(name);
        if (index == -1)
        {
            spdlog::error("Plugin either doesn't exist or isn't loaded: {0}", name);
        }

        juce::String msg("Could not load plugin [" + name + "]");

        auto instance = pluginFormatManager.createPluginInstance(*pluginDescriptions[index],
                                                                 rate,
                                                                 blockSize,
                                                                 msg);
        if (msg.isNotEmpty())
        {
            spdlog::error("Problem creating plugin: {0}", msg.toStdString());
        }
        // TODO: we probably need to save the instace to be able to
        // manipulate later
        return std::move(instance);
    }

    int Ducks::pluginIndexByName(std::string name)
    {
        for (int i = 0; i < pluginDescriptions.size(); i++)
        {
            if (pluginDescriptions[i]->name.compare(name) == 0)
            {
                return i;
            }
        }
        return -1;
    }

    const juce::PluginDescription &Ducks::getPlugin(std::string name)
    {
        int i = pluginIndexByName(name);
        if (i == -1)
        {
            spdlog::error("Plugin either doesn't exist or isn't loaded: {0}", name);
        }

        return *pluginDescriptions[i];
    }

    std::string Ducks::setAudioDevice(std::string type, std::string input, std::string output)
    {
        deviceManager->setCurrentAudioDeviceType(type, true);

        auto config = deviceManager->getAudioDeviceSetup();
        config.outputDeviceName = input;
        config.inputDeviceName = output;
        config.useDefaultInputChannels = true;
        auto error = deviceManager->setAudioDeviceSetup(config, true);

        if (error != "")
        {
            spdlog::error("Problem setting audio device: type[{0}] input[{1}] output[{2}] : {3}", type, input, output, error.toStdString());
        }
        else
        {
            spdlog::debug("Successfully set the audio device: {0}:{1}", input, output);
        }

        return error.toStdString();
    }

    juce::AudioIODevice *Ducks::CurrentAudioDevice()
    {
        auto device = deviceManager->getCurrentAudioDevice();
        if (device == nullptr)
        {
            spdlog::error("Audio device not selected");
        }
        return device;
    }

    std::unique_ptr<juce::AudioProcessor> Ducks::GenerateGraphNode(const audio::proto::v1::audio::AudioProcessorGraph::Node node)
    {
        switch (node.type())
        {
        case audio::proto::v1::audio::AudioProcessorGraph::Node::InputAudio:
            return GenerateInputNode();
        case audio::proto::v1::audio::AudioProcessorGraph::Node::OutputAudio:
            return GenerateOutputNode();
        case audio::proto::v1::audio::AudioProcessorGraph::Node::Plugin:
            return GeneratePluginNode(node);
        case audio::proto::v1::audio::AudioProcessorGraph::Node::InputMidi:
            return GenerateMidiInputNode();
        case audio::proto::v1::audio::AudioProcessorGraph::Node::OutputMidi:
            return GenerateMidiOutputNode();
        case audio::proto::v1::audio::AudioProcessorGraph::Node::MasterGain:
            return GenerateMasterGainNode();
        case audio::proto::v1::audio::AudioProcessorGraph::Node::Analyser:
            return GenerateSpectrumAnalyser();
        case audio::proto::v1::audio::AudioProcessorGraph::Node::Graph:
            if (graphMap.find(node.id()) != graphMap.end())
            {
                return GenerateGraph(graphMap[node.id()], false);
            }
        default:
            spdlog::error("could not match node type {0}", node.type());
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
    std::unique_ptr<juce::AudioProcessor> Ducks::GeneratePluginNode(const audio::proto::v1::audio::AudioProcessorGraph::Node node)
    {
        auto pluginInstanceMeta = node.instance();
        auto instance = getPluginInstance(pluginInstanceMeta.name(),
                                          deviceManager->getAudioDeviceSetup().sampleRate,
                                          deviceManager->getAudioDeviceSetup().bufferSize);
        for (auto param : pluginInstanceMeta.parameters())
        {
            for (const auto &in : instance->getParameters())
            {
                if (in->getName(kaudioProcessorMaximumStringLength).toStdString() == param.name())
                {
                    in->setValue(param.value());
                    break;
                }
            }
        }

        // load the saved state of the plugin
        if (pluginInstanceMeta.state() != "")
        {
            juce::MemoryBlock m;
            m.fromBase64Encoding(pluginInstanceMeta.state());
            instance->setStateInformation(m.getData(), (int)m.getSize());
        }

        instance->enableAllBuses();
        return std::move(instance);
    }

    juce::AudioProcessorGraph::NodeAndChannel Ducks::GenerateNodeAndChannelFromPort(AudioProcessorGraphNodeMap nodeMap, audio::proto::v1::audio::AudioProcessorGraph::Port port)
    {
        auto channel = port.channel();
        if (port.ismidi())
        {
            channel = juce::AudioProcessorGraph::midiChannelIndex;
        }

        return {nodeMap[port.nodeid()]->nodeID, channel};
    }

    juce::AudioProcessorGraph::Connection Ducks::GenerateConnectionFromProto(AudioProcessorGraphNodeMap nodeMap, audio::proto::v1::audio::AudioProcessorGraph::Connection connection)
    {
        auto from = GenerateNodeAndChannelFromPort(nodeMap, connection.from());
        auto to = GenerateNodeAndChannelFromPort(nodeMap, connection.to());

        return {from, to};
    }

    std::unique_ptr<juce::AudioProcessorGraph> Ducks::GenerateGraph(const audio::proto::v1::audio::AudioProcessorGraph graph, bool useMain)
    {
        std::unique_ptr<juce::AudioProcessorGraph> newGraph = std::make_unique<juce::AudioProcessorGraph>();

        spdlog::debug("Creating AudioProcessorGraph {0}", graph.id());
        if (useMain)
        {
            mainProcessor->enableAllBuses();
            mainProcessor->clear();
        }
        else
        {
            newGraph->enableAllBuses();
            newGraph->clear();
        }

        // add nodes to graph and store their id's
        AudioProcessorGraphNodeMap nodeMap;
        for (const auto &node : graph.nodes())
        {
            spdlog::debug("Generating graph node: {0}", node.id());
            auto id = stringToNodeID(node.id());
            if (useMain)
            {
                nodeMap[node.id()] = mainProcessor->addNode(GenerateGraphNode(node), id);
            }
            else
            {
                nodeMap[node.id()] = newGraph->addNode(GenerateGraphNode(node), id);
            }
        }

        // add connections
        for (auto con : graph.connections())
        {
            auto success = false;
            if (useMain)
            {
                success = mainProcessor->addConnection(GenerateConnectionFromProto(nodeMap, con));
            }
            else
            {
                success = newGraph->addConnection(GenerateConnectionFromProto(nodeMap, con));
            }

            if (!success)
            {
                spdlog::error("Unable to connect graph node: {0}:{1}->{2}:{3}",
                              con.from().nodeid(),
                              con.from().channel(),
                              con.to().nodeid(),
                              con.to().channel());
            }
        }

        if (useMain)
        {
            return nullptr;
        }
        return std::move(newGraph);
    }

    void Ducks::GetCurrentGraph(audio::proto::v1::audio::AudioProcessorGraph *graph)
    {
        if (currentlyRunningGraph == "")
        {
            spdlog::info("No graph currently running.");
            return;
        }
        GenerateProtoGraph(currentlyRunningGraph, graph);
    }
    void Ducks::GenerateProtoGraph(std::string id, audio::proto::v1::audio::AudioProcessorGraph *graph)
    {

        if (graphMap.find(id) == graphMap.end())
        {
            spdlog::error("Unable to find specified graph: {0}", id);
            return;
        }

        auto g = getGraph(id);

        // copy the saved graph over
        graph->CopyFrom(graphMap[id]);

        for (audio::proto::v1::audio::AudioProcessorGraph::Node &c : *graph->mutable_nodes())
        {
            if (c.type() == audio::proto::v1::audio::AudioProcessorGraph::Node::Plugin)
            {
                // grab the plugin instance
                auto n = g->getNodeForId(stringToNodeID(c.id()));
                juce::MemoryBlock m;
                n->getProcessor()->getStateInformation(m);
                auto str = m.toBase64Encoding().toStdString();
                c.mutable_instance()->set_state(str);
            }
        }
    }

    void Ducks::CreateGraph(const audio::proto::v1::audio::AudioProcessorGraph graph)
    {
        graphMap[graph.id()] = graph;
    }

    std::string Ducks::GenerateWrapperGraphConnectionPort(std::string id, std::string channel, bool midi)
    {
        if (midi)
        {
            return "nodeId: '" + id + "', isMidi: true";
        }
        return "nodeId: '" + id + "', channel: " + channel + "";
    }
    std::string Ducks::GenerateWrapperGraphConnection(std::string fnodeId, std::string fchannel, std::string tnodeId, std::string tchannel, bool midi)
    {
        std::string from = "from: {" + GenerateWrapperGraphConnectionPort(fnodeId, fchannel, midi) + "}";
        std::string to = "to: {" + GenerateWrapperGraphConnectionPort(tnodeId, tchannel, midi) + "}";
        return from + "," + to;
    }
    std::string Ducks::GenerateWrapperGraphNode(std::string id, std::string type)
    {
        return "id: '" + id + "', type: " + type + "";
    }
    std::string Ducks::GenerateWrapperGraph(std::string id)
    {
        std::vector<std::string> nodes;
        nodes.push_back(GenerateWrapperGraphNode(kMainAudioInput, "InputAudio"));
        nodes.push_back(GenerateWrapperGraphNode(kMainAudioOutput, "OutputAudio"));
        nodes.push_back(GenerateWrapperGraphNode(kMainMidiInput, "InputMidi"));
        nodes.push_back(GenerateWrapperGraphNode(kMainMidiOutput, "OutputMidi"));
        nodes.push_back(GenerateWrapperGraphNode(kMasterGain, "MasterGain"));
        // nodes.push_back(GenerateWrapperGraphNode(kSpectrumAnalyser, "Analyser"));
        nodes.push_back(GenerateWrapperGraphNode(id, "Graph"));

        std::string rval = "id: '__WRAPPER_GRAPH__',";
        for (auto a : nodes)
        {
            rval += "nodes: {" + a + "},";
        }

        // in -> custom graph -> master gain -> out
        std::vector<std::string> connections;
        connections.push_back(GenerateWrapperGraphConnection(kMainAudioInput, "0", id, "0", false));
        connections.push_back(GenerateWrapperGraphConnection(kMainAudioInput, "1", id, "1", false));
        connections.push_back(GenerateWrapperGraphConnection(kMainMidiInput, "0", id, "0", true));
        connections.push_back(GenerateWrapperGraphConnection(id, "0", kMasterGain, "0", false));
        connections.push_back(GenerateWrapperGraphConnection(id, "1", kMasterGain, "1", false));
        connections.push_back(GenerateWrapperGraphConnection(kMasterGain, "0", kMainAudioOutput, "0", false));
        connections.push_back(GenerateWrapperGraphConnection(kMasterGain, "1", kMainAudioOutput, "1", false));
        //connections.push_back(GenerateWrapperGraphConnection(kSpectrumAnalyser, "0", kMainAudioOutput, "0", false));
        //connections.push_back(GenerateWrapperGraphConnection(kSpectrumAnalyser, "1", kMainAudioOutput, "1", false));
        connections.push_back(GenerateWrapperGraphConnection(id, "0", kMainMidiOutput, "0", true));

        for (auto a : connections)
        {
            rval += "connections: {" + a + "},";
        }

        return rval;
    }
    void Ducks::EnableGraph(std::string id)
    {
        if (graphMap.find(id) == graphMap.end())
        {
            spdlog::error("Unable to find specified graph: {0}", id);
            return;
        }
        audio::proto::v1::audio::AudioProcessorGraph graph;
        auto parsed = google::protobuf::TextFormat::ParseFromString(GenerateWrapperGraph(id), &graph);
        if (!parsed)
        {
            spdlog::error("Unabled to parse graph string");
            spdlog::debug("Full graph proto: {0}", GenerateWrapperGraph(id));
            return;
        }
        // graph.

        spdlog::info("Successfully parsed graph proto");
        // mainProcessor->enableAllBuses();
        // mainProcessor->clear();

        // spdlog::info("are you getting here");

        // mainProcessor = nullptr;
        GenerateGraph(graph, true);

        player.setProcessor(mainProcessor.get());

        deviceManager->addAudioCallback(&player);
        currentlyRunningGraph = id;
    }

    AudioProcessorGraphMap Ducks::ListGraphs()
    {
        return graphMap;
    }
    juce::AudioProcessorGraph::NodeID Ducks::stringToNodeID(std::string str)
    {
        return juce::AudioProcessorGraph::NodeID(stringToUint(str));
    }

    juce::uint32 Ducks::stringToUint(std::string s)
    {
        uint32_t hash = 0x811c9dc5;
        uint32_t prime = 0x1000193;

        for (int i = 0; i < s.size(); ++i)
        {
            uint8_t value = s[i];
            hash = hash ^ value;
            hash *= prime;
        }

        return hash;
    }

    std::vector<std::string> string_split(std::string &str, char delim)
    {
        std::vector<std::string> strings;
        size_t start;
        size_t end = 0;

        while ((start = str.find_first_not_of(delim, end)) != std::string::npos)
        {
            end = str.find(delim, start);
            strings.push_back(str.substr(start, end - start));
        }
        return strings;
    }

    juce::AudioProcessorGraph *Ducks::getGraph(std::string id)
    {
        auto nestedGraph = mainProcessor->getNodeForId(stringToNodeID(id));
        return (juce::AudioProcessorGraph *)(nestedGraph->getProcessor());
    }

    juce::AudioProcessorGraph::Node *Ducks::getNode(std::string s)
    {
        // need to split the string
        // just assume each of them are graphs
        // last one must be node
        // banger.vocoder
        auto parts = string_split(s, '.');

        if (parts.size() != 2)
        {
            spdlog::error("Must provide a nodeid with a value of foo.bar: {0}", s);
            return nullptr;
        }

        auto graphProce = getGraph(parts[0]);
        auto node = graphProce->getNodeForId(stringToNodeID(parts[1]));

        // for(int i =0; i < parts.size()-1; i++)
        // {
        //     auto next = current->getNodeForId(stringToNodeID(parts[i]));
        //     if (next == nullptr)
        //     {
        //         return nullptr;
        //     }

        //     current = (juce::AudioProcessorGraph *)next;
        // }

        // auto node = current->getNodeForId(stringToNodeID(parts[parts.size()-1]));
        if (node == nullptr)
        {
            spdlog::error("Unable to locate node in the graph");
        }
        else
        {
            // node->nodeID;
            spdlog::info("Going to open {0}", parts[1]);
        }
        return node;
    }
    void Ducks::setNodeParam(std::string s, std::string param, float value)
    {
        // TODO: we need to split on the . currently we can only
        // modify grain we can't modify nested params.
        auto node = mainProcessor->getNodeForId(stringToNodeID(s));
        if (node == nullptr)
        {
            spdlog::error("Unable to locate node in the graph");
        }

        for (const auto &in : node->getProcessor()->getParameters())
        {
            if (in->getName(kaudioProcessorMaximumStringLength).toStdString() == param)
            {
                in->setValue(value);
                break;
            }
        }
    }

    void Ducks::setupDefaultMidiDevices()
    {
        auto inputDevice = juce::MidiInput::getDefaultDevice();
        auto outputDevice = juce::MidiOutput::getDefaultDevice();
        deviceManager->setMidiInputDeviceEnabled(inputDevice.identifier, true);
        deviceManager->addMidiInputDeviceCallback(inputDevice.identifier, &player);
        deviceManager->setDefaultMidiOutputDevice(outputDevice.identifier);
    }

    void Ducks::addMidiDevice(std::string device)
    {
        ToggleMidiDevice(device, true);
        deviceManager->addMidiInputDeviceCallback(device, &player);
        spdlog::info("Successfully added midi device {0}", device);
    }

    void Ducks::ToggleMidiDevice(std::string device, bool enabled)
    {
        deviceManager->setMidiInputDeviceEnabled(device, enabled);
    }
    juce::Array<juce::MidiDeviceInfo> Ducks::listMidiDevices()
    {
        return juce::MidiInput::getAvailableDevices();
    }
    std::shared_ptr<SpectrumAnalyserSlicer> Ducks::getSlicer()
    {
        auto node = mainProcessor->getNodeForId(stringToNodeID(kSpectrumAnalyser));
        if (node == nullptr)
        {
            spdlog::error("Unable to locate spectrum analyser in the graph");
            return nullptr;
        }
        auto processor = node->getProcessor();

        return ((SpectrumAnalyserProcessor *)processor)->getSlicer();
    }

    void Ducks::launchPluginEditor(grpc::ServerContext *context, grpc::ServerWriter<audio::proto::v1::audio::EditPluginResponse> *writer, std::string id, audio::proto::v1::audio::AudioProcessorGraph::GUIData::Position pos)
    {
        auto node = getNode(id);

        auto parts = string_split(id, '.');
        // audio::proto::v1::audio::AudioProcessorGraph_Node &protoNode;
        // audio::proto::v1::audio::AudioProcessorGraph_Node &c : *graph->mutable_nodes()
        for (auto &n : *graphMap[currentlyRunningGraph].mutable_nodes())
        {
            if (n.id() == parts[1])
            {
                auto topLeftPoint = juce::Point<int>(pos.x(), pos.y());
                // auto pluginWindowGenerator = [&]() -> PluginWindow* {
                //     return new PluginWindow(node, PluginWindow::Type::normal, activePluginWindows, n, topLeftPoint, context, writer);
                // };
                // auto window = new PluginWindow();

                std::unique_ptr<EditorThread> e = std::make_unique<EditorThread>(node, activePluginWindows, n, topLeftPoint, context, writer);

                pool.addJob(e.get(), false);
                jobsInProgress.add(e.release());
                return;
            }
        }

        // std::unique_ptr<PluginWindow> w = std::make_unique<PluginWindow>(node, PluginWindow::Type::normal, activePluginWindows);
    }

    void Ducks::AddNode(std::string id, audio::proto::v1::audio::AudioProcessorGraph::Node node)
    {
        auto graphProce = getGraph(id);
        auto i = stringToNodeID(node.id());

        graphProce->addNode(GenerateGraphNode(node), i);

        auto nodeToAdd = graphMap[id].add_nodes();
        nodeToAdd->CopyFrom(node);
    }
    void Ducks::DeleteNode(std::string id, audio::proto::v1::audio::AudioProcessorGraph::Node node)
    {
        auto graphProce = getGraph(id);
        auto n = graphProce->getNodeForId(stringToNodeID(node.id()));
        graphProce->removeNode(n);

        int index = 0;
        for (int i = 0; i < graphMap[id].nodes_size(); i++)
        {
            if (graphMap[id].nodes()[i].id() == node.id())
            {
                index = i;
                break;
            }
        }

        graphMap[id].mutable_nodes()->SwapElements(index, graphMap[id].nodes_size() - 1);
        graphMap[id].mutable_nodes()->RemoveLast();
    }
    void Ducks::AddConnection(std::string id, audio::proto::v1::audio::AudioProcessorGraph::Connection con)
    {
        auto graphProce = getGraph(id);
        AudioProcessorGraphNodeMap nodeMap;
        nodeMap[con.from().nodeid()] = graphProce->getNodeForId(stringToNodeID(con.from().nodeid()));
        nodeMap[con.to().nodeid()] = graphProce->getNodeForId(stringToNodeID(con.to().nodeid()));

        auto success = graphProce->addConnection(GenerateConnectionFromProto(nodeMap, con));

        if (!success)
        {
            spdlog::error("Unable to connect graph node: {0}:{1}->{2}:{3}",
                          con.from().nodeid(),
                          con.from().channel(),
                          con.to().nodeid(),
                          con.to().channel());
        }
        // auto graph = graphMap[id];
        audio::proto::v1::audio::AudioProcessorGraph graph;
        graph.CopyFrom(graphMap[id]);
        auto conToAdd = graph.add_connections();
        conToAdd->CopyFrom(con);

        CreateGraph(graph);
    }
    void Ducks::DeleteConnection(std::string id, audio::proto::v1::audio::AudioProcessorGraph::Connection con)
    {
        auto graphProce = getGraph(id);
        AudioProcessorGraphNodeMap nodeMap;
        nodeMap[con.from().nodeid()] = graphProce->getNodeForId(stringToNodeID(con.from().nodeid()));
        nodeMap[con.to().nodeid()] = graphProce->getNodeForId(stringToNodeID(con.to().nodeid()));
        auto c = GenerateConnectionFromProto(nodeMap, con);
        graphProce->removeConnection(c);

        int index = 0;
        for (int i = 0; i < graphMap[id].connections_size(); i++)
        {
            if (graphMap[id].connections()[i].from().nodeid() == con.from().nodeid() &&
                graphMap[id].connections()[i].from().channel() == con.from().channel() &&
                graphMap[id].connections()[i].from().ismidi() == con.from().ismidi() &&
                graphMap[id].connections()[i].to().nodeid() == con.to().nodeid() &&
                graphMap[id].connections()[i].to().channel() == con.to().channel() &&
                graphMap[id].connections()[i].to().ismidi() == con.to().ismidi())
            {
                index = i;
                break;
            }
        }

        graphMap[id].mutable_connections()->SwapElements(index, graphMap[id].connections_size() - 1);
        graphMap[id].mutable_connections()->RemoveLast();
    }

    void Ducks::StopGraph()
    {
        mainProcessor->enableAllBuses();
        mainProcessor->clear();
        currentlyRunningGraph = "";
    }
} // namespace ducks
