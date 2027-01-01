#include <cmath>
#include <memory>
#include <vector>

#include <gtest/gtest.h>
#include <juce_audio_processors/juce_audio_processors.h>

#include "audio/ducks/builtin/utility_processor.h"
#include "audio/ducks/mixer/app_audio_router.h"
#include "audio/ducks/mixer/mixer_engine.h"
#include "audio/ducks/mixer/stereo_ring_buffer.h"
#include "audio/ducks/mixer/virtual_driver_bridge.h"
#include "audio/ducks/mixer/wasapi_app_capture.h"

namespace ducks
{
    namespace
    {
        std::unique_ptr<juce::AudioProcessorGraph> makeGainGraph(float gainNormalized)
        {
            auto graph = std::make_unique<juce::AudioProcessorGraph>();
            graph->enableAllBuses();
            graph->setPlayConfigDetails(2, 2, MixerEngine::kMixerSampleRate, MixerEngine::kMixerBlockSize);
            auto inNode = graph->addNode(
                std::make_unique<juce::AudioProcessorGraph::AudioGraphIOProcessor>(
                    juce::AudioProcessorGraph::AudioGraphIOProcessor::audioInputNode));
            auto outNode = graph->addNode(
                std::make_unique<juce::AudioProcessorGraph::AudioGraphIOProcessor>(
                    juce::AudioProcessorGraph::AudioGraphIOProcessor::audioOutputNode));
            auto util = std::make_unique<ducks::builtin::UtilityProcessor>();
            for (auto *p : util->getParameters())
            {
                if (p != nullptr && p->getName(64) == "Gain")
                {
                    p->setValue(gainNormalized);
                }
            }
            auto fxNode = graph->addNode(std::move(util));

            using Conn = juce::AudioProcessorGraph::Connection;
            using Nac = juce::AudioProcessorGraph::NodeAndChannel;
            EXPECT_TRUE(graph->addConnection(Conn{Nac{inNode->nodeID, 0}, Nac{fxNode->nodeID, 0}}));
            EXPECT_TRUE(graph->addConnection(Conn{Nac{inNode->nodeID, 1}, Nac{fxNode->nodeID, 1}}));
            EXPECT_TRUE(graph->addConnection(Conn{Nac{fxNode->nodeID, 0}, Nac{outNode->nodeID, 0}}));
            EXPECT_TRUE(graph->addConnection(Conn{Nac{fxNode->nodeID, 1}, Nac{outNode->nodeID, 1}}));
            return graph;
        }
    } // namespace

    TEST(StereoRingBufferTest, ExactPassthroughAndMonoDuplication)
    {
        StereoRingBuffer rb;
        std::vector<float> in(128, 0.5f);
        std::vector<float> outL(128, 0.0f);
        std::vector<float> outR(128, 0.0f);

        EXPECT_EQ(rb.pushResampled(in.data(), nullptr, 128, 48000.0, 48000.0), 128);
        EXPECT_EQ(rb.pop(outL.data(), outR.data(), 128), 128);
        for (int i = 0; i < 128; ++i)
        {
            EXPECT_FLOAT_EQ(outL[static_cast<std::size_t>(i)], 0.5f);
            EXPECT_FLOAT_EQ(outR[static_cast<std::size_t>(i)], 0.5f);
        }
    }

    TEST(StereoRingBufferTest, Resamples44100To48000)
    {
        StereoRingBuffer rb;
        std::vector<float> inL(441, 0.25f);
        std::vector<float> inR(441, -0.25f);

        const int pushed = rb.pushResampled(inL.data(), inR.data(), 441, 44100.0, 48000.0);
        // Drift compensation may nudge slightly when empty (~0.15%)
        EXPECT_NEAR(pushed, 480, 4);

        std::vector<float> outL(static_cast<std::size_t>(pushed), 0.0f);
        std::vector<float> outR(static_cast<std::size_t>(pushed), 0.0f);
        EXPECT_EQ(rb.pop(outL.data(), outR.data(), pushed), pushed);
        EXPECT_NEAR(outL[10], 0.25f, 1e-4f);
        EXPECT_NEAR(outR[10], -0.25f, 1e-4f);
    }

    TEST(StereoRingBufferTest, UnderrunFadesToZeroWithoutPop)
    {
        StereoRingBuffer rb;
        std::vector<float> in(8, 1.0f);
        EXPECT_EQ(rb.pushResampled(in.data(), in.data(), 8, 48000.0, 48000.0), 8);

        std::vector<float> outL(64, -1.0f);
        std::vector<float> outR(64, -1.0f);
        EXPECT_EQ(rb.pop(outL.data(), outR.data(), 64), 8);
        EXPECT_LT(outL[8], 1.0f);
        EXPECT_GT(outL[8], 0.0f);
        EXPECT_FLOAT_EQ(outL[63], 0.0f);
        EXPECT_FLOAT_EQ(outR[63], 0.0f);
    }

    TEST(StereoRingBufferTest, OverflowClampsToMaxFill)
    {
        StereoRingBuffer rb;
        std::vector<float> big(StereoRingBuffer::kCapacity, 0.1f);
        const int pushed = rb.pushResampled(big.data(), big.data(), static_cast<int>(big.size()), 48000.0, 48000.0);
        EXPECT_LE(pushed, static_cast<int>(StereoRingBuffer::kMaxFill));
        EXPECT_LE(rb.availableToRead(), StereoRingBuffer::kMaxFill);
    }

    TEST(MixerEngineTest, SumsStripsWithGainMuteSoloMonoAndMeters)
    {
        MixerEngine engine;
        engine.setOpenEndpoints(false);

        audio::proto::v1::audio::MixerState state;
        state.set_enabled(true);

        auto *busA1 = state.add_buses();
        busA1->set_id("A1");
        busA1->set_name("Headphones");

        auto *busB1 = state.add_buses();
        busB1->set_id("B1");
        busB1->set_name("Mic Out");

        auto *s1 = state.add_strips();
        s1->set_id("strip-1");
        s1->set_name("Mic");
        s1->set_gaindb(-6.0f);
        s1->add_routes("A1");
        s1->add_routes("B1");

        auto *s2 = state.add_strips();
        s2->set_id("strip-2");
        s2->set_name("Music");
        s2->add_routes("A1");

        ASSERT_TRUE(engine.applyState(state));

        constexpr int N = MixerEngine::kMixerBlockSize;
        std::vector<float> ones(N, 0.4f);
        std::vector<float> twos(N, 0.2f);
        std::vector<float> zeros(N, 0.0f);

        // Strip 1: L=0.4, R=0.4 at -6 dB (~0.5012x => ~0.2005)
        // Strip 2: L=0.2, R=0.2 at 0 dB
        ASSERT_TRUE(engine.pushTestInput("strip-1", ones.data(), ones.data(), N));
        ASSERT_TRUE(engine.pushTestInput("strip-2", twos.data(), twos.data(), N));

        engine.renderBlock(N);

        std::vector<float> outA1L(N), outA1R(N), outB1L(N), outB1R(N);
        EXPECT_EQ(engine.popTestBusOutput("A1", outA1L.data(), outA1R.data(), N), N);
        EXPECT_EQ(engine.popTestBusOutput("B1", outB1L.data(), outB1R.data(), N), N);

        const float expectedS1 = 0.4f * std::pow(10.0f, -6.0f / 20.0f);
        EXPECT_NEAR(outA1L[10], expectedS1 + 0.2f, 1e-3f);
        EXPECT_NEAR(outB1L[10], expectedS1, 1e-3f);

        // Verify live peak meters reported
        const auto meters = engine.getMeters();
        ASSERT_EQ(meters.strips_size(), 2);
        ASSERT_EQ(meters.buses_size(), 2);
        EXPECT_GT(meters.strips(0).peakleftdb(), -20.0f);
        EXPECT_GT(meters.buses(0).peakleftdb(), -20.0f);

        // Test Solo exclusivity: solo strip 2 -> B1 should be silent
        s2->set_solo(true);
        ASSERT_TRUE(engine.applyState(state));
        ASSERT_TRUE(engine.pushTestInput("strip-1", ones.data(), ones.data(), N));
        ASSERT_TRUE(engine.pushTestInput("strip-2", twos.data(), twos.data(), N));
        engine.renderBlock(N);
        engine.popTestBusOutput("A1", outA1L.data(), outA1R.data(), N);
        engine.popTestBusOutput("B1", outB1L.data(), outB1R.data(), N);
        EXPECT_NEAR(outA1L[10], 0.2f, 1e-4f);
        EXPECT_NEAR(outB1L[10], 0.0f, 1e-4f);

        // Test Mono sum on strip 1 (L=0.6, R=0.0 -> L=0.3, R=0.3)
        s2->set_solo(false);
        s2->set_muted(true);
        s1->set_gaindb(0.0f);
        s1->set_mono(true);
        ASSERT_TRUE(engine.applyState(state));
        std::vector<float> lOnly(N, 0.6f);
        ASSERT_TRUE(engine.pushTestInput("strip-1", lOnly.data(), zeros.data(), N));
        engine.renderBlock(N);
        engine.popTestBusOutput("B1", outB1L.data(), outB1R.data(), N);
        EXPECT_NEAR(outB1L[10], 0.3f, 1e-4f);
        EXPECT_NEAR(outB1R[10], 0.3f, 1e-4f);
    }

    TEST(MixerEngineTest, RunsAttachedFxGraphAndSupportsBypass)
    {
        MixerEngine engine;
        engine.setOpenEndpoints(false);
        engine.setGraphFactory([](std::string_view graphId, double, int) -> std::unique_ptr<juce::AudioProcessorGraph> {
            if (graphId == "quiet-fx")
            {
                // Ducks Utility Gain range is [-24, +24] dB; 0.25 = -12 dB (~0.2512x)
                return makeGainGraph(0.25f);
            }
            return nullptr;
        });

        audio::proto::v1::audio::MixerState state;
        state.set_enabled(true);

        auto *bus = state.add_buses();
        bus->set_id("A1");
        auto *strip = state.add_strips();
        strip->set_id("mic");
        strip->set_graphid("quiet-fx");
        strip->set_fxbypass(false);
        strip->add_routes("A1");

        ASSERT_TRUE(engine.applyState(state));

        constexpr int N = MixerEngine::kMixerBlockSize;
        std::vector<float> in(N, 0.8f);
        std::vector<float> outL(N), outR(N);

        ASSERT_TRUE(engine.pushTestInput("mic", in.data(), in.data(), N));
        engine.renderBlock(N);
        engine.popTestBusOutput("A1", outL.data(), outR.data(), N);
        EXPECT_NEAR(outL[N - 1], 0.8f * std::pow(10.0f, -12.0f / 20.0f), 0.02f);

        // Now bypass FX -> dry 0.8
        strip->set_fxbypass(true);
        ASSERT_TRUE(engine.applyState(state));
        ASSERT_TRUE(engine.pushTestInput("mic", in.data(), in.data(), N));
        engine.renderBlock(N);
        engine.popTestBusOutput("A1", outL.data(), outR.data(), N);
        EXPECT_NEAR(outL[N - 1], 0.8f, 1e-4f);
    }

    TEST(MixerEngineTest, SoundboardRoutesToConfiguredBuses)
    {
        MixerEngine engine;
        engine.setOpenEndpoints(false);

        audio::proto::v1::audio::MixerState state;
        state.set_enabled(true);

        auto *busA1 = state.add_buses();
        busA1->set_id("A1");
        auto *busB1 = state.add_buses();
        busB1->set_id("B1");

        auto *sb = state.add_strips();
        sb->set_id("soundboard");
        sb->set_name("Soundboard");
        sb->set_sourcekind(audio::proto::v1::audio::MIXER_SOURCE_SOUNDBOARD);
        sb->add_routes("A1");
        sb->add_routes("B1");

        ASSERT_TRUE(engine.applyState(state));

        constexpr int N = MixerEngine::kMixerBlockSize;
        std::vector<float> clipL(N, 0.25f);
        std::vector<float> clipR(N, -0.5f);
        engine.playSoundboardTestBuffer("horn", clipL.data(), clipR.data(), N, 0.8f);

        engine.renderBlock(N);

        std::vector<float> outA1L(N), outA1R(N), outB1L(N), outB1R(N);
        EXPECT_EQ(engine.popTestBusOutput("A1", outA1L.data(), outA1R.data(), N), N);
        EXPECT_EQ(engine.popTestBusOutput("B1", outB1L.data(), outB1R.data(), N), N);
        EXPECT_NEAR(outA1L[10], 0.2f, 1e-5f);
        EXPECT_NEAR(outA1R[10], -0.4f, 1e-5f);
        EXPECT_NEAR(outB1L[10], 0.2f, 1e-5f);
        EXPECT_NEAR(outB1R[10], -0.4f, 1e-5f);

        const auto meters = engine.getMeters();
        ASSERT_EQ(meters.strips_size(), 1);
        EXPECT_TRUE(meters.strips(0).active());

        // Clip finished after one block -> subsequent block is silent.
        EXPECT_FALSE(engine.soundboardPlayer().hasActiveClips());
        engine.playSoundboardTestBuffer("loop2", clipL.data(), clipR.data(), N, 1.0f);
        engine.stopSoundboardClips("loop2");
        engine.renderBlock(N);
        engine.popTestBusOutput("A1", outA1L.data(), outA1R.data(), N);
        EXPECT_FLOAT_EQ(outA1L[10], 0.0f);
        EXPECT_FLOAT_EQ(outA1R[10], 0.0f);
    }

    TEST(MixerEngineTest, SpectrumCallbackTapsPreferredBus)
    {
        MixerEngine engine;
        engine.setOpenEndpoints(false);

        audio::proto::v1::audio::MixerState state;
        state.set_enabled(true);
        state.add_buses()->set_id("B1");
        state.add_buses()->set_id("A1");

        auto *s1 = state.add_strips();
        s1->set_id("s1");
        s1->add_routes("A1");

        auto *s2 = state.add_strips();
        s2->set_id("s2");
        s2->add_routes("B1");

        ASSERT_TRUE(engine.applyState(state));

        std::vector<float> capturedL;
        std::vector<float> capturedR;
        engine.setSpectrumCallback([&](const float *left, const float *right, int numFrames) {
            capturedL.assign(left, left + numFrames);
            capturedR.assign(right, right + numFrames);
        });

        constexpr int N = MixerEngine::kMixerBlockSize;
        std::vector<float> a1In(N, 0.35f);
        std::vector<float> b1In(N, 0.15f);
        ASSERT_TRUE(engine.pushTestInput("s1", a1In.data(), a1In.data(), N));
        ASSERT_TRUE(engine.pushTestInput("s2", b1In.data(), b1In.data(), N));
        engine.renderBlock(N);

        ASSERT_EQ(capturedL.size(), static_cast<std::size_t>(N));
        EXPECT_NEAR(capturedL[10], 0.35f, 1e-5f);
        EXPECT_NEAR(capturedR[10], 0.35f, 1e-5f);

        // Remove A1 -> callback should fall back to B1.
        state.clear_buses();
        state.add_buses()->set_id("B1");
        ASSERT_TRUE(engine.applyState(state));
        ASSERT_TRUE(engine.pushTestInput("s2", b1In.data(), b1In.data(), N));
        engine.renderBlock(N);
        ASSERT_EQ(capturedL.size(), static_cast<std::size_t>(N));
        EXPECT_NEAR(capturedL[10], 0.15f, 1e-5f);
    }

    TEST(VirtualDriverBridgeTest, RoundTripStereoAndDetection)
    {
        VirtualDriverBridge bridge;
        ASSERT_TRUE(bridge.openOrCreate("unit_test_ring"));
        EXPECT_TRUE(bridge.isOpen());

        constexpr int N = 128;
        std::vector<float> inL(N), inR(N), outL(N), outR(N);
        for (int i = 0; i < N; ++i)
        {
            inL[static_cast<std::size_t>(i)] = static_cast<float>(i) / 256.0f;
            inR[static_cast<std::size_t>(i)] = -static_cast<float>(i) / 256.0f;
        }

        EXPECT_EQ(bridge.writeStereo(inL.data(), inR.data(), N), N);
        EXPECT_EQ(bridge.readStereo(outL.data(), outR.data(), N), N);
        for (int i = 0; i < N; ++i)
        {
            EXPECT_FLOAT_EQ(outL[static_cast<std::size_t>(i)], inL[static_cast<std::size_t>(i)]);
            EXPECT_FLOAT_EQ(outR[static_cast<std::size_t>(i)], inR[static_cast<std::size_t>(i)]);
        }

        // Mono duplication when right == nullptr.
        EXPECT_EQ(bridge.writeStereo(inL.data(), nullptr, 16), 16);
        EXPECT_EQ(bridge.readStereo(outL.data(), outR.data(), 16), 16);
        EXPECT_FLOAT_EQ(outL[5], inL[5]);
        EXPECT_FLOAT_EQ(outR[5], inL[5]);

        bridge.close();
        EXPECT_FALSE(bridge.isOpen());

        const auto detection = VirtualDriverBridge::detectVirtualDevices({
            "Realtek Audio",
            "Ducks Microphone (Virtual)",
            "ducks microphone (virtual)",
            "VB-Audio Virtual Cable",
            "VoiceMeeter Input",
        });
        EXPECT_TRUE(detection.driverInstalled);
        EXPECT_EQ(detection.sharedMemoryPrefix, kSharedMemoryPrefix);
        ASSERT_EQ(detection.detectedVirtualDevices.size(), 3u);
    }

    TEST(VirtualDriverBridgeTest, CatalogMatchesAllFiveEndpoints)
    {
        const auto &eps = VirtualDriverBridge::endpoints();
        ASSERT_EQ(eps.size(), 5u);

        const auto *mic = VirtualDriverBridge::findEndpointByName("Ducks Microphone");
        ASSERT_NE(mic, nullptr);
        EXPECT_STREQ(mic->shmSuffix, "Mic");
        EXPECT_EQ(mic->direction, VirtualEndpointDirection::Capture);

        const auto *stream = VirtualDriverBridge::findEndpointByName("ducks stream");
        ASSERT_NE(stream, nullptr);
        EXPECT_STREQ(stream->shmSuffix, "Stream");
        EXPECT_EQ(stream->direction, VirtualEndpointDirection::Capture);

        const auto *game = VirtualDriverBridge::findEndpointByName("Ducks Game");
        ASSERT_NE(game, nullptr);
        EXPECT_STREQ(game->shmSuffix, "Game");
        EXPECT_EQ(game->direction, VirtualEndpointDirection::Render);

        const auto *chat = VirtualDriverBridge::findEndpointByName("Ducks Chat");
        ASSERT_NE(chat, nullptr);
        EXPECT_STREQ(chat->shmSuffix, "Chat");
        EXPECT_EQ(chat->direction, VirtualEndpointDirection::Render);

        const auto *media = VirtualDriverBridge::findEndpointByName("Ducks Media");
        ASSERT_NE(media, nullptr);
        EXPECT_STREQ(media->shmSuffix, "Media");
        EXPECT_EQ(media->direction, VirtualEndpointDirection::Render);

        const auto detection = VirtualDriverBridge::detectVirtualDevices({"Ducks Media"});
        EXPECT_TRUE(detection.driverInstalled);
    }

    TEST(MixerEngineTest, RoutesAudioThroughVirtualDriverBridgeEndToEnd)
    {
#ifdef _WIN32
        constexpr int N = MixerEngine::kMixerBlockSize;
        VirtualDriverBridge gameProducer;
        VirtualDriverBridge micConsumer;
        ASSERT_TRUE(gameProducer.openOrCreate("unit_test_game_in"));
        ASSERT_TRUE(micConsumer.openOrCreate("unit_test_mic_out"));
        ASSERT_TRUE(gameProducer.usingSharedMemory());
        ASSERT_TRUE(micConsumer.usingSharedMemory());

        MixerEngine engine;
        engine.setOpenEndpoints(false);
        engine.setAllowVirtualBridges(true);
        engine.setGraphFactory([](std::string_view graphId, double, int) -> std::unique_ptr<juce::AudioProcessorGraph> {
            if (graphId == "unity")
            {
                return makeGainGraph(0.5f); // 0.5 normalized = 0 dB unity
            }
            return nullptr;
        });

        audio::proto::v1::audio::MixerState state;
        state.set_enabled(true);

        auto *busB1 = state.add_buses();
        busB1->set_id("B1");
        busB1->set_name("Mic Out");
        busB1->set_devicetype(kVirtualDeviceType);
        busB1->set_devicename("unit_test_mic_out");

        auto *strip = state.add_strips();
        strip->set_id("game-strip");
        strip->set_name("Ducks Game");
        strip->set_sourcekind(audio::proto::v1::audio::MIXER_SOURCE_DEVICE);
        strip->set_devicetype(kVirtualDeviceType);
        strip->set_devicename("unit_test_game_in");
        strip->set_gaindb(-6.0f);
        strip->set_graphid("unity");
        strip->add_routes("B1");

        ASSERT_TRUE(engine.applyState(state));

        std::vector<float> inL(N, 0.5f);
        std::vector<float> inR(N, -0.5f);
        ASSERT_EQ(gameProducer.writeStereo(inL.data(), inR.data(), N), N);

        engine.renderBlock(N);

        std::vector<float> outL(N, 0.0f);
        std::vector<float> outR(N, 0.0f);
        ASSERT_EQ(micConsumer.readStereo(outL.data(), outR.data(), N), N);

        const float expected = 0.5f * std::pow(10.0f, -6.0f / 20.0f);
        EXPECT_NEAR(outL[16], expected, 0.01f);
        EXPECT_NEAR(outR[16], -expected, 0.01f);

        const auto meters = engine.getMeters();
        ASSERT_EQ(meters.strips_size(), 1);
        ASSERT_EQ(meters.buses_size(), 1);
        EXPECT_TRUE(meters.strips(0).active());
        EXPECT_TRUE(meters.buses(0).active());
#else
        GTEST_SKIP() << "Named shared memory virtual bridge test runs on Windows.";
#endif
    }

    TEST(AppAudioRouterTest, ValidatesInvalidInputsAndQueriesDefaultsSafely)
    {
        const auto badPidRoute = routeAppToDevice(0, "Speakers");
        EXPECT_FALSE(badPidRoute.applied);
        EXPECT_FALSE(badPidRoute.message.empty());

        const auto badDeviceDefault = setSystemDefaultAudioDevice(SystemDefaultRole::Playback, "");
        EXPECT_FALSE(badDeviceDefault.applied);
        EXPECT_FALSE(badDeviceDefault.message.empty());

        EXPECT_TRUE(getAppPersistedOutputDevice(0).empty());

        const auto defaults = getSystemDefaultAudioDevices();
#ifdef _WIN32
        EXPECT_TRUE(defaults.supported);
#else
        EXPECT_FALSE(defaults.supported);
#endif

        // Ensure enumerating apps across all active render endpoints does not crash.
        (void)listRunningAudioApps();
    }
} // namespace ducks
