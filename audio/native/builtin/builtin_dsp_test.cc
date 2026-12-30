#include "audio/native/builtin/builtin_registry.h"

#include <algorithm>
#include <cmath>
#include <memory>
#include <random>
#include <string>

#include <gtest/gtest.h>

#include "audio/native/builtin/builtin_dsp_node.h"
#include "audio/native/builtin/denoise_processor.h"

namespace ducks::native::builtin
{
    namespace
    {
        constexpr double kTwoPi = 6.28318530717958647692;

        void setParamPlain(AudioProcessor &proc, const char *name, float plainValue)
        {
            auto *node = dynamic_cast<BuiltinDspNode *>(&proc);
            ASSERT_NE(node, nullptr);
            ASSERT_TRUE(node->setPlainParameterByName(name, plainValue))
                << "Parameter not found: " << name;
        }

        float rmsOfChannel(const AudioBuffer &buf, int ch, int startSample = 0)
        {
            const int n = buf.getNumSamples() - startSample;
            if (n <= 0)
            {
                return 0.0f;
            }
            double sum = 0.0;
            const float *data = buf.getReadPointer(ch);
            for (int i = startSample; i < buf.getNumSamples(); ++i)
            {
                sum += static_cast<double>(data[i]) * static_cast<double>(data[i]);
            }
            return static_cast<float>(std::sqrt(sum / static_cast<double>(n)));
        }

        float peakMagnitude(const AudioBuffer &buf, int ch)
        {
            const float *data = buf.getReadPointer(ch);
            float peak = 0.0f;
            for (int i = 0; i < buf.getNumSamples(); ++i)
            {
                peak = std::max(peak, std::abs(data[i]));
            }
            return peak;
        }

        void processInBlocks(AudioProcessor &proc, AudioBuffer &buf, int blockSize = 256)
        {
            MidiBuffer midi;
            AudioBuffer block(buf.getNumChannels(), blockSize);
            for (int offset = 0; offset < buf.getNumSamples(); offset += blockSize)
            {
                const int count = std::min(blockSize, buf.getNumSamples() - offset);
                block.setNumSamplesNoAlloc(count);
                for (int ch = 0; ch < buf.getNumChannels(); ++ch)
                {
                    block.copyFrom(ch, buf.getReadPointer(ch) + offset, count);
                }
                proc.process(block, midi);
                for (int ch = 0; ch < buf.getNumChannels(); ++ch)
                {
                    float *dst = buf.getWritePointer(ch) + offset;
                    const float *src = block.getReadPointer(ch);
                    for (int i = 0; i < count; ++i)
                    {
                        dst[i] = src[i];
                    }
                }
            }
        }

        TEST(NativeBuiltinRegistryTest, ListsCreatesAndRoundTripsStateForAllSevenNodes)
        {
            const auto list = listBuiltinDescriptions();
            ASSERT_EQ(list.size(), 7u);

            for (const auto &desc : list)
            {
                EXPECT_EQ(desc.pluginFormatName, "Ducks");
                EXPECT_EQ(desc.manufacturerName, "Ducks Audio");
                EXPECT_EQ(desc.numInputChannels, 2);
                EXPECT_EQ(desc.numOutputChannels, 2);

                const auto found = findBuiltinDescription(desc.name);
                ASSERT_TRUE(found.has_value());
                EXPECT_EQ(found->uniqueId, desc.uniqueId);

                auto instance = createBuiltinInstance(desc.name, 48000.0, 256);
                ASSERT_NE(instance, nullptr) << desc.name;
                const auto params = instance->getParameters();
                ASSERT_FALSE(params.empty());

                // Flip first parameter to a known normalized value and verify state round-trip
                const auto &p0 = params[0];
                const float target = p0.value > 0.5f ? 0.25f : 0.75f;
                ASSERT_TRUE(instance->setParameterByName(p0.name, target));
                const float expected = instance->getParameters()[0].value;

                const std::string state = instance->getStateBase64();
                ASSERT_FALSE(state.empty());

                auto restored = createBuiltinInstance(desc.name, 48000.0, 256);
                ASSERT_NE(restored, nullptr);
                ASSERT_TRUE(restored->setStateBase64(state));
                EXPECT_NEAR(restored->getParameters()[0].value, expected, 0.01f)
                    << "State round-trip mismatch on " << desc.name;
            }
        }

        TEST(NativeDenoiseProcessorTest, AiModeAttenuatesNoiseAndPreservesRightChannelStereo)
        {
            auto proc = createBuiltinInstance("Ducks Denoise", 48000.0, 256);
            ASSERT_NE(proc, nullptr);
            setParamPlain(*proc, "Strength", 100.0f);
            setParamPlain(*proc, "High-Pass", 20.0f);

            const int total = 28800;
            AudioBuffer noiseBuf(2, total);
            std::mt19937 rng(42);
            std::uniform_real_distribution<float> dist(-0.12f, 0.12f);
            for (int i = 0; i < total; ++i)
            {
                const float n = dist(rng);
                noiseBuf.setSample(0, i, n);
                noiseBuf.setSample(1, i, n);
            }
            const float inRms = rmsOfChannel(noiseBuf, 0, total / 2);
            processInBlocks(*proc, noiseBuf, 256);
            const float outRms = rmsOfChannel(noiseBuf, 0, total / 2);
            const float dbDrop = gainToDb(outRms / std::max(1e-6f, inRms));
            EXPECT_LT(dbDrop, -6.0f) << "Expected >6 dB noise attenuation, got " << dbDrop << " dB";

            // True stereo check at non-48kHz (44.1kHz resampling path)
            auto stereoProc = createBuiltinInstance("Ducks Denoise", 44100.0, 256);
            ASSERT_NE(stereoProc, nullptr);
            setParamPlain(*stereoProc, "Strength", 50.0f);
            AudioBuffer rightBuf(2, 22050);
            rightBuf.clear();
            for (int i = 0; i < rightBuf.getNumSamples(); ++i)
            {
                rightBuf.setSample(1, i, 0.35f * static_cast<float>(std::sin(kTwoPi * 1000.0 * i / 44100.0)));
            }
            processInBlocks(*stereoProc, rightBuf, 256);
            EXPECT_GT(rmsOfChannel(rightBuf, 1, 11025), 0.08f);
            EXPECT_LT(rmsOfChannel(rightBuf, 0, 11025), 0.001f);
        }

        TEST(NativeDenoiseProcessorTest, StudioModeAttenuatesStationaryNoise)
        {
            auto proc = createBuiltinInstance("Ducks Denoise", 48000.0, 256);
            ASSERT_NE(proc, nullptr);
            ASSERT_TRUE(proc->setParameterByName("Mode", 1.0f)); // "Studio"
            setParamPlain(*proc, "Strength", 100.0f);

            const int total = 24000;
            AudioBuffer buf(2, total);
            std::mt19937 rng(123);
            std::uniform_real_distribution<float> dist(-0.1f, 0.1f);
            for (int i = 0; i < total; ++i)
            {
                const float n = dist(rng);
                buf.setSample(0, i, n);
                buf.setSample(1, i, n);
            }
            const float inRms = rmsOfChannel(buf, 0, total / 2);
            processInBlocks(*proc, buf, 256);
            const float outRms = rmsOfChannel(buf, 0, total / 2);
            EXPECT_LT(outRms, inRms * 0.55f);
        }

        TEST(NativeGateProcessorTest, AttenuatesQuietSignalReportsGrAndPassesLoudSignal)
        {
            auto proc = createBuiltinInstance("Ducks Gate", 48000.0, 256);
            ASSERT_NE(proc, nullptr);
            setParamPlain(*proc, "Threshold", -35.0f);
            setParamPlain(*proc, "Range", -30.0f);
            setParamPlain(*proc, "Hold", 10.0f);
            setParamPlain(*proc, "Release", 40.0f);

            const int total = 19200;
            AudioBuffer quietBuf(2, total);
            const float quietAmp = dbToGain(-55.0f);
            for (int i = 0; i < total; ++i)
            {
                const float s = quietAmp * static_cast<float>(std::sin(kTwoPi * 440.0 * i / 48000.0));
                quietBuf.setSample(0, i, s);
                quietBuf.setSample(1, i, s);
            }
            const float quietIn = rmsOfChannel(quietBuf, 0, total / 2);
            processInBlocks(*proc, quietBuf, 256);
            const float quietOut = rmsOfChannel(quietBuf, 0, total / 2);
            EXPECT_LT(quietOut, quietIn * 0.25f);
            EXPECT_GT(proc->getGainReductionDb(), 6.0f);

            AudioBuffer loudBuf(2, total);
            const float loudAmp = dbToGain(-10.0f);
            for (int i = 0; i < total; ++i)
            {
                const float s = loudAmp * static_cast<float>(std::sin(kTwoPi * 440.0 * i / 48000.0));
                loudBuf.setSample(0, i, s);
                loudBuf.setSample(1, i, s);
            }
            const float loudIn = rmsOfChannel(loudBuf, 0, total / 2);
            processInBlocks(*proc, loudBuf, 256);
            const float loudOut = rmsOfChannel(loudBuf, 0, total / 2);
            EXPECT_GT(loudOut, loudIn * 0.9f);
            EXPECT_LT(proc->getGainReductionDb(), 0.5f);
        }

        TEST(NativeEqProcessorTest, HighPassAttenuatesSubBassAndPreservesMidband)
        {
            auto proc = createBuiltinInstance("Ducks EQ", 48000.0, 256);
            ASSERT_NE(proc, nullptr);
            setParamPlain(*proc, "High-Pass", 150.0f);
            setParamPlain(*proc, "Low Gain", 0.0f);
            setParamPlain(*proc, "Mid Gain", 0.0f);
            setParamPlain(*proc, "High Gain", 0.0f);

            const int total = 14400;
            AudioBuffer subBuf(2, total);
            for (int i = 0; i < total; ++i)
            {
                const float s = 0.5f * static_cast<float>(std::sin(kTwoPi * 35.0 * i / 48000.0));
                subBuf.setSample(0, i, s);
                subBuf.setSample(1, i, s);
            }
            const float subIn = rmsOfChannel(subBuf, 0, total / 2);
            processInBlocks(*proc, subBuf, 256);
            EXPECT_LT(rmsOfChannel(subBuf, 0, total / 2), subIn * 0.15f);

            AudioBuffer midBuf(2, total);
            for (int i = 0; i < total; ++i)
            {
                const float s = 0.5f * static_cast<float>(std::sin(kTwoPi * 1000.0 * i / 48000.0));
                midBuf.setSample(0, i, s);
                midBuf.setSample(1, i, s);
            }
            const float midIn = rmsOfChannel(midBuf, 0, total / 2);
            processInBlocks(*proc, midBuf, 256);
            EXPECT_GT(rmsOfChannel(midBuf, 0, total / 2), midIn * 0.9f);
        }

        TEST(NativeCompressorProcessorTest, ReducesPeaksAboveThresholdAndReportsGr)
        {
            auto proc = createBuiltinInstance("Ducks Comp", 48000.0, 256);
            ASSERT_NE(proc, nullptr);
            setParamPlain(*proc, "Threshold", -20.0f);
            setParamPlain(*proc, "Ratio", 4.0f);
            setParamPlain(*proc, "Makeup", 0.0f);
            setParamPlain(*proc, "Mix", 100.0f);

            const int total = 19200;
            const float amp = dbToGain(-4.0f);
            AudioBuffer buf(2, total);
            for (int i = 0; i < total; ++i)
            {
                const float s = amp * static_cast<float>(std::sin(kTwoPi * 500.0 * i / 48000.0));
                buf.setSample(0, i, s);
                buf.setSample(1, i, s);
            }
            const float inRms = rmsOfChannel(buf, 0, total / 2);
            processInBlocks(*proc, buf, 256);
            const float outRms = rmsOfChannel(buf, 0, total / 2);
            EXPECT_LT(outRms, inRms * 0.45f);
            EXPECT_GT(proc->getGainReductionDb(), 5.0f);
        }

        TEST(NativeDeEsserProcessorTest, AttenuatesSibilantBandMoreThanMidbandAndReportsGr)
        {
            auto procSib = createBuiltinInstance("Ducks De-Esser", 48000.0, 256);
            auto procMid = createBuiltinInstance("Ducks De-Esser", 48000.0, 256);
            ASSERT_NE(procSib, nullptr);
            ASSERT_NE(procMid, nullptr);
            setParamPlain(*procSib, "Threshold", -24.0f);
            setParamPlain(*procSib, "Frequency", 6500.0f);
            setParamPlain(*procSib, "Range", 10.0f);
            setParamPlain(*procMid, "Threshold", -24.0f);
            setParamPlain(*procMid, "Frequency", 6500.0f);
            setParamPlain(*procMid, "Range", 10.0f);

            const int total = 14400;
            AudioBuffer sibBuf(2, total);
            AudioBuffer midBuf(2, total);
            for (int i = 0; i < total; ++i)
            {
                const float sib = 0.5f * static_cast<float>(std::sin(kTwoPi * 6500.0 * i / 48000.0));
                const float mid = 0.5f * static_cast<float>(std::sin(kTwoPi * 400.0 * i / 48000.0));
                sibBuf.setSample(0, i, sib);
                sibBuf.setSample(1, i, sib);
                midBuf.setSample(0, i, mid);
                midBuf.setSample(1, i, mid);
            }
            const float sibIn = rmsOfChannel(sibBuf, 0, total / 2);
            const float midIn = rmsOfChannel(midBuf, 0, total / 2);
            processInBlocks(*procSib, sibBuf, 256);
            processInBlocks(*procMid, midBuf, 256);
            const float sibRatio = rmsOfChannel(sibBuf, 0, total / 2) / sibIn;
            const float midRatio = rmsOfChannel(midBuf, 0, total / 2) / midIn;
            EXPECT_LT(sibRatio, midRatio * 0.7f);
            EXPECT_GT(procSib->getGainReductionDb(), 2.0f);
        }

        TEST(NativeLimiterProcessorTest, CapsHotSignalStrictlyBelowCeilingAndReportsLatencyAndGr)
        {
            auto proc = createBuiltinInstance("Ducks Limiter", 48000.0, 256);
            ASSERT_NE(proc, nullptr);
            EXPECT_EQ(proc->getLatencySamples(), 144);
            setParamPlain(*proc, "Input Gain", 6.0f);
            setParamPlain(*proc, "Ceiling", -1.0f);
            const float ceilingLin = dbToGain(-1.0f);

            AudioBuffer buf(2, 9600);
            for (int i = 0; i < buf.getNumSamples(); ++i)
            {
                const float s = 0.9f * static_cast<float>(std::sin(kTwoPi * 440.0 * i / 48000.0));
                buf.setSample(0, i, s);
                buf.setSample(1, i, s);
            }
            processInBlocks(*proc, buf, 256);
            EXPECT_LE(peakMagnitude(buf, 0), ceilingLin + 1e-4f);
            EXPECT_LE(peakMagnitude(buf, 1), ceilingLin + 1e-4f);
            EXPECT_GT(proc->getGainReductionDb(), 1.0f);
        }

        TEST(NativeUtilityProcessorTest, CopiesLeftAndInvertsPhase)
        {
            auto proc = createBuiltinInstance("Ducks Utility", 48000.0, 256);
            ASSERT_NE(proc, nullptr);
            ASSERT_TRUE(proc->setParameterByName("Mono Mode", 2.0f / 3.0f)); // index 2 = "Copy Left"
            ASSERT_TRUE(proc->setParameterByName("Phase Invert", 1.0f));      // true

            AudioBuffer buf(2, 512);
            buf.clear();
            for (int i = 0; i < 512; ++i)
            {
                buf.setSample(0, i, 0.4f);
            }
            processInBlocks(*proc, buf, 256);
            EXPECT_NEAR(buf.getSample(0, 500), -0.4f, 0.01f);
            EXPECT_NEAR(buf.getSample(1, 500), -0.4f, 0.01f);
        }
    } // namespace
} // namespace ducks::native::builtin
