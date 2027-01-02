#include "audio/server/engine.h"

#include <string>

#include <gtest/gtest.h>

namespace ducks::native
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

        TEST(NativeEngineTest, WrapperGraphIncludesMicCheckGainAndAnalyser)
        {
            const auto wrapper = NativeEngine::GenerateWrapperGraph("custom");
            EXPECT_EQ(wrapper.id(), NativeEngine::kWrapperGraphId);
            EXPECT_TRUE(hasNode(wrapper, NativeEngine::kMainAudioInput, ProtoGraph::Node::InputAudio));
            EXPECT_TRUE(hasNode(wrapper, NativeEngine::kMainAudioOutput, ProtoGraph::Node::OutputAudio));
            EXPECT_TRUE(hasNode(wrapper, NativeEngine::kMasterGain, ProtoGraph::Node::MasterGain));
            EXPECT_TRUE(hasNode(wrapper, NativeEngine::kMicCheck, ProtoGraph::Node::MicCheck));
            EXPECT_TRUE(hasNode(wrapper, NativeEngine::kSpectrumAnalyser, ProtoGraph::Node::Analyser));
            EXPECT_TRUE(hasNode(wrapper, "custom", ProtoGraph::Node::Graph));
        }

        TEST(NativeEngineTest, CreateDeleteAndNullSafety)
        {
            NativeEngine engine;
            engine.setOpenMixerEndpoints(false);

            ProtoGraph empty;
            EXPECT_FALSE(engine.CreateGraph(empty));

            ProtoGraph g;
            g.set_id("g1");
            auto *n1 = g.add_nodes();
            n1->set_id("n1");
            n1->set_type(ProtoGraph::Node::InputAudio);
            ASSERT_TRUE(engine.CreateGraph(g));

            std::string err;
            ProtoGraph::Node missing;
            missing.set_id("missing");
            EXPECT_FALSE(engine.DeleteNode("g1", missing, &err));
            EXPECT_FALSE(err.empty());

            EXPECT_TRUE(engine.DeleteNode("g1", *n1, &err));
            EXPECT_EQ(engine.ListGraphs().at("g1").nodes_size(), 0);
            EXPECT_FALSE(engine.EnableGraph("no_such_graph", &err));
        }

        TEST(NativeEngineTest, EnableGraphWiresBuiltinsMicCheckAndNodeMeters)
        {
            NativeEngine engine;
            engine.setOpenMixerEndpoints(false);

            const auto plugins = engine.getPluginListCopy();
            ASSERT_GE(plugins.size(), 7u);

            ProtoGraph g;
            g.set_id("voice");
            auto *in = g.add_nodes();
            in->set_id("in");
            in->set_type(ProtoGraph::Node::InputAudio);

            auto *comp = g.add_nodes();
            comp->set_id("comp");
            comp->set_type(ProtoGraph::Node::Plugin);
            comp->mutable_instance()->set_name("Ducks Comp");

            auto *out = g.add_nodes();
            out->set_id("out");
            out->set_type(ProtoGraph::Node::OutputAudio);

            auto *c1 = g.add_connections();
            c1->mutable_from()->set_nodeid("in");
            c1->mutable_from()->set_channel(0);
            c1->mutable_to()->set_nodeid("comp");
            c1->mutable_to()->set_channel(0);

            auto *c2 = g.add_connections();
            c2->mutable_from()->set_nodeid("comp");
            c2->mutable_from()->set_channel(0);
            c2->mutable_to()->set_nodeid("out");
            c2->mutable_to()->set_channel(0);

            ASSERT_TRUE(engine.CreateGraph(g));
            std::string err;
            ASSERT_TRUE(engine.EnableGraph("voice", &err)) << err;

            EXPECT_NE(engine.getGraph("voice"), nullptr);
            EXPECT_NE(engine.getSlicer(), nullptr);
            EXPECT_TRUE(engine.setNodeParam(NativeEngine::kMasterGain, "Gain", 0.35f));
            EXPECT_TRUE(engine.setNodeParam("voice.comp", "Threshold", 0.5f));

            const auto meters = engine.GetNodeMeters("voice");
            ASSERT_EQ(meters.nodes_size(), 1);
            EXPECT_EQ(meters.nodes(0).nodeid(), "comp");
            EXPECT_EQ(meters.nodes(0).pluginname(), "Ducks Comp");

            const auto mcStart = engine.MicCheckControl(audio::proto::v1::audio::MIC_CHECK_RECORD);
            EXPECT_EQ(mcStart.phase(), "recording");
            const auto mcStop = engine.MicCheckControl(audio::proto::v1::audio::MIC_CHECK_STOP);
            EXPECT_EQ(mcStop.phase(), "idle");

            ProtoGraph current;
            ASSERT_TRUE(engine.GetCurrentGraph(&current));
            EXPECT_EQ(current.id(), "voice");

            engine.StopGraph();
            // Persistent shared slicer remains valid across Patchbay <-> Mixer transitions.
            EXPECT_NE(engine.getSlicer(), nullptr);
            ProtoGraph afterStop;
            EXPECT_FALSE(engine.GetCurrentGraph(&afterStop));
        }

        TEST(NativeEngineTest, MixerStateRoundTripWithoutHardware)
        {
            NativeEngine engine;
            engine.setOpenMixerEndpoints(false);

            audio::proto::v1::audio::MixerState state;
            state.set_enabled(true);
            auto *strip = state.add_strips();
            strip->set_id("s1");
            strip->set_name("Soundboard");
            strip->set_sourcekind(audio::proto::v1::audio::MIXER_SOURCE_SOUNDBOARD);
            strip->add_routes("b1");

            auto *bus = state.add_buses();
            bus->set_id("b1");
            bus->set_name("A1");

            std::string err;
            ASSERT_TRUE(engine.SetMixerState(state, &err)) << err;
            const auto fetched = engine.GetMixerState();
            EXPECT_TRUE(fetched.enabled());
            ASSERT_EQ(fetched.strips_size(), 1);
            EXPECT_EQ(fetched.strips(0).id(), "s1");

            // Spectrum slicer falls back to mixerSlicer when mixer is enabled.
            EXPECT_NE(engine.getSlicer(), nullptr);

            state.set_enabled(false);
            ASSERT_TRUE(engine.SetMixerState(state, &err)) << err;
        }

        TEST(NativeEngineTest, LiveConnectionEditsRebuildMixerGraphImmediately)
        {
            NativeEngine engine;
            engine.setOpenMixerEndpoints(false);

            ProtoGraph g;
            g.set_id("live-fx");
            auto *in = g.add_nodes();
            in->set_id("audio-input");
            in->set_type(ProtoGraph::Node::InputAudio);

            auto *eq = g.add_nodes();
            eq->set_id("eq");
            eq->set_type(ProtoGraph::Node::Plugin);
            eq->mutable_instance()->set_name("Ducks EQ");

            auto *out = g.add_nodes();
            out->set_id("audio-output");
            out->set_type(ProtoGraph::Node::OutputAudio);

            auto addConn = [&](const char *fromId, int fromCh, const char *toId, int toCh) {
                auto *c = g.add_connections();
                c->mutable_from()->set_nodeid(fromId);
                c->mutable_from()->set_channel(fromCh);
                c->mutable_to()->set_nodeid(toId);
                c->mutable_to()->set_channel(toCh);
                return *c;
            };
            addConn("audio-input", 0, "eq", 0);
            addConn("audio-input", 1, "eq", 1);
            const auto outL = addConn("eq", 0, "audio-output", 0);
            const auto outR = addConn("eq", 1, "audio-output", 1);

            ASSERT_TRUE(engine.CreateGraph(g));

            audio::proto::v1::audio::MixerState state;
            state.set_enabled(true);
            auto *strip = state.add_strips();
            strip->set_id("s1");
            strip->set_name("Mic 1");
            strip->set_sourcekind(audio::proto::v1::audio::MIXER_SOURCE_SOUNDBOARD);
            strip->set_graphid("live-fx");
            strip->add_routes("b1");

            auto *bus = state.add_buses();
            bus->set_id("b1");
            bus->set_name("A1");

            std::string err;
            ASSERT_TRUE(engine.SetMixerState(state, &err)) << err;

            // Parameter tweak is persisted into graphMap_ so subsequent cable edits keep it.
            engine.setNodeParam("live-fx.eq", "High Gain", 4.5f);

            // Disconnect L output immediately updates graphMap_ (3 connections remain).
            ASSERT_TRUE(engine.DeleteConnection("live-fx", outL, &err)) << err;
            EXPECT_EQ(engine.ListGraphs().at("live-fx").connections_size(), 3);

            // Disconnect R output immediately updates graphMap_ (2 connections remain).
            ASSERT_TRUE(engine.DeleteConnection("live-fx", outR, &err)) << err;
            EXPECT_EQ(engine.ListGraphs().at("live-fx").connections_size(), 2);

            // Reconnect R output three times (simulating duplicate UI events) — must deduplicate to 1 copy.
            ASSERT_TRUE(engine.AddConnection("live-fx", outR, &err)) << err;
            ASSERT_TRUE(engine.AddConnection("live-fx", outR, &err)) << err;
            ASSERT_TRUE(engine.AddConnection("live-fx", outR, &err)) << err;
            const auto updated = engine.ListGraphs().at("live-fx");
            EXPECT_EQ(updated.connections_size(), 3);

            // A single DeleteConnection removes R cleanly with no ghost duplicates left behind.
            ASSERT_TRUE(engine.DeleteConnection("live-fx", outR, &err)) << err;
            EXPECT_EQ(engine.ListGraphs().at("live-fx").connections_size(), 2);

            // Reconnect R once more for parameter preservation verification below.
            ASSERT_TRUE(engine.AddConnection("live-fx", outR, &err)) << err;

            // Verify parameter tweak survived connection edits.
            bool foundHighGain = false;
            for (const auto &n : updated.nodes())
            {
                if (n.id() == "eq")
                {
                    for (const auto &p : n.instance().parameters())
                    {
                        if (p.name() == "High Gain")
                        {
                            EXPECT_FLOAT_EQ(p.value(), 4.5f);
                            foundHighGain = true;
                        }
                    }
                }
            }
            EXPECT_TRUE(foundHighGain);

            state.set_enabled(false);
            ASSERT_TRUE(engine.SetMixerState(state, &err)) << err;
        }
    } // namespace
} // namespace ducks::native
