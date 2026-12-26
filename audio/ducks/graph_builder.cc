#include "graph_builder.h"

#include "spdlog/spdlog.h"

#include "gain_processor.h"
#include "mic_check.h"
#include "plugin_registry.h"
#include "spectrum_analyser_processor.h"

namespace ducks
{
    namespace
    {
        using ProtoGraph = audio::proto::v1::audio::AudioProcessorGraph;
        using IOType = juce::AudioProcessorGraph::AudioGraphIOProcessor::IODeviceType;

        [[nodiscard]] std::unique_ptr<juce::AudioProcessor> makeIoNode(IOType type)
        {
            return std::make_unique<juce::AudioProcessorGraph::AudioGraphIOProcessor>(type);
        }
    } // namespace

    juce::uint32 GraphBuilder::hashNodeId(std::string_view id) noexcept
    {
        constexpr juce::uint32 kFnvOffsetBasis = 0x811c9dc5u;
        constexpr juce::uint32 kFnvPrime = 0x01000193u;

        juce::uint32 hash = kFnvOffsetBasis;
        for (char ch : id)
        {
            hash ^= static_cast<unsigned char>(ch);
            hash *= kFnvPrime;
        }
        return hash;
    }

    juce::AudioProcessorGraph::NodeID GraphBuilder::toNodeId(std::string_view id) noexcept
    {
        return juce::AudioProcessorGraph::NodeID(hashNodeId(id));
    }

    std::vector<std::string_view> GraphBuilder::splitNodePath(std::string_view path, char delim)
    {
        std::vector<std::string_view> parts;
        std::size_t start = 0;
        std::size_t end = 0;

        while ((start = path.find_first_not_of(delim, end)) != std::string_view::npos)
        {
            end = path.find(delim, start);
            const std::size_t length = (end == std::string_view::npos) ? (path.size() - start) : (end - start);
            parts.push_back(path.substr(start, length));
        }
        return parts;
    }

    ProtoGraph GraphBuilder::buildWrapperGraph(std::string_view graphId)
    {
        using NodeType = ProtoGraph::Node;

        ProtoGraph wrapper;
        wrapper.set_id(kWrapperGraphId);

        const auto addNode = [&wrapper](std::string_view nodeId, NodeType::Type type) {
            auto *n = wrapper.add_nodes();
            n->set_id(nodeId.data(), nodeId.size());
            n->set_type(type);
        };

        const auto addConnection = [&wrapper](std::string_view fromId, int fromCh,
                                              std::string_view toId, int toCh,
                                              bool isMidi = false) {
            auto *c = wrapper.add_connections();
            c->mutable_from()->set_nodeid(fromId.data(), fromId.size());
            c->mutable_from()->set_channel(fromCh);
            c->mutable_from()->set_ismidi(isMidi);
            c->mutable_to()->set_nodeid(toId.data(), toId.size());
            c->mutable_to()->set_channel(toCh);
            c->mutable_to()->set_ismidi(isMidi);
        };

        addNode(kMainAudioInput, NodeType::InputAudio);
        addNode(kMainAudioOutput, NodeType::OutputAudio);
        addNode(kMainMidiInput, NodeType::InputMidi);
        addNode(kMainMidiOutput, NodeType::OutputMidi);
        addNode(kMicCheck, NodeType::MicCheck);
        addNode(kMasterGain, NodeType::MasterGain);
        addNode(kSpectrumAnalyser, NodeType::Analyser);
        addNode(graphId, NodeType::Graph);

        // InputAudio -> MicCheck -> custom graph -> MasterGain -> SpectrumAnalyser -> OutputAudio
        addConnection(kMainAudioInput, 0, kMicCheck, 0);
        addConnection(kMainAudioInput, 1, kMicCheck, 1);
        addConnection(kMicCheck, 0, graphId, 0);
        addConnection(kMicCheck, 1, graphId, 1);
        addConnection(kMainMidiInput, 0, graphId, 0, true);
        addConnection(graphId, 0, kMasterGain, 0);
        addConnection(graphId, 1, kMasterGain, 1);
        addConnection(kMasterGain, 0, kSpectrumAnalyser, 0);
        addConnection(kMasterGain, 1, kSpectrumAnalyser, 1);
        addConnection(kSpectrumAnalyser, 0, kMainAudioOutput, 0);
        addConnection(kSpectrumAnalyser, 1, kMainAudioOutput, 1);
        addConnection(graphId, 0, kMainMidiOutput, 0, true);

        return wrapper;
    }

    std::optional<juce::AudioProcessorGraph::NodeAndChannel> GraphBuilder::mapPortToNodeAndChannel(
        const AudioProcessorGraphNodeMap &nodeMap,
        const ProtoGraph::Port &port)
    {
        const auto it = nodeMap.find(port.nodeid());
        if (it == nodeMap.end() || it->second == nullptr)
        {
            spdlog::error("Node not found for connection port: {0}", port.nodeid());
            return std::nullopt;
        }

        const int channel = port.ismidi() ? juce::AudioProcessorGraph::midiChannelIndex : port.channel();
        return juce::AudioProcessorGraph::NodeAndChannel{it->second->nodeID, channel};
    }

    std::optional<juce::AudioProcessorGraph::Connection> GraphBuilder::mapConnection(
        const AudioProcessorGraphNodeMap &nodeMap,
        const ProtoGraph::Connection &connection)
    {
        const auto from = mapPortToNodeAndChannel(nodeMap, connection.from());
        const auto to = mapPortToNodeAndChannel(nodeMap, connection.to());
        if (!from || !to)
        {
            return std::nullopt;
        }
        return juce::AudioProcessorGraph::Connection{*from, *to};
    }

    std::unique_ptr<juce::AudioProcessor> GraphBuilder::createProcessorForNode(
        const ProtoGraph::Node &node,
        const AudioProcessorGraphMap &graphMap,
        const PluginNodeFactory &pluginFactory)
    {
        switch (node.type())
        {
        case ProtoGraph::Node::InputAudio:
            return makeIoNode(IOType::audioInputNode);
        case ProtoGraph::Node::OutputAudio:
            return makeIoNode(IOType::audioOutputNode);
        case ProtoGraph::Node::InputMidi:
            return makeIoNode(IOType::midiInputNode);
        case ProtoGraph::Node::OutputMidi:
            return makeIoNode(IOType::midiOutputNode);
        case ProtoGraph::Node::MasterGain:
            return std::make_unique<GainProcessor>();
        case ProtoGraph::Node::MicCheck:
            return std::make_unique<MicCheckProcessor>();
        case ProtoGraph::Node::Analyser:
            return std::make_unique<SpectrumAnalyserProcessor>();
        case ProtoGraph::Node::Plugin:
            if (!pluginFactory)
            {
                spdlog::error("Plugin factory is not configured while creating node: {0}", node.id());
                return nullptr;
            }
            return pluginFactory(node);
        case ProtoGraph::Node::Graph:
            if (const auto it = graphMap.find(node.id()); it != graphMap.end())
            {
                return buildGraph(it->second, graphMap, pluginFactory);
            }
            spdlog::error("Nested graph not found: {0}", node.id());
            return nullptr;
        default:
            spdlog::error("Could not match node type {0}", static_cast<int>(node.type()));
            return nullptr;
        }
    }

    void GraphBuilder::populateGraph(juce::AudioProcessorGraph &target,
                                     const ProtoGraph &protoGraph,
                                     const AudioProcessorGraphMap &graphMap,
                                     const PluginNodeFactory &pluginFactory)
    {
        spdlog::debug("Creating AudioProcessorGraph {0}", protoGraph.id());
        target.enableAllBuses();
        target.clear();

        AudioProcessorGraphNodeMap nodeMap;
        for (const auto &node : protoGraph.nodes())
        {
            spdlog::debug("Generating graph node: {0}", node.id());
            auto processor = createProcessorForNode(node, graphMap, pluginFactory);
            if (processor == nullptr)
            {
                spdlog::error("Skipping node '{0}': failed to create processor", node.id());
                continue;
            }
            auto addedNode = target.addNode(std::move(processor), toNodeId(node.id()));
            if (addedNode != nullptr)
            {
                nodeMap[node.id()] = addedNode;
            }
        }

        for (const auto &con : protoGraph.connections())
        {
            const auto juceCon = mapConnection(nodeMap, con);
            if (!juceCon)
            {
                continue;
            }
            if (!target.addConnection(*juceCon))
            {
                spdlog::error("Unable to connect graph node: {0}:{1}->{2}:{3}",
                              con.from().nodeid(),
                              con.from().channel(),
                              con.to().nodeid(),
                              con.to().channel());
            }
        }
    }

    std::unique_ptr<juce::AudioProcessorGraph> GraphBuilder::buildGraph(
        const ProtoGraph &protoGraph,
        const AudioProcessorGraphMap &graphMap,
        const PluginNodeFactory &pluginFactory)
    {
        auto graph = std::make_unique<juce::AudioProcessorGraph>();
        populateGraph(*graph, protoGraph, graphMap, pluginFactory);
        return graph;
    }

    void GraphBuilder::snapshotPluginStates(const juce::AudioProcessorGraph &liveGraph,
                                            ProtoGraph *outProto)
    {
        if (outProto == nullptr)
        {
            return;
        }
        for (auto &node : *outProto->mutable_nodes())
        {
            if (node.type() != ProtoGraph::Node::Plugin)
            {
                continue;
            }
            auto *liveNode = liveGraph.getNodeForId(toNodeId(node.id()));
            if (liveNode != nullptr && liveNode->getProcessor() != nullptr)
            {
                node.mutable_instance()->set_state(
                    PluginRegistry::captureStateBase64(*liveNode->getProcessor()));
            }
        }
    }
} // namespace ducks
