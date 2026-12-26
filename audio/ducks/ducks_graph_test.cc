#include "ducks.h"

#include <string>

#include <gtest/gtest.h>

namespace ducks
{
    namespace
    {
        using ProtoGraph = audio::proto::v1::audio::AudioProcessorGraph;

        bool hasNode(const ProtoGraph &graph, const std::string &id, ProtoGraph::Node::Type type)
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
                           const std::string &fromId, int fromCh,
                           const std::string &toId, int toCh,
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

        TEST(DucksGraphTest, WrapperGraphIncludesAnalyserInSignalChain)
        {
            const auto wrapper = Ducks::GenerateWrapperGraph("custom");
            EXPECT_EQ(wrapper.id(), Ducks::kWrapperGraphId);

            EXPECT_TRUE(hasNode(wrapper, Ducks::kMainAudioInput, ProtoGraph::Node::InputAudio));
            EXPECT_TRUE(hasNode(wrapper, Ducks::kMainAudioOutput, ProtoGraph::Node::OutputAudio));
            EXPECT_TRUE(hasNode(wrapper, Ducks::kMainMidiInput, ProtoGraph::Node::InputMidi));
            EXPECT_TRUE(hasNode(wrapper, Ducks::kMainMidiOutput, ProtoGraph::Node::OutputMidi));
            EXPECT_TRUE(hasNode(wrapper, GraphBuilder::kMicCheck, ProtoGraph::Node::MicCheck));
            EXPECT_TRUE(hasNode(wrapper, Ducks::kMasterGain, ProtoGraph::Node::MasterGain));
            EXPECT_TRUE(hasNode(wrapper, Ducks::kSpectrumAnalyser, ProtoGraph::Node::Analyser));
            EXPECT_TRUE(hasNode(wrapper, "custom", ProtoGraph::Node::Graph));

            EXPECT_TRUE(hasConnection(wrapper, Ducks::kMainAudioInput, 0, GraphBuilder::kMicCheck, 0));
            EXPECT_TRUE(hasConnection(wrapper, Ducks::kMainAudioInput, 1, GraphBuilder::kMicCheck, 1));
            EXPECT_TRUE(hasConnection(wrapper, GraphBuilder::kMicCheck, 0, "custom", 0));
            EXPECT_TRUE(hasConnection(wrapper, GraphBuilder::kMicCheck, 1, "custom", 1));
            EXPECT_TRUE(hasConnection(wrapper, Ducks::kMainMidiInput, 0, "custom", 0, true));
            EXPECT_TRUE(hasConnection(wrapper, "custom", 0, Ducks::kMasterGain, 0));
            EXPECT_TRUE(hasConnection(wrapper, "custom", 1, Ducks::kMasterGain, 1));
            EXPECT_TRUE(hasConnection(wrapper, Ducks::kMasterGain, 0, Ducks::kSpectrumAnalyser, 0));
            EXPECT_TRUE(hasConnection(wrapper, Ducks::kMasterGain, 1, Ducks::kSpectrumAnalyser, 1));
            EXPECT_TRUE(hasConnection(wrapper, Ducks::kSpectrumAnalyser, 0, Ducks::kMainAudioOutput, 0));
            EXPECT_TRUE(hasConnection(wrapper, Ducks::kSpectrumAnalyser, 1, Ducks::kMainAudioOutput, 1));
            EXPECT_TRUE(hasConnection(wrapper, "custom", 0, Ducks::kMainMidiOutput, 0, true));
        }

        TEST(DucksGraphTest, StringToNodeIdIsDeterministicAndDistinct)
        {
            const auto a1 = Ducks::stringToNodeID("node_a");
            const auto a2 = Ducks::stringToNodeID("node_a");
            const auto b = Ducks::stringToNodeID("node_b");
            EXPECT_EQ(a1, a2);
            EXPECT_NE(a1, b);
            EXPECT_EQ(Ducks::stringToNodeID(Ducks::kMasterGain), Ducks::stringToNodeID(Ducks::kMasterGain));
        }

        TEST(DucksGraphTest, CreateDeleteMissingItemsAreSafe)
        {
            Ducks d;

            ProtoGraph emptyIdGraph;
            EXPECT_FALSE(d.CreateGraph(emptyIdGraph));

            ProtoGraph graph;
            graph.set_id("g1");
            auto *n1 = graph.add_nodes();
            n1->set_id("n1");
            n1->set_type(ProtoGraph::Node::InputAudio);
            ASSERT_TRUE(d.CreateGraph(graph));

            std::string error;
            ProtoGraph::Node missingNode;
            missingNode.set_id("does_not_exist");
            EXPECT_FALSE(d.DeleteNode("g1", missingNode, &error));
            EXPECT_FALSE(error.empty());

            error.clear();
            EXPECT_FALSE(d.DeleteNode("missing_graph", missingNode, &error));

            ProtoGraph::Connection missingCon;
            missingCon.mutable_from()->set_nodeid("n1");
            missingCon.mutable_to()->set_nodeid("n2");
            error.clear();
            EXPECT_FALSE(d.DeleteConnection("g1", missingCon, &error));
            EXPECT_FALSE(error.empty());

            error.clear();
            EXPECT_TRUE(d.DeleteNode("g1", *n1, &error));
            const auto graphs = d.ListGraphs();
            ASSERT_EQ(graphs.count("g1"), 1u);
            EXPECT_EQ(graphs.at("g1").nodes_size(), 0);
        }

        TEST(DucksGraphTest, SetNodeParamAndEnableGraphNullSafety)
        {
            Ducks d;
            EXPECT_FALSE(d.setNodeParam("missing_node", "Gain", 0.5f));
            EXPECT_FALSE(d.setNodeParam("missing_graph.missing_node", "Gain", 0.5f));
            EXPECT_FALSE(d.setNodeParam("a.b.c", "Gain", 0.5f));
            EXPECT_EQ(d.getGraph("missing_graph"), nullptr);
            EXPECT_EQ(d.getNode("missing_graph.node"), nullptr);
            EXPECT_EQ(d.getSlicer(), nullptr);
            EXPECT_EQ(d.getPlugin("missing_plugin"), std::nullopt);

            std::string error;
            EXPECT_FALSE(d.EnableGraph("missing_graph", &error));
            EXPECT_FALSE(error.empty());

            ProtoGraph current;
            EXPECT_FALSE(d.GetCurrentGraph(&current));
        }

        TEST(DucksGraphTest, EnableGraphWiresMasterGainAndSpectrumAnalyser)
        {
            Ducks d;
            ProtoGraph g;
            g.set_id("test_graph");
            auto *in = g.add_nodes();
            in->set_id("in");
            in->set_type(ProtoGraph::Node::InputAudio);
            auto *out = g.add_nodes();
            out->set_id("out");
            out->set_type(ProtoGraph::Node::OutputAudio);
            auto *c0 = g.add_connections();
            c0->mutable_from()->set_nodeid("in");
            c0->mutable_from()->set_channel(0);
            c0->mutable_to()->set_nodeid("out");
            c0->mutable_to()->set_channel(0);
            auto *c1 = g.add_connections();
            c1->mutable_from()->set_nodeid("in");
            c1->mutable_from()->set_channel(1);
            c1->mutable_to()->set_nodeid("out");
            c1->mutable_to()->set_channel(1);

            ASSERT_TRUE(d.CreateGraph(g));
            std::string error;
            ASSERT_TRUE(d.EnableGraph("test_graph", &error)) << error;

            EXPECT_NE(d.getGraph("test_graph"), nullptr);
            EXPECT_NE(d.getSlicer(), nullptr);
            EXPECT_NE(d.getNode(Ducks::kMasterGain), nullptr);
            EXPECT_TRUE(d.setNodeParam(Ducks::kMasterGain, "Gain", 0.25f));
            EXPECT_FALSE(d.setNodeParam(Ducks::kMasterGain, "NoSuchParam", 0.25f));

            d.StopGraph();
            EXPECT_EQ(d.getSlicer(), nullptr);
        }
    } // namespace
} // namespace ducks
