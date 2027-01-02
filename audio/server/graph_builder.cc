#include "audio/server/graph_builder.h"

#include "spdlog/spdlog.h"

#include "audio/engine/gain_processor.h"
#include "audio/engine/mic_check.h"
#include "audio/engine/spectrum_analyser_processor.h"
#include "audio/engine/types.h"

namespace ducks::native
{
    namespace
    {
        using ProtoGraph = audio::proto::v1::audio::AudioProcessorGraph;
    } // namespace

    uint32_t GraphBuilder::hashNodeId(std::string_view id) noexcept
    {
        return fnv1a32(id);
    }

    AudioGraph::NodeId GraphBuilder::toNodeId(std::string_view id) noexcept
    {
        return hashNodeId(id);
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

    AudioGraph::NodeKind GraphBuilder::nodeKindForProtoType(ProtoGraph::Node::Type type) noexcept
    {
        switch (type)
        {
        case ProtoGraph::Node::InputAudio:
            return AudioGraph::NodeKind::AudioInput;
        case ProtoGraph::Node::OutputAudio:
            return AudioGraph::NodeKind::AudioOutput;
        case ProtoGraph::Node::InputMidi:
            return AudioGraph::NodeKind::MidiInput;
        case ProtoGraph::Node::OutputMidi:
            return AudioGraph::NodeKind::MidiOutput;
        default:
            return AudioGraph::NodeKind::Processor;
        }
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

    std::optional<AudioGraph::Connection> GraphBuilder::mapConnection(
        const AudioGraphNodeMap &nodeMap,
        const ProtoGraph::Connection &connection)
    {
        const auto fromIt = nodeMap.find(connection.from().nodeid());
        if (fromIt == nodeMap.end() || fromIt->second == nullptr)
        {
            spdlog::error("Node not found for connection source port: {0}", connection.from().nodeid());
            return std::nullopt;
        }
        const auto toIt = nodeMap.find(connection.to().nodeid());
        if (toIt == nodeMap.end() || toIt->second == nullptr)
        {
            spdlog::error("Node not found for connection destination port: {0}", connection.to().nodeid());
            return std::nullopt;
        }

        AudioGraph::Connection out;
        out.fromNodeId = fromIt->second->nodeId;
        out.fromChannel = connection.from().ismidi() ? 0 : connection.from().channel();
        out.fromIsMidi = connection.from().ismidi();
        out.toNodeId = toIt->second->nodeId;
        out.toChannel = connection.to().ismidi() ? 0 : connection.to().channel();
        out.toIsMidi = connection.to().ismidi();
        return out;
    }

    std::unique_ptr<AudioProcessor> GraphBuilder::createProcessorForNode(
        const ProtoGraph::Node &node,
        const AudioProcessorGraphMap &graphMap,
        const PluginNodeFactory &pluginFactory,
        const std::shared_ptr<SpectrumAnalyserSlicer> &sharedSlicer)
    {
        switch (node.type())
        {
        case ProtoGraph::Node::InputAudio:
        case ProtoGraph::Node::OutputAudio:
        case ProtoGraph::Node::InputMidi:
        case ProtoGraph::Node::OutputMidi:
            return nullptr;
        case ProtoGraph::Node::MasterGain:
            return std::make_unique<GainProcessor>();
        case ProtoGraph::Node::MicCheck:
            return std::make_unique<MicCheckProcessor>();
        case ProtoGraph::Node::Analyser:
            return std::make_unique<SpectrumAnalyserProcessor>(sharedSlicer);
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
                return buildGraph(it->second, graphMap, pluginFactory, sharedSlicer);
            }
            spdlog::error("Nested graph not found: {0}", node.id());
            return nullptr;
        default:
            spdlog::error("Could not match node type {0}", static_cast<int>(node.type()));
            return nullptr;
        }
    }

    void GraphBuilder::populateGraph(AudioGraph &target,
                                     const ProtoGraph &protoGraph,
                                     const AudioProcessorGraphMap &graphMap,
                                     const PluginNodeFactory &pluginFactory,
                                     const std::shared_ptr<SpectrumAnalyserSlicer> &sharedSlicer)
    {
        spdlog::debug("Creating native AudioGraph {0}", protoGraph.id());
        target.clear();

        AudioGraphNodeMap nodeMap;
        for (const auto &node : protoGraph.nodes())
        {
            spdlog::debug("Generating graph node: {0}", node.id());
            const auto kind = nodeKindForProtoType(node.type());
            std::unique_ptr<AudioProcessor> processor;
            if (kind == AudioGraph::NodeKind::Processor)
            {
                processor = createProcessorForNode(node, graphMap, pluginFactory, sharedSlicer);
                if (processor == nullptr)
                {
                    spdlog::error("Skipping node '{0}': failed to create processor", node.id());
                    continue;
                }
            }
            auto *addedNode = target.addNode(node.id(), std::move(processor), kind);
            if (addedNode != nullptr)
            {
                nodeMap[node.id()] = addedNode;
            }
        }

        for (const auto &con : protoGraph.connections())
        {
            const auto mappedCon = mapConnection(nodeMap, con);
            if (!mappedCon)
            {
                continue;
            }
            if (!target.addConnection(*mappedCon))
            {
                spdlog::error("Unable to connect graph node: {0}:{1}->{2}:{3}",
                              con.from().nodeid(),
                              con.from().channel(),
                              con.to().nodeid(),
                              con.to().channel());
            }
        }
    }

    std::unique_ptr<AudioGraph> GraphBuilder::buildGraph(
        const ProtoGraph &protoGraph,
        const AudioProcessorGraphMap &graphMap,
        const PluginNodeFactory &pluginFactory,
        const std::shared_ptr<SpectrumAnalyserSlicer> &sharedSlicer)
    {
        auto graph = std::make_unique<AudioGraph>();
        populateGraph(*graph, protoGraph, graphMap, pluginFactory, sharedSlicer);
        return graph;
    }

    void GraphBuilder::snapshotPluginStates(const AudioGraph &liveGraph, ProtoGraph *outProto)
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
            auto *liveNode = liveGraph.getNode(toNodeId(node.id()));
            if (liveNode != nullptr && liveNode->getProcessor() != nullptr)
            {
                node.mutable_instance()->set_state(liveNode->getProcessor()->getStateBase64());
            }
        }
    }
} // namespace ducks::native
