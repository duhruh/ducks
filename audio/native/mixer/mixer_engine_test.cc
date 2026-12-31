#include <atomic>
#include <cmath>
#include <cstdint>
#include <filesystem>
#include <fstream>
#include <memory>
#include <string>
#include <vector>

#include <gtest/gtest.h>

#include "audio/ducks/mixer/stereo_ring_buffer.h"
#include "audio/ducks/mixer/virtual_driver_bridge.h"
#include "audio/native/mixer/mixer_engine.h"
#include "audio/native/mixer/soundboard_player.h"
#include "audio/native/processor.h"

namespace ducks::native
{
    namespace
    {
        // Minimal JUCE-free gain graph processor for testing FX insertion, bypass, and live param sync.
        class TestGainGraphProcessor final : public AudioProcessor
        {
        public:
            explicit TestGainGraphProcessor(float initialNormalizedGain)
                : gainNorm_(initialNormalizedGain)
            {
            }

            [[nodiscard]] std::string getName() const override { return "TestGainGraph"; }
            void prepare(double, int) override {}

            void process(AudioBuffer &audio, MidiBuffer &) override
            {
                // Matches UtilityProcessor [-24, +24] dB mapping: 0.25 => -12 dB, 0.5 => 0 dB
                const float db = mapRange(gainNorm_.load(std::memory_order_relaxed), 0.0f, 1.0f, -24.0f, 24.0f);
                audio.applyGain(dbToGain(db));
            }

            bool setChildParameter(std::string_view nodeId,
                                   std::string_view paramName,
                                   float normalizedValue) override
            {
                if (nodeId == "gain-node" && paramName == "Gain")
                {
                    gainNorm_.store(normalizedValue, std::memory_order_relaxed);
                    return true;
                }
                return false;
            }

        private:
            std::atomic<float> gainNorm_{0.5f};
        };

        void writeLittleEndian16(std::ofstream &os, uint16_t v)
        {
            const char b[2] = {
                static_cast<char>(v & 0xFFu),
                static_cast<char>((v >> 8) & 0xFFu),
            };
            os.write(b, 2);
        }

        void writeLittleEndian32(std::ofstream &os, uint32_t v)
        {
            const char b[4] = {
                static_cast<char>(v & 0xFFu),
                static_cast<char>((v >> 8) & 0xFFu),
                static_cast<char>((v >> 16) & 0xFFu),
                static_cast<char>((v >> 24) & 0xFFu),
            };
            os.write(b, 4);
        }

        bool writeStereoPcm16Wav(const std::filesystem::path &path,
                                 uint32_t sampleRate,
                                 const std::vector<float> &left,
                                 const std::vector<float> &right)
        {
            const uint16_t channels = 2;
            const uint16_t bitsPerSample = 16;
            const uint32_t numFrames = static_cast<uint32_t>(std::min(left.size(), right.size()));
            const uint32_t dataBytes = numFrames * channels * (bitsPerSample / 8);

            std::ofstream os(path, std::ios::binary);
            if (!os.is_open())
            {
                return false;
            }

            os.write("RIFF", 4);
            writeLittleEndian32(os, 36 + dataBytes);
            os.write("WAVE", 4);

            os.write("fmt ", 4);
            writeLittleEndian32(os, 16);
            writeLittleEndian16(os, 1); // PCM
            writeLittleEndian16(os, channels);
            writeLittleEndian32(os, sampleRate);
            writeLittleEndian32(os, sampleRate * channels * (bitsPerSample / 8));
            writeLittleEndian16(os, channels * (bitsPerSample / 8));
            writeLittleEndian16(os, bitsPerSample);

            os.write("data", 4);
            writeLittleEndian32(os, dataBytes);

            for (uint32_t i = 0; i < numFrames; ++i)
            {
                const int16_t sl = static_cast<int16_t>(std::lround(std::clamp(left[i], -1.0f, 1.0f) * 32767.0f));
                const int16_t sr = static_cast<int16_t>(std::lround(std::clamp(right[i], -1.0f, 1.0f) * 32767.0f));
                writeLittleEndian16(os, static_cast<uint16_t>(sl));
                writeLittleEndian16(os, static_cast<uint16_t>(sr));
            }
            return os.good();
        }
    } // namespace

    TEST(StereoRingBufferTest, ExactPassthroughAndMonoDuplication)
    {
        ducks::StereoRingBuffer rb;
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
        ducks::StereoRingBuffer rb;
        std::vector<float> inL(441, 0.25f);
        std::vector<float> inR(441, -0.25f);

        const int pushed = rb.pushResampled(inL.data(), inR.data(), 441, 44100.0, 48000.0);
        EXPECT_NEAR(pushed, 480, 4);

        std::vector<float> outL(static_cast<std::size_t>(pushed), 0.0f);
        std::vector<float> outR(static_cast<std::size_t>(pushed), 0.0f);
        EXPECT_EQ(rb.pop(outL.data(), outR.data(), pushed), pushed);
        EXPECT_NEAR(outL[10], 0.25f, 1e-4f);
        EXPECT_NEAR(outR[10], -0.25f, 1e-4f);
    }

    TEST(StereoRingBufferTest, UnderrunFadesToZeroWithoutPop)
    {
        ducks::StereoRingBuffer rb;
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
        ducks::StereoRingBuffer rb;
        std::vector<float> big(ducks::StereoRingBuffer::kCapacity, 0.1f);
        const int pushed = rb.pushResampled(big.data(), big.data(), static_cast<int>(big.size()), 48000.0, 48000.0);
        EXPECT_LE(pushed, static_cast<int>(ducks::StereoRingBuffer::kMaxFill));
        EXPECT_LE(rb.availableToRead(), ducks::StereoRingBuffer::kMaxFill);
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

        ASSERT_TRUE(engine.pushTestInput("strip-1", ones.data(), ones.data(), N));
        ASSERT_TRUE(engine.pushTestInput("strip-2", twos.data(), twos.data(), N));

        engine.renderBlock(N);

        std::vector<float> outA1L(N), outA1R(N), outB1L(N), outB1R(N);
        EXPECT_EQ(engine.popTestBusOutput("A1", outA1L.data(), outA1R.data(), N), N);
        EXPECT_EQ(engine.popTestBusOutput("B1", outB1L.data(), outB1R.data(), N), N);

        const float expectedS1 = 0.4f * std::pow(10.0f, -6.0f / 20.0f);
        EXPECT_NEAR(outA1L[10], expectedS1 + 0.2f, 1e-3f);
        EXPECT_NEAR(outB1L[10], expectedS1, 1e-3f);

        const auto meters = engine.getMeters();
        ASSERT_EQ(meters.strips_size(), 2);
        ASSERT_EQ(meters.buses_size(), 2);
        EXPECT_GT(meters.strips(0).peakleftdb(), -20.0f);
        EXPECT_GT(meters.buses(0).peakleftdb(), -20.0f);

        // Solo exclusivity: solo strip 2 -> B1 ramps smoothly to silence
        s2->set_solo(true);
        ASSERT_TRUE(engine.applyState(state));
        for (int b = 0; b < 32; ++b)
        {
            ASSERT_TRUE(engine.pushTestInput("strip-1", ones.data(), ones.data(), N));
            ASSERT_TRUE(engine.pushTestInput("strip-2", twos.data(), twos.data(), N));
            engine.renderBlock(N);
            engine.popTestBusOutput("A1", outA1L.data(), outA1R.data(), N);
            engine.popTestBusOutput("B1", outB1L.data(), outB1R.data(), N);
        }
        EXPECT_NEAR(outA1L[N - 1], 0.2f, 1e-4f);
        EXPECT_NEAR(outB1L[N - 1], 0.0f, 1e-4f);

        // Mono sum on strip 1 (L=0.6, R=0.0 -> L=0.3, R=0.3 after gain ramp settles)
        s2->set_solo(false);
        s2->set_muted(true);
        s1->set_gaindb(0.0f);
        s1->set_mono(true);
        ASSERT_TRUE(engine.applyState(state));
        std::vector<float> lOnly(N, 0.6f);
        for (int b = 0; b < 32; ++b)
        {
            ASSERT_TRUE(engine.pushTestInput("strip-1", lOnly.data(), zeros.data(), N));
            engine.renderBlock(N);
            engine.popTestBusOutput("B1", outB1L.data(), outB1R.data(), N);
        }
        EXPECT_NEAR(outB1L[N - 1], 0.3f, 1e-4f);
        EXPECT_NEAR(outB1R[N - 1], 0.3f, 1e-4f);
    }

    TEST(MixerEngineTest, RunsAttachedFxGraphBypassAndLiveParamSync)
    {
        MixerEngine engine;
        engine.setOpenEndpoints(false);
        engine.setGraphFactory([](std::string_view graphId, double, int) -> std::unique_ptr<AudioProcessor> {
            if (graphId == "quiet-fx")
            {
                // 0.25 => -12 dB (~0.2512x)
                return std::make_unique<TestGainGraphProcessor>(0.25f);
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

        // Live parameter sync to 0.375 => -6 dB (~0.5012x)
        engine.syncGraphNodeParam("quiet-fx", "gain-node", "Gain", 0.375f);
        ASSERT_TRUE(engine.pushTestInput("mic", in.data(), in.data(), N));
        engine.renderBlock(N);
        engine.popTestBusOutput("A1", outL.data(), outR.data(), N);
        EXPECT_NEAR(outL[N - 1], 0.8f * std::pow(10.0f, -6.0f / 20.0f), 0.02f);

        // Bypass FX -> dry 0.8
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

        EXPECT_FALSE(engine.soundboardPlayer().hasActiveClips());
        engine.playSoundboardTestBuffer("loop2", clipL.data(), clipR.data(), N, 1.0f);
        engine.stopSoundboardClips("loop2");
        engine.renderBlock(N);
        engine.popTestBusOutput("A1", outA1L.data(), outA1R.data(), N);
        EXPECT_FLOAT_EQ(outA1L[10], 0.0f);
        EXPECT_FLOAT_EQ(outA1R[10], 0.0f);

        // Two-block clip reports live active clip id + mid-clip progress via getMeters(),
        // then clears once the clip finishes.
        std::vector<float> longClipL(static_cast<std::size_t>(N * 2), 0.3f);
        std::vector<float> longClipR(static_cast<std::size_t>(N * 2), 0.3f);
        engine.playSoundboardTestBuffer("long-clip", longClipL.data(), longClipR.data(), N * 2, 1.0f);

        engine.renderBlock(N);
        engine.popTestBusOutput("A1", outA1L.data(), outA1R.data(), N);
        const auto midMeters = engine.getMeters();
        ASSERT_EQ(midMeters.activeclips_size(), 1);
        EXPECT_EQ(midMeters.activeclips(0).clipid(), "long-clip");
        EXPECT_NEAR(midMeters.activeclips(0).progress(), 0.5f, 1e-3f);

        engine.renderBlock(N);
        engine.popTestBusOutput("A1", outA1L.data(), outA1R.data(), N);
        const auto doneMeters = engine.getMeters();
        EXPECT_EQ(doneMeters.activeclips_size(), 0);
    }

    TEST(SoundboardPlayerTest, DecodesRealGeneratedWavFileAndResamples)
    {
        const auto tmpDir = std::filesystem::temp_directory_path();
        const auto wavPath = tmpDir / "ducks_native_soundboard_test.wav";

        // 441 frames at 44100 Hz -> 480 frames at 48000 Hz.
        std::vector<float> srcL(441, 0.5f);
        std::vector<float> srcR(441, -0.25f);
        ASSERT_TRUE(writeStereoPcm16Wav(wavPath, 44100, srcL, srcR));

        SoundboardPlayer player;
        std::string err;
        ASSERT_TRUE(player.playClip("wav-clip", wavPath.string(), 0.8f, 48000.0, &err)) << err;
        EXPECT_TRUE(player.hasActiveClips());

        std::vector<float> outL(480, 0.0f);
        std::vector<float> outR(480, 0.0f);
        player.renderBlock(outL.data(), outR.data(), 480);

        EXPECT_NEAR(outL[20], 0.4f, 1e-3f);
        EXPECT_NEAR(outR[20], -0.2f, 1e-3f);
        EXPECT_FALSE(player.hasActiveClips());

        // Missing file returns false with an error message.
        std::string missingErr;
        EXPECT_FALSE(player.playClip("missing", (tmpDir / "does_not_exist_12345.wav").string(), 1.0f, 48000.0, &missingErr));
        EXPECT_FALSE(missingErr.empty());

        std::error_code ec;
        std::filesystem::remove(wavPath, ec);
    }

    TEST(MixerEngineTest, SoundboardFileUrlNormalizationRendersThroughStrip)
    {
        const auto tmpDir = std::filesystem::temp_directory_path();
        const auto wavPath = tmpDir / "ducks soundboard url test.wav";

        constexpr int N = MixerEngine::kMixerBlockSize;
        std::vector<float> srcL(static_cast<std::size_t>(N), 0.5f);
        std::vector<float> srcR(static_cast<std::size_t>(N), -0.25f);
        ASSERT_TRUE(writeStereoPcm16Wav(wavPath, 48000, srcL, srcR));

        // Build a file:/// URL with %20 percent-encoding for spaces.
        const std::string genericPath = wavPath.generic_string();
        std::string encodedPath;
        encodedPath.reserve(genericPath.size() + 16);
        for (const char ch : genericPath)
        {
            if (ch == ' ')
            {
                encodedPath += "%20";
            }
            else
            {
                encodedPath.push_back(ch);
            }
        }
        const std::string fileUrl =
            (!encodedPath.empty() && encodedPath[0] == '/')
                ? ("file://" + encodedPath)
                : ("file:///" + encodedPath);

        MixerEngine engine;
        engine.setOpenEndpoints(false);

        audio::proto::v1::audio::MixerState state;
        state.set_enabled(true);
        state.add_buses()->set_id("A1");

        auto *sb = state.add_strips();
        sb->set_id("soundboard");
        sb->set_name("Soundboard");
        sb->set_sourcekind(audio::proto::v1::audio::MIXER_SOURCE_SOUNDBOARD);
        sb->add_routes("A1");

        ASSERT_TRUE(engine.applyState(state));

        std::string err;
        ASSERT_TRUE(engine.playSoundboardClip("url-clip", fileUrl, 0.8f, &err)) << err;
        EXPECT_TRUE(engine.soundboardPlayer().hasActiveClips());

        engine.renderBlock(N);

        std::vector<float> outL(static_cast<std::size_t>(N), 0.0f);
        std::vector<float> outR(static_cast<std::size_t>(N), 0.0f);
        EXPECT_EQ(engine.popTestBusOutput("A1", outL.data(), outR.data(), N), N);

        EXPECT_NEAR(outL[16], 0.4f, 1e-3f);
        EXPECT_NEAR(outR[16], -0.2f, 1e-3f);
        EXPECT_FALSE(engine.soundboardPlayer().hasActiveClips());

        std::error_code ec;
        std::filesystem::remove(wavPath, ec);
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

        // Default auto bus priority prefers B1 (Mic Out) over A1.
        ASSERT_TRUE(engine.pushTestInput("s1", a1In.data(), a1In.data(), N));
        ASSERT_TRUE(engine.pushTestInput("s2", b1In.data(), b1In.data(), N));
        engine.renderBlock(N);
        ASSERT_EQ(capturedL.size(), static_cast<std::size_t>(N));
        EXPECT_NEAR(capturedL[10], 0.15f, 1e-5f);

        // Explicit bus:A1 tap selects A1.
        engine.setSpectrumTapSource("bus:A1");
        ASSERT_TRUE(engine.pushTestInput("s1", a1In.data(), a1In.data(), N));
        ASSERT_TRUE(engine.pushTestInput("s2", b1In.data(), b1In.data(), N));
        engine.renderBlock(N);
        EXPECT_NEAR(capturedL[10], 0.35f, 1e-5f);

        // Explicit strip:s1 tap captures s1 directly even if not routed to B1.
        engine.setSpectrumTapSource("strip:s1");
        ASSERT_TRUE(engine.pushTestInput("s1", a1In.data(), a1In.data(), N));
        ASSERT_TRUE(engine.pushTestInput("s2", b1In.data(), b1In.data(), N));
        engine.renderBlock(N);
        EXPECT_NEAR(capturedL[10], 0.35f, 1e-5f);

        // Reset to auto and remove B1 -> falls back cleanly to A1.
        engine.setSpectrumTapSource("");
        state.clear_buses();
        state.add_buses()->set_id("A1");
        ASSERT_TRUE(engine.applyState(state));
        ASSERT_TRUE(engine.pushTestInput("s1", a1In.data(), a1In.data(), N));
        engine.renderBlock(N);
        ASSERT_EQ(capturedL.size(), static_cast<std::size_t>(N));
        EXPECT_NEAR(capturedL[10], 0.35f, 1e-5f);
    }

    TEST(VirtualDriverBridgeTest, RoundTripStereoAndDetection)
    {
        ducks::VirtualDriverBridge bridge;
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

        EXPECT_EQ(bridge.writeStereo(inL.data(), nullptr, 16), 16);
        EXPECT_EQ(bridge.readStereo(outL.data(), outR.data(), 16), 16);
        EXPECT_FLOAT_EQ(outL[5], inL[5]);
        EXPECT_FLOAT_EQ(outR[5], inL[5]);

        bridge.close();
        EXPECT_FALSE(bridge.isOpen());

        const auto detection = ducks::VirtualDriverBridge::detectVirtualDevices({
            "Realtek Audio",
            "Ducks Microphone (Virtual)",
            "ducks microphone (virtual)",
            "VB-Audio Virtual Cable",
            "VoiceMeeter Input",
        });
        EXPECT_TRUE(detection.driverInstalled);
        EXPECT_EQ(detection.sharedMemoryPrefix, ducks::kSharedMemoryPrefix);
        ASSERT_EQ(detection.detectedVirtualDevices.size(), 3u);
    }

    TEST(SharedAsioDuplexEndpointTest, FanOutInputsAndSumOutputsInSingleDuplexCallback)
    {
        SharedAsioDuplexEndpoint ep;
        auto inRing1 = std::make_shared<ducks::StereoRingBuffer>();
        auto inRing2 = std::make_shared<ducks::StereoRingBuffer>();
        auto outRingA = std::make_shared<ducks::StereoRingBuffer>();
        auto outRingB = std::make_shared<ducks::StereoRingBuffer>();

        ep.setAttachments({inRing1, inRing2}, {outRingA, outRingB});

        constexpr int N = 64;
        std::vector<float> hwInL(N, 0.4f);
        std::vector<float> hwInR(N, -0.25f);
        const float *inPtrs[2] = {hwInL.data(), hwInR.data()};

        std::vector<float> busAL(N, 0.3f);
        std::vector<float> busAR(N, 0.1f);
        std::vector<float> busBL(N, 0.2f);
        std::vector<float> busBR(N, -0.05f);
        outRingA->pushResampled(busAL.data(), busAR.data(), N, 48000.0, 48000.0);
        outRingB->pushResampled(busBL.data(), busBR.data(), N, 48000.0, 48000.0);

        std::vector<float> hwOutL(N, 0.0f);
        std::vector<float> hwOutR(N, 0.0f);
        float *outPtrs[2] = {hwOutL.data(), hwOutR.data()};

        ep.processBlock(inPtrs, 2, outPtrs, 2, N);

        // Both attached input strips received the full hardware ASIO input signal.
        std::vector<float> cap1L(N), cap1R(N), cap2L(N), cap2R(N);
        EXPECT_EQ(inRing1->pop(cap1L.data(), cap1R.data(), N), N);
        EXPECT_EQ(inRing2->pop(cap2L.data(), cap2R.data(), N), N);
        for (int i = 0; i < N; ++i)
        {
            EXPECT_NEAR(cap1L[static_cast<std::size_t>(i)], 0.4f, 1e-5f);
            EXPECT_NEAR(cap1R[static_cast<std::size_t>(i)], -0.25f, 1e-5f);
            EXPECT_NEAR(cap2L[static_cast<std::size_t>(i)], 0.4f, 1e-5f);
            EXPECT_NEAR(cap2R[static_cast<std::size_t>(i)], -0.25f, 1e-5f);

            // Output channels contain the summed output from both attached Mixer buses.
            EXPECT_NEAR(hwOutL[static_cast<std::size_t>(i)], 0.5f, 1e-5f);
            EXPECT_NEAR(hwOutR[static_cast<std::size_t>(i)], 0.05f, 1e-5f);
        }

        // Clearing attachments outputs silence cleanly.
        ep.setAttachments({}, {});
        ep.processBlock(inPtrs, 2, outPtrs, 2, N);
        for (int i = 0; i < N; ++i)
        {
            EXPECT_FLOAT_EQ(hwOutL[static_cast<std::size_t>(i)], 0.0f);
            EXPECT_FLOAT_EQ(hwOutR[static_cast<std::size_t>(i)], 0.0f);
        }
    }

    TEST(MixerEngineTest, SharedAsioInputAndOutputRoutingWithInlineGraph)
    {
        MixerEngine engine;
        engine.setOpenEndpoints(false);
        engine.setGraphFactory([](std::string_view, double, int) {
            return std::make_unique<TestGainGraphProcessor>(0.25f); // -12 dB (~0.2512x)
        });

        audio::proto::v1::audio::MixerState state;
        state.set_enabled(true);

        auto *busA1 = state.add_buses();
        busA1->set_id("A1");
        busA1->set_name("Monitor");
        busA1->set_devicetype("ASIO");
        busA1->set_devicename("Yamaha Steinberg USB ASIO");
        busA1->set_gaindb(0.0f);

        auto *micStrip = state.add_strips();
        micStrip->set_id("mic1");
        micStrip->set_name("Mic");
        micStrip->set_sourcekind(audio::proto::v1::audio::MIXER_SOURCE_DEVICE);
        micStrip->set_devicetype("ASIO");
        micStrip->set_devicename("Yamaha Steinberg USB ASIO");
        micStrip->set_graphid("voice-fx");
        micStrip->set_gaindb(0.0f);
        micStrip->add_routes("A1");

        std::string err;
        ASSERT_TRUE(engine.applyState(state, &err)) << err;
        EXPECT_TRUE(engine.isEnabled());
        EXPECT_EQ(engine.sharedAsioEndpointCount(), 0u); // openEndpoints=false in headless test

        constexpr int N = MixerEngine::kMixerBlockSize;
        std::vector<float> inL(N, 0.8f);
        std::vector<float> inR(N, -0.4f);
        ASSERT_TRUE(engine.pushTestInput("mic1", inL.data(), inR.data(), N));
        engine.renderBlock(N);

        std::vector<float> outL(N, 0.0f);
        std::vector<float> outR(N, 0.0f);
        EXPECT_EQ(engine.popTestBusOutput("A1", outL.data(), outR.data(), N), N);
        const float expectedGain = dbToGain(-12.0f);
        EXPECT_NEAR(outL[16], 0.8f * expectedGain, 1e-4f);
        EXPECT_NEAR(outR[16], -0.4f * expectedGain, 1e-4f);
    }

    TEST(MixerEngineTest, GainFaderChangesRampSmoothlyWithoutStepJumps)
    {
        MixerEngine engine;
        engine.setOpenEndpoints(false);

        audio::proto::v1::audio::MixerState state;
        state.set_enabled(true);
        state.add_buses()->set_id("A1");

        auto *strip = state.add_strips();
        strip->set_id("mic1");
        strip->set_gaindb(0.0f);
        strip->add_routes("A1");

        ASSERT_TRUE(engine.applyState(state));

        constexpr int N = MixerEngine::kMixerBlockSize;
        std::vector<float> dcIn(N, 0.8f);
        std::vector<float> outL(N, 0.0f);
        std::vector<float> outR(N, 0.0f);

        // Prime at 0 dB (unity gain).
        ASSERT_TRUE(engine.pushTestInput("mic1", dcIn.data(), dcIn.data(), N));
        engine.renderBlock(N);
        ASSERT_EQ(engine.popTestBusOutput("A1", outL.data(), outR.data(), N), N);
        EXPECT_NEAR(outL[N - 1], 0.8f, 1e-4f);

        // Drop fader abruptly to -20 dB (0.1x) -> fast path should smoothly ramp per-sample.
        state.mutable_strips(0)->set_gaindb(-20.0f);
        ASSERT_TRUE(engine.applyState(state));

        ASSERT_TRUE(engine.pushTestInput("mic1", dcIn.data(), dcIn.data(), N));
        engine.renderBlock(N);
        ASSERT_EQ(engine.popTestBusOutput("A1", outL.data(), outR.data(), N), N);

        // First sample should stay very close to 0.8 (no harsh step jump),
        // and samples should decrease monotonically toward ~0.08.
        EXPECT_GT(outL[0], 0.78f);
        EXPECT_LT(outL[N - 1], 0.65f);
        for (int i = 1; i < N; ++i)
        {
            const float diff = outL[static_cast<std::size_t>(i - 1)] - outL[static_cast<std::size_t>(i)];
            EXPECT_GE(diff, 0.0f);
            EXPECT_LT(diff, 0.01f); // Tiny per-sample delta => zero zipper noise
        }
    }

    TEST(SharedAsioDuplexEndpointTest, SynchronousMasterClockCallbackDrivesLockstepRoundTrip)
    {
        SharedAsioDuplexEndpoint ep;
        auto inRing = std::make_shared<ducks::StereoRingBuffer>();
        auto outRing = std::make_shared<ducks::StereoRingBuffer>();

        ep.setAttachments({inRing}, {outRing});
        ep.setRenderClockCallback([&](int numFrames, double sr) {
            std::vector<float> l(static_cast<std::size_t>(numFrames), 0.0f);
            std::vector<float> r(static_cast<std::size_t>(numFrames), 0.0f);
            EXPECT_EQ(inRing->pop(l.data(), r.data(), numFrames), numFrames);
            for (int i = 0; i < numFrames; ++i)
            {
                l[static_cast<std::size_t>(i)] *= 0.5f;
                r[static_cast<std::size_t>(i)] *= 0.5f;
            }
            outRing->pushResampled(l.data(), r.data(), numFrames, sr, sr);
        });

        constexpr int N = 128;
        std::vector<float> hwInL(N, 0.6f);
        std::vector<float> hwInR(N, -0.4f);
        const float *inPtrs[2] = {hwInL.data(), hwInR.data()};
        std::vector<float> hwOutL(N, 0.0f);
        std::vector<float> hwOutR(N, 0.0f);
        float *outPtrs[2] = {hwOutL.data(), hwOutR.data()};

        ep.processBlock(inPtrs, 2, outPtrs, 2, N);
        for (int i = 0; i < N; ++i)
        {
            EXPECT_NEAR(hwOutL[static_cast<std::size_t>(i)], 0.3f, 1e-5f);
            EXPECT_NEAR(hwOutR[static_cast<std::size_t>(i)], -0.2f, 1e-5f);
        }
    }
} // namespace ducks::native
