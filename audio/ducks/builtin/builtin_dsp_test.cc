#include "builtin_registry.h"

#include <cmath>
#include <memory>
#include <random>
#include <string>

#include <gtest/gtest.h>
#include <juce_audio_basics/juce_audio_basics.h>
#include <juce_audio_processors/juce_audio_processors.h>

#include "denoise_processor.h"

namespace ducks::builtin
{
    namespace
    {
        constexpr double kTwoPi = 6.28318530717958647692;

        juce::AudioProcessorParameter *findParam(juce::AudioProcessor &proc, const char *name)
        {
            for (auto *p : proc.getParameters())
            {
                if (p != nullptr && p->getName(100) == name)
                {
                    return p;
                }
            }
            return nullptr;
        }

        void setParamFloat(juce::AudioProcessor &proc, const char *name, float rawValue)
        {
            auto *param = findParam(proc, name);
            ASSERT_NE(param, nullptr) << "Parameter not found: " << name;
            if (auto *ranged = dynamic_cast<juce::RangedAudioParameter *>(param))
            {
                ranged->setValue(ranged->convertTo0to1(rawValue));
            }
            else
            {
                param->setValue(rawValue);
            }
        }

        float rmsOfChannel(const juce::AudioBuffer<float> &buf, int ch, int startSample = 0)
        {
            const int n = buf.getNumSamples() - startSample;
            if (n <= 0)
                return 0.0f;
            double sum = 0.0;
            const auto *data = buf.getReadPointer(ch);
            for (int i = startSample; i < buf.getNumSamples(); ++i)
            {
                sum += static_cast<double>(data[i]) * static_cast<double>(data[i]);
            }
            return static_cast<float>(std::sqrt(sum / static_cast<double>(n)));
        }

        void processInBlocks(juce::AudioProcessor &proc, juce::AudioBuffer<float> &buf, int blockSize = 256)
        {
            juce::MidiBuffer midi;
            juce::AudioBuffer<float> block(buf.getNumChannels(), blockSize);
            for (int offset = 0; offset < buf.getNumSamples(); offset += blockSize)
            {
                const int count = std::min(blockSize, buf.getNumSamples() - offset);
                block.setSize(buf.getNumChannels(), count, false, false, true);
                for (int ch = 0; ch < buf.getNumChannels(); ++ch)
                {
                    block.copyFrom(ch, 0, buf, ch, offset, count);
                }
                proc.processBlock(block, midi);
                for (int ch = 0; ch < buf.getNumChannels(); ++ch)
                {
                    buf.copyFrom(ch, offset, block, ch, 0, count);
                }
            }
        }

        TEST(BuiltinRegistryTest, ListsCreatesAndRoundTripsStateForAllSevenNodes)
        {
            const auto list = listBuiltinDescriptions();
            ASSERT_EQ(list.size(), 7u);

            for (const auto &desc : list)
            {
                EXPECT_EQ(desc.pluginFormatName, "Ducks");
                EXPECT_EQ(desc.manufacturerName, "Ducks Audio");
                EXPECT_EQ(desc.numInputChannels, 2);
                EXPECT_EQ(desc.numOutputChannels, 2);

                auto found = findBuiltinDescription(desc.name.toStdString());
                ASSERT_TRUE(found.has_value());

                auto instance = createBuiltinInstance(desc.name.toStdString(), 48000.0, 256);
                ASSERT_NE(instance, nullptr) << desc.name.toStdString();
                ASSERT_FALSE(instance->getParameters().isEmpty());

                // Flip first parameter to a known value and verify XML state round-trip
                auto *p0 = instance->getParameters()[0];
                const float target = p0->getValue() > 0.5f ? 0.25f : 0.75f;
                p0->setValue(target);
                const float expected = p0->getValue();

                juce::MemoryBlock state;
                instance->getStateInformation(state);
                ASSERT_GT(state.getSize(), 0u);

                auto restored = createBuiltinInstance(desc.name.toStdString(), 48000.0, 256);
                ASSERT_NE(restored, nullptr);
                restored->setStateInformation(state.getData(), static_cast<int>(state.getSize()));
                EXPECT_NEAR(restored->getParameters()[0]->getValue(), expected, 0.01f)
                    << "State round-trip mismatch on " << desc.name.toStdString();
            }
        }

        TEST(DenoiseProcessorTest, AiModeAttenuatesNoiseAndPreservesRightChannelStereo)
        {
            auto proc = createBuiltinInstance("Ducks Denoise", 48000.0, 256);
            ASSERT_NE(proc, nullptr);
            setParamFloat(*proc, "Strength", 100.0f);
            setParamFloat(*proc, "High-Pass", 20.0f);

            // Feed 0.6s of stationary white noise
            const int total = 28800;
            juce::AudioBuffer<float> noiseBuf(2, total);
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
            const float dbDrop = juce::Decibels::gainToDecibels(outRms / std::max(1e-6f, inRms));
            EXPECT_LT(dbDrop, -6.0f) << "Expected >6 dB noise attenuation, got " << dbDrop << " dB";

            // True stereo check: Right-only sine wave passes through Right channel
            auto stereoProc = createBuiltinInstance("Ducks Denoise", 44100.0, 256);
            ASSERT_NE(stereoProc, nullptr);
            setParamFloat(*stereoProc, "Strength", 50.0f);
            juce::AudioBuffer<float> rightBuf(2, 22050);
            rightBuf.clear();
            for (int i = 0; i < rightBuf.getNumSamples(); ++i)
            {
                rightBuf.setSample(1, i, 0.35f * static_cast<float>(std::sin(kTwoPi * 1000.0 * i / 44100.0)));
            }
            processInBlocks(*stereoProc, rightBuf, 256);
            EXPECT_GT(rmsOfChannel(rightBuf, 1, 11025), 0.08f);
            EXPECT_LT(rmsOfChannel(rightBuf, 0, 11025), 0.001f);
        }

        TEST(DenoiseProcessorTest, StudioModeAttenuatesStationaryNoise)
        {
            auto proc = createBuiltinInstance("Ducks Denoise", 48000.0, 256);
            ASSERT_NE(proc, nullptr);
            auto *modeParam = findParam(*proc, "Mode");
            ASSERT_NE(modeParam, nullptr);
            modeParam->setValue(1.0f); // "Studio"
            setParamFloat(*proc, "Strength", 100.0f);

            const int total = 24000;
            juce::AudioBuffer<float> buf(2, total);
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

        TEST(GateProcessorTest, AttenuatesQuietSignalAndPassesLoudSignal)
        {
            auto proc = createBuiltinInstance("Ducks Gate", 48000.0, 256);
            ASSERT_NE(proc, nullptr);
            setParamFloat(*proc, "Threshold", -35.0f);
            setParamFloat(*proc, "Range", -30.0f);
            setParamFloat(*proc, "Hold", 10.0f);
            setParamFloat(*proc, "Release", 40.0f);

            const int total = 19200;
            juce::AudioBuffer<float> quietBuf(2, total);
            const float quietAmp = juce::Decibels::decibelsToGain(-55.0f);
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

            juce::AudioBuffer<float> loudBuf(2, total);
            const float loudAmp = juce::Decibels::decibelsToGain(-10.0f);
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
        }

        TEST(EqProcessorTest, HighPassAttenuatesSubBassAndPreservesMidband)
        {
            auto proc = createBuiltinInstance("Ducks EQ", 48000.0, 256);
            ASSERT_NE(proc, nullptr);
            setParamFloat(*proc, "High-Pass", 150.0f);
            setParamFloat(*proc, "Low Gain", 0.0f);
            setParamFloat(*proc, "Mid Gain", 0.0f);
            setParamFloat(*proc, "High Gain", 0.0f);

            const int total = 14400;
            juce::AudioBuffer<float> subBuf(2, total);
            for (int i = 0; i < total; ++i)
            {
                const float s = 0.5f * static_cast<float>(std::sin(kTwoPi * 35.0 * i / 48000.0));
                subBuf.setSample(0, i, s);
                subBuf.setSample(1, i, s);
            }
            const float subIn = rmsOfChannel(subBuf, 0, total / 2);
            processInBlocks(*proc, subBuf, 256);
            EXPECT_LT(rmsOfChannel(subBuf, 0, total / 2), subIn * 0.15f);

            juce::AudioBuffer<float> midBuf(2, total);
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

        TEST(CompressorProcessorTest, ReducesPeaksAboveThreshold)
        {
            auto proc = createBuiltinInstance("Ducks Comp", 48000.0, 256);
            ASSERT_NE(proc, nullptr);
            setParamFloat(*proc, "Threshold", -20.0f);
            setParamFloat(*proc, "Ratio", 4.0f);
            setParamFloat(*proc, "Makeup", 0.0f);
            setParamFloat(*proc, "Mix", 100.0f);

            const int total = 19200;
            const float amp = juce::Decibels::decibelsToGain(-4.0f);
            juce::AudioBuffer<float> buf(2, total);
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
        }

        TEST(DeEsserProcessorTest, AttenuatesSibilantBandMoreThanMidband)
        {
            auto procSib = createBuiltinInstance("Ducks De-Esser", 48000.0, 256);
            auto procMid = createBuiltinInstance("Ducks De-Esser", 48000.0, 256);
            ASSERT_NE(procSib, nullptr);
            ASSERT_NE(procMid, nullptr);
            setParamFloat(*procSib, "Threshold", -24.0f);
            setParamFloat(*procSib, "Frequency", 6500.0f);
            setParamFloat(*procSib, "Range", 10.0f);
            setParamFloat(*procMid, "Threshold", -24.0f);
            setParamFloat(*procMid, "Frequency", 6500.0f);
            setParamFloat(*procMid, "Range", 10.0f);

            const int total = 14400;
            juce::AudioBuffer<float> sibBuf(2, total);
            juce::AudioBuffer<float> midBuf(2, total);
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
        }

        TEST(LimiterProcessorTest, CapsHotSignalStrictlyBelowCeiling)
        {
            auto proc = createBuiltinInstance("Ducks Limiter", 48000.0, 256);
            ASSERT_NE(proc, nullptr);
            setParamFloat(*proc, "Input Gain", 6.0f);
            setParamFloat(*proc, "Ceiling", -1.0f);
            const float ceilingLin = juce::Decibels::decibelsToGain(-1.0f);

            juce::AudioBuffer<float> buf(2, 9600);
            for (int i = 0; i < buf.getNumSamples(); ++i)
            {
                const float s = 0.9f * static_cast<float>(std::sin(kTwoPi * 440.0 * i / 48000.0));
                buf.setSample(0, i, s);
                buf.setSample(1, i, s);
            }
            processInBlocks(*proc, buf, 256);
            EXPECT_LE(buf.getMagnitude(0, 0, buf.getNumSamples()), ceilingLin + 1e-4f);
            EXPECT_LE(buf.getMagnitude(1, 0, buf.getNumSamples()), ceilingLin + 1e-4f);
        }

        TEST(UtilityProcessorTest, CopiesLeftAndInvertsPhase)
        {
            auto proc = createBuiltinInstance("Ducks Utility", 48000.0, 256);
            ASSERT_NE(proc, nullptr);
            auto *monoMode = findParam(*proc, "Mono Mode");
            auto *invert = findParam(*proc, "Phase Invert");
            ASSERT_NE(monoMode, nullptr);
            ASSERT_NE(invert, nullptr);
            monoMode->setValue(2.0f / 3.0f); // index 2 = "Copy Left"
            invert->setValue(1.0f);          // true

            juce::AudioBuffer<float> buf(2, 512);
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
} // namespace ducks::builtin
