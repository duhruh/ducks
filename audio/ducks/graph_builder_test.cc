#include "graph_builder.h"

#include <string_view>

#include <gtest/gtest.h>

#include "gain_processor.h"
#include "spectrum_analyser_processor.h"

namespace ducks
{
    namespace
    {
        using ProtoGraph = audio::proto::v1::audio::AudioProcessorGraph;

        bool hasNode(const ProtoGraph &graph, std::string_view id, ProtoGraph::Node::Type type)
        {
            for (const auto &node : graph.nodes())
            {
                if (node.id() == id && node.type() == type)
                {
                    return true;
                }
            }
            return false;
        }

        bool hasConnection(const ProtoGraph &graph,
                           std::string_view fromId, int fromCh,
                           std::string_view toId, int toCh,
                           bool isMidi = false)
        {
            for (const auto &con : graph.connections())
            {
                if (con.from().nodeid() == fromId &&
                    con.from().channel() == fromCh &&
                    con.from().ismidi() == isMidi &&
                    con.to().nodeid() == toId &&
                    con.to().channel() == toCh &&
                    con.to().ismidi() == isMidi)
                {
                    return true;
                }
            }
            return false;
        }

        TEST(GraphBuilderTest, HashNodeIdMatchesExpectedFnv1a)
        {
            // Standard FNV-1a 32-bit test vectors
            EXPECT_EQ(GraphBuilder::hashNodeId(""), 0x811c9dc5u);
            EXPECT_EQ(GraphBuilder::hashNodeId("a"), 0xe40c292cu);
            EXPECT_EQ(GraphBuilder::hashNodeId("foobar"), 0xbf9cf968u);

            EXPECT_EQ(GraphBuilder::toNodeId("node_1"), GraphBuilder::toNodeId("node_1"));
            EXPECT_NE(GraphBuilder::toNodeId("node_1"), GraphBuilder::toNodeId("node_2"));
        }

        TEST(GraphBuilderTest, SplitNodePathHandlesEdgeCases)
        {
            EXPECT_TRUE(GraphBuilder::splitNodePath("").empty());
            EXPECT_TRUE(GraphBuilder::splitNodePath("...").empty());

            const auto single = GraphBuilder::splitNodePath("master");
            ASSERT_EQ(single.size(), 1u);
            EXPECT_EQ(single[0], "master");

            const auto pair = GraphBuilder::splitNodePath("graphA.nodeB");
            ASSERT_EQ(pair.size(), 2u);
            EXPECT_EQ(pair[0], "graphA");
            EXPECT_EQ(pair[1], "nodeB");

            const auto trimmed = GraphBuilder::splitNodePath(".graphA..nodeB.");
            ASSERT_EQ(trimmed.size(), 2u);
            EXPECT_EQ(trimmed[0], "graphA");
            EXPECT_EQ(trimmed[1], "nodeB");

            const auto triple = GraphBuilder::splitNodePath("a.b.c");
            ASSERT_EQ(triple.size(), 3u);
            EXPECT_EQ(triple[0], "a");
            EXPECT_EQ(triple[1], "b");
            EXPECT_EQ(triple[2], "c");
        }

        TEST(GraphBuilderTest, WrapperGraphTopologyIsComplete)
        {
            const auto wrapper = GraphBuilder::buildWrapperGraph("user_graph");
            EXPECT_EQ(wrapper.id(), GraphBuilder::kWrapperGraphId);
            EXPECT_EQ(wrapper.nodes_size(), 8);
            EXPECT_EQ(wrapper.connections_size(), 12);

            EXPECT_TRUE(hasNode(wrapper, GraphBuilder::kMainAudioInput, ProtoGraph::Node::InputAudio));
            EXPECT_TRUE(hasNode(wrapper, GraphBuilder::kMainAudioOutput, ProtoGraph::Node::OutputAudio));
            EXPECT_TRUE(hasNode(wrapper, GraphBuilder::kMainMidiInput, ProtoGraph::Node::InputMidi));
            EXPECT_TRUE(hasNode(wrapper, GraphBuilder::kMainMidiOutput, ProtoGraph::Node::OutputMidi));
            EXPECT_TRUE(hasNode(wrapper, GraphBuilder::kMicCheck, ProtoGraph::Node::MicCheck));
            EXPECT_TRUE(hasNode(wrapper, GraphBuilder::kMasterGain, ProtoGraph::Node::MasterGain));
            EXPECT_TRUE(hasNode(wrapper, GraphBuilder::kSpectrumAnalyser, ProtoGraph::Node::Analyser));
            EXPECT_TRUE(hasNode(wrapper, "user_graph", ProtoGraph::Node::Graph));

            EXPECT_TRUE(hasConnection(wrapper, GraphBuilder::kMainAudioInput, 0, GraphBuilder::kMicCheck, 0));
            EXPECT_TRUE(hasConnection(wrapper, GraphBuilder::kMainAudioInput, 1, GraphBuilder::kMicCheck, 1));
            EXPECT_TRUE(hasConnection(wrapper, GraphBuilder::kMicCheck, 0, "user_graph", 0));
            EXPECT_TRUE(hasConnection(wrapper, GraphBuilder::kMicCheck, 1, "user_graph", 1));
            EXPECT_TRUE(hasConnection(wrapper, GraphBuilder::kMainMidiInput, 0, "user_graph", 0, true));
            EXPECT_TRUE(hasConnection(wrapper, "user_graph", 0, GraphBuilder::kMasterGain, 0));
            EXPECT_TRUE(hasConnection(wrapper, "user_graph", 1, GraphBuilder::kMasterGain, 1));
            EXPECT_TRUE(hasConnection(wrapper, GraphBuilder::kMasterGain, 0, GraphBuilder::kSpectrumAnalyser, 0));
            EXPECT_TRUE(hasConnection(wrapper, GraphBuilder::kMasterGain, 1, GraphBuilder::kSpectrumAnalyser, 1));
            EXPECT_TRUE(hasConnection(wrapper, GraphBuilder::kSpectrumAnalyser, 0, GraphBuilder::kMainAudioOutput, 0));
            EXPECT_TRUE(hasConnection(wrapper, GraphBuilder::kSpectrumAnalyser, 1, GraphBuilder::kMainAudioOutput, 1));
            EXPECT_TRUE(hasConnection(wrapper, "user_graph", 0, GraphBuilder::kMainMidiOutput, 0, true));
        }

        TEST(GraphBuilderTest, MapPortAndConnectionHandleAudioMidiAndMissingNodes)
        {
            juce::AudioProcessorGraph graph;
            auto inNode = graph.addNode(
                std::make_unique<juce::AudioProcessorGraph::AudioGraphIOProcessor>(
                    juce::AudioProcessorGraph::AudioGraphIOProcessor::audioInputNode),
                GraphBuilder::toNodeId("in"));
            auto outNode = graph.addNode(
                std::make_unique<juce::AudioProcessorGraph::AudioGraphIOProcessor>(
                    juce::AudioProcessorGraph::AudioGraphIOProcessor::audioOutputNode),
                GraphBuilder::toNodeId("out"));

            AudioProcessorGraphNodeMap nodeMap;
            nodeMap["in"] = inNode;
            nodeMap["out"] = outNode;

            ProtoGraph::Port audioPort;
            audioPort.set_nodeid("in");
            audioPort.set_channel(1);
            audioPort.set_ismidi(false);
            const auto mappedAudio = GraphBuilder::mapPortToNodeAndChannel(nodeMap, audioPort);
            ASSERT_TRUE(mappedAudio.has_value());
            EXPECT_EQ(mappedAudio->nodeID, inNode->nodeID);
            EXPECT_EQ(mappedAudio->channelIndex, 1);

            ProtoGraph::Port midiPort;
            midiPort.set_nodeid("in");
            midiPort.set_channel(0);
            midiPort.set_ismidi(true);
            const auto mappedMidi = GraphBuilder::mapPortToNodeAndChannel(nodeMap, midiPort);
            ASSERT_TRUE(mappedMidi.has_value());
            EXPECT_EQ(mappedMidi->channelIndex, juce::AudioProcessorGraph::midiChannelIndex);

            ProtoGraph::Port missingPort;
            missingPort.set_nodeid("does_not_exist");
            EXPECT_FALSE(GraphBuilder::mapPortToNodeAndChannel(nodeMap, missingPort).has_value());

            ProtoGraph::Connection con;
            *con.mutable_from() = audioPort;
            con.mutable_to()->set_nodeid("out");
            con.mutable_to()->set_channel(1);
            const auto mappedCon = GraphBuilder::mapConnection(nodeMap, con);
            ASSERT_TRUE(mappedCon.has_value());
            EXPECT_EQ(mappedCon->source.nodeID, inNode->nodeID);
            EXPECT_EQ(mappedCon->destination.nodeID, outNode->nodeID);

            ProtoGraph::Connection brokenCon;
            *brokenCon.mutable_from() = audioPort;
            *brokenCon.mutable_to() = missingPort;
            EXPECT_FALSE(GraphBuilder::mapConnection(nodeMap, brokenCon).has_value());
        }

        TEST(GraphBuilderTest, BuildGraphCreatesNestedGraphAndMasterChain)
        {
            ProtoGraph custom;
            custom.set_id("sub");
            auto *in = custom.add_nodes();
            in->set_id("in");
            in->set_type(ProtoGraph::Node::InputAudio);
            auto *out = custom.add_nodes();
            out->set_id("out");
            out->set_type(ProtoGraph::Node::OutputAudio);
            auto *c0 = custom.add_connections();
            c0->mutable_from()->set_nodeid("in");
            c0->mutable_from()->set_channel(0);
            c0->mutable_to()->set_nodeid("out");
            c0->mutable_to()->set_channel(0);

            AudioProcessorGraphMap map;
            map["sub"] = custom;

            const auto wrapper = GraphBuilder::buildWrapperGraph("sub");
            auto built = GraphBuilder::buildGraph(wrapper, map, nullptr);
            ASSERT_NE(built, nullptr);

            auto *gainNode = built->getNodeForId(GraphBuilder::toNodeId(GraphBuilder::kMasterGain));
            ASSERT_NE(gainNode, nullptr);
            EXPECT_NE(dynamic_cast<GainProcessor *>(gainNode->getProcessor()), nullptr);

            auto *analyserNode = built->getNodeForId(GraphBuilder::toNodeId(GraphBuilder::kSpectrumAnalyser));
            ASSERT_NE(analyserNode, nullptr);
            EXPECT_NE(dynamic_cast<SpectrumAnalyserProcessor *>(analyserNode->getProcessor()), nullptr);

            auto *subNode = built->getNodeForId(GraphBuilder::toNodeId("sub"));
            ASSERT_NE(subNode, nullptr);
            EXPECT_NE(dynamic_cast<juce::AudioProcessorGraph *>(subNode->getProcessor()), nullptr);
        }

        TEST(GraphBuilderTest, SnapshotPluginStatesSavesBase64State)
        {
            juce::AudioProcessorGraph live;
            auto node = live.addNode(std::make_unique<GainProcessor>(), GraphBuilder::toNodeId("g1"));
            ASSERT_NE(node, nullptr);

            ProtoGraph proto;
            proto.set_id("p");
            auto *pNode = proto.add_nodes();
            pNode->set_id("g1");
            pNode->set_type(ProtoGraph::Node::Plugin);

            GraphBuilder::snapshotPluginStates(live, &proto);
            EXPECT_FALSE(proto.nodes(0).instance().state().empty());
        }
    } // namespace
} // namespace ducks
