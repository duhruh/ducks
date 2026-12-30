#include "audio/native/audio_graph.h"
#include "audio/native/graph_builder.h"

#include <algorithm>
#include <array>
#include <atomic>
#include <cmath>
#include <memory>
#include <string_view>
#include <thread>
#include <vector>

#include <gtest/gtest.h>

#include "audio/native/gain_processor.h"
#include "audio/native/mic_check.h"
#include "audio/native/spectrum_analyser_processor.h"

namespace ducks::native
{
    namespace
    {
        using ProtoGraph = audio::proto::v1::audio::AudioProcessorGraph;

        // Test helper processor applying a fixed constant multiplier.
        class ScaleProcessor final : public AudioProcessor
        {
        public:
            explicit ScaleProcessor(float scale) : scale_(scale) {}

            [[nodiscard]] std::string getName() const override { return "Scale"; }
            void prepare(double, int) override {}
            void process(AudioBuffer &audio, MidiBuffer &) override { audio.applyGain(scale_); }

        private:
            float scale_ = 1.0f;
        };

        // Test helper processor introducing a deterministic sample delay and reporting latency for PDC.
        class FixedDelayProcessor final : public AudioProcessor
        {
        public:
            explicit FixedDelayProcessor(int delaySamples) : delaySamples_(delaySamples)
            {
                setLatencySamples(delaySamples_);
            }

            [[nodiscard]] std::string getName() const override { return "FixedDelay"; }

            void prepare(double, int) override
            {
                for (auto &line : lines_)
                {
                    line.assign(static_cast<std::size_t>(std::max(1, delaySamples_)), 0.0f);
                }
                pos_ = 0;
                setLatencySamples(delaySamples_);
            }

            void process(AudioBuffer &audio, MidiBuffer &) override
            {
                if (delaySamples_ <= 0)
                {
                    return;
                }
                const int numCh = std::min(audio.getNumChannels(), 2);
                const int numSamples = audio.getNumSamples();
                const std::size_t len = lines_[0].size();
                for (int i = 0; i < numSamples; ++i)
                {
                    for (int ch = 0; ch < numCh; ++ch)
                    {
                        float *ptr = audio.getWritePointer(ch);
                        const float delayed = lines_[static_cast<std::size_t>(ch)][pos_];
                        lines_[static_cast<std::size_t>(ch)][pos_] = ptr[i];
                        ptr[i] = delayed;
                    }
                    pos_ = (pos_ + 1) % len;
                }
            }

        private:
            int delaySamples_ = 0;
            std::array<std::vector<float>, 2> lines_{};
            std::size_t pos_ = 0;
        };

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

        TEST(NativeAudioGraphTest, HashNodeIdMatchesStandardFnv1a)
        {
            EXPECT_EQ(GraphBuilder::hashNodeId(""), 0x811c9dc5u);
            EXPECT_EQ(GraphBuilder::hashNodeId("a"), 0xe40c292cu);
            EXPECT_EQ(GraphBuilder::hashNodeId("foobar"), 0xbf9cf968u);
            EXPECT_EQ(GraphBuilder::toNodeId("node_1"), GraphBuilder::toNodeId("node_1"));
            EXPECT_NE(GraphBuilder::toNodeId("node_1"), GraphBuilder::toNodeId("node_2"));
        }

        TEST(NativeAudioGraphTest, SplitNodePathHandlesEdgeCases)
        {
            EXPECT_TRUE(GraphBuilder::splitNodePath("").empty());
            EXPECT_TRUE(GraphBuilder::splitNodePath("...").empty());

            const auto pair = GraphBuilder::splitNodePath("graphA.nodeB");
            ASSERT_EQ(pair.size(), 2u);
            EXPECT_EQ(pair[0], "graphA");
            EXPECT_EQ(pair[1], "nodeB");

            const auto trimmed = GraphBuilder::splitNodePath(".graphA..nodeB.");
            ASSERT_EQ(trimmed.size(), 2u);
            EXPECT_EQ(trimmed[0], "graphA");
            EXPECT_EQ(trimmed[1], "nodeB");
        }

        TEST(NativeAudioGraphTest, RejectsSelfLoopAndCycles)
        {
            AudioGraph graph;
            auto *a = graph.addNode("a", std::make_unique<ScaleProcessor>(1.0f));
            auto *b = graph.addNode("b", std::make_unique<ScaleProcessor>(1.0f));
            auto *c = graph.addNode("c", std::make_unique<ScaleProcessor>(1.0f));
            ASSERT_NE(a, nullptr);
            ASSERT_NE(b, nullptr);
            ASSERT_NE(c, nullptr);

            // Self-loop rejected
            EXPECT_FALSE(graph.addConnection({a->nodeId, 0, false, a->nodeId, 0, false}));

            // a -> b -> c succeeds
            EXPECT_TRUE(graph.addConnection({a->nodeId, 0, false, b->nodeId, 0, false}));
            EXPECT_TRUE(graph.addConnection({b->nodeId, 0, false, c->nodeId, 0, false}));

            // Duplicate connection rejected
            EXPECT_FALSE(graph.addConnection({a->nodeId, 0, false, b->nodeId, 0, false}));

            // c -> a closes cycle -> rejected!
            EXPECT_FALSE(graph.addConnection({c->nodeId, 0, false, a->nodeId, 0, false}));
            // b -> a closes 2-cycle -> rejected!
            EXPECT_FALSE(graph.addConnection({b->nodeId, 0, false, a->nodeId, 0, false}));
        }

        TEST(NativeAudioGraphTest, FanInSummingAccumulatesParallelBranches)
        {
            AudioGraph graph;
            auto *in = graph.addNode("in", nullptr, AudioGraph::NodeKind::AudioInput);
            auto *out = graph.addNode("out", nullptr, AudioGraph::NodeKind::AudioOutput);
            auto *branchA = graph.addNode("branchA", std::make_unique<ScaleProcessor>(0.25f));
            auto *branchB = graph.addNode("branchB", std::make_unique<ScaleProcessor>(0.50f));

            ASSERT_TRUE(graph.addConnection({in->nodeId, 0, false, branchA->nodeId, 0, false}));
            ASSERT_TRUE(graph.addConnection({in->nodeId, 0, false, branchB->nodeId, 0, false}));
            ASSERT_TRUE(graph.addConnection({branchA->nodeId, 0, false, out->nodeId, 0, false}));
            ASSERT_TRUE(graph.addConnection({branchB->nodeId, 0, false, out->nodeId, 0, false}));

            graph.prepare(48000.0, 128);

            AudioBuffer buf(2, 64);
            for (int i = 0; i < 64; ++i)
            {
                buf.setSample(0, i, 2.0f);
                buf.setSample(1, i, 2.0f);
            }
            MidiBuffer midi;
            graph.process(buf, midi);

            for (int i = 0; i < 64; ++i)
            {
                EXPECT_FLOAT_EQ(buf.getSample(0, i), 1.5f); // 2*0.25 + 2*0.50
                EXPECT_FLOAT_EQ(buf.getSample(1, i), 0.0f); // channel 1 not connected
            }
        }

        TEST(NativeAudioGraphTest, NestedSubGraphExecutesAndRoutesParameters)
        {
            auto sub = std::make_unique<AudioGraph>();
            auto *subIn = sub->addNode("in", nullptr, AudioGraph::NodeKind::AudioInput);
            auto *subGain = sub->addNode("gain", std::make_unique<GainProcessor>());
            auto *subOut = sub->addNode("out", nullptr, AudioGraph::NodeKind::AudioOutput);
            ASSERT_TRUE(sub->addConnection({subIn->nodeId, 0, false, subGain->nodeId, 0, false}));
            ASSERT_TRUE(sub->addConnection({subIn->nodeId, 1, false, subGain->nodeId, 1, false}));
            ASSERT_TRUE(sub->addConnection({subGain->nodeId, 0, false, subOut->nodeId, 0, false}));
            ASSERT_TRUE(sub->addConnection({subGain->nodeId, 1, false, subOut->nodeId, 1, false}));

            AudioGraph outer;
            auto *oIn = outer.addNode("in", nullptr, AudioGraph::NodeKind::AudioInput);
            auto *oSub = outer.addNode("sub", std::move(sub));
            auto *oOut = outer.addNode("out", nullptr, AudioGraph::NodeKind::AudioOutput);
            ASSERT_TRUE(outer.addConnection({oIn->nodeId, 0, false, oSub->nodeId, 0, false}));
            ASSERT_TRUE(outer.addConnection({oIn->nodeId, 1, false, oSub->nodeId, 1, false}));
            ASSERT_TRUE(outer.addConnection({oSub->nodeId, 0, false, oOut->nodeId, 0, false}));
            ASSERT_TRUE(outer.addConnection({oSub->nodeId, 1, false, oOut->nodeId, 1, false}));

            // Route parameter down through nested graph before prepare
            ASSERT_TRUE(outer.setChildParameter("sub.gain", "Gain", 0.25f));
            outer.prepare(48000.0, 128);

            AudioBuffer buf(2, 64);
            for (int i = 0; i < 64; ++i)
            {
                buf.setSample(0, i, 1.0f);
                buf.setSample(1, i, -1.0f);
            }
            MidiBuffer midi;
            outer.process(buf, midi);

            EXPECT_NEAR(buf.getSample(0, 63), 0.25f, 1e-4f);
            EXPECT_NEAR(buf.getSample(1, 63), -0.25f, 1e-4f);
        }

        TEST(NativeAudioGraphTest, PdcCompensatesParallelBranchLatencyMismatch)
        {
            constexpr int kDelay = 16;

            AudioGraph graph;
            auto *in = graph.addNode("in", nullptr, AudioGraph::NodeKind::AudioInput);
            auto *delayed = graph.addNode("delayed", std::make_unique<FixedDelayProcessor>(kDelay));
            auto *dry = graph.addNode("dry", std::make_unique<ScaleProcessor>(1.0f));
            auto *out = graph.addNode("out", nullptr, AudioGraph::NodeKind::AudioOutput);

            ASSERT_TRUE(graph.addConnection({in->nodeId, 0, false, delayed->nodeId, 0, false}));
            ASSERT_TRUE(graph.addConnection({in->nodeId, 0, false, dry->nodeId, 0, false}));
            ASSERT_TRUE(graph.addConnection({delayed->nodeId, 0, false, out->nodeId, 0, false}));
            ASSERT_TRUE(graph.addConnection({dry->nodeId, 0, false, out->nodeId, 0, false}));

            graph.prepare(48000.0, 64);
            EXPECT_EQ(graph.getLatencySamples(), kDelay);

            // Feed a unit impulse at sample 0
            AudioBuffer buf(2, 64);
            buf.clear();
            buf.setSample(0, 0, 1.0f);
            MidiBuffer midi;
            graph.process(buf, midi);

            // Both delayed (16 samples) and PDC-compensated dry (16 samples) must arrive together at index 16!
            for (int i = 0; i < 64; ++i)
            {
                const float expected = (i == kDelay) ? 2.0f : 0.0f;
                EXPECT_FLOAT_EQ(buf.getSample(0, i), expected) << "at sample " << i;
            }
        }

        TEST(NativeAudioGraphTest, AtomicPlanSwapUnderConcurrentAudioProcessingIsSafe)
        {
            AudioGraph graph;
            auto *in = graph.addNode("in", nullptr, AudioGraph::NodeKind::AudioInput);
            auto *out = graph.addNode("out", nullptr, AudioGraph::NodeKind::AudioOutput);
            ASSERT_TRUE(graph.addConnection({in->nodeId, 0, false, out->nodeId, 0, false}));
            graph.prepare(48000.0, 128);

            std::atomic<bool> stop{false};
            std::thread audioThread([&]() {
                AudioBuffer buf(2, 128);
                MidiBuffer midi;
                while (!stop.load(std::memory_order_acquire))
                {
                    for (int i = 0; i < 128; ++i)
                    {
                        buf.setSample(0, i, 0.5f);
                        buf.setSample(1, i, 0.5f);
                    }
                    graph.process(buf, midi);
                }
            });

            // Repeatedly mutate topology on control thread while audio thread runs lock-free
            for (int iter = 0; iter < 100; ++iter)
            {
                const std::string name = "dyn_" + std::to_string(iter);
                auto *n = graph.addNode(name, std::make_unique<ScaleProcessor>(0.5f));
                ASSERT_NE(n, nullptr);
                EXPECT_TRUE(graph.addConnection({in->nodeId, 0, false, n->nodeId, 0, false}));
                EXPECT_TRUE(graph.addConnection({n->nodeId, 0, false, out->nodeId, 0, false}));
                std::this_thread::yield();
                EXPECT_TRUE(graph.removeNode(n->nodeId));
            }

            stop.store(true, std::memory_order_release);
            audioThread.join();
        }

        TEST(NativeGraphBuilderTest, WrapperGraphTopologyAndBuildAreComplete)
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

            ProtoGraph custom;
            custom.set_id("user_graph");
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
            auto *c1 = custom.add_connections();
            c1->mutable_from()->set_nodeid("in");
            c1->mutable_from()->set_channel(1);
            c1->mutable_to()->set_nodeid("out");
            c1->mutable_to()->set_channel(1);

            AudioProcessorGraphMap map;
            map["user_graph"] = custom;

            auto built = GraphBuilder::buildGraph(wrapper, map, nullptr);
            ASSERT_NE(built, nullptr);

            auto *micCheckNode = built->getNode(GraphBuilder::toNodeId(GraphBuilder::kMicCheck));
            ASSERT_NE(micCheckNode, nullptr);
            EXPECT_NE(dynamic_cast<MicCheckProcessor *>(micCheckNode->getProcessor()), nullptr);

            auto *gainNode = built->getNode(GraphBuilder::toNodeId(GraphBuilder::kMasterGain));
            ASSERT_NE(gainNode, nullptr);
            EXPECT_NE(dynamic_cast<GainProcessor *>(gainNode->getProcessor()), nullptr);

            auto *analyserNode = built->getNode(GraphBuilder::toNodeId(GraphBuilder::kSpectrumAnalyser));
            ASSERT_NE(analyserNode, nullptr);
            EXPECT_NE(dynamic_cast<SpectrumAnalyserProcessor *>(analyserNode->getProcessor()), nullptr);

            auto *subNode = built->getNode(GraphBuilder::toNodeId("user_graph"));
            ASSERT_NE(subNode, nullptr);
            EXPECT_NE(dynamic_cast<AudioGraph *>(subNode->getProcessor()), nullptr);

            // Process audio through entire wrapper graph (default MasterGain = 0.5)
            built->prepare(48000.0, 128);
            AudioBuffer buf(2, 64);
            for (int i = 0; i < 64; ++i)
            {
                buf.setSample(0, i, 0.8f);
                buf.setSample(1, i, -0.4f);
            }
            MidiBuffer midi;
            built->process(buf, midi);
            EXPECT_NEAR(buf.getSample(0, 63), 0.4f, 1e-4f);
            EXPECT_NEAR(buf.getSample(1, 63), -0.2f, 1e-4f);
        }

        TEST(NativeGraphBuilderTest, SnapshotPluginStatesSavesBase64State)
        {
            AudioGraph live;
            auto *node = live.addNode("g1", std::make_unique<GainProcessor>());
            ASSERT_NE(node, nullptr);
            ASSERT_TRUE(node->getProcessor()->setParameterByName("Gain", 0.75f));

            ProtoGraph proto;
            proto.set_id("p");
            auto *pNode = proto.add_nodes();
            pNode->set_id("g1");
            pNode->set_type(ProtoGraph::Node::Plugin);

            GraphBuilder::snapshotPluginStates(live, &proto);
            const std::string saved = proto.nodes(0).instance().state();
            EXPECT_FALSE(saved.empty());

            GainProcessor restored;
            ASSERT_TRUE(restored.setStateBase64(saved));
            EXPECT_FLOAT_EQ(restored.getGain(), 0.75f);
        }
    } // namespace
} // namespace ducks::native
