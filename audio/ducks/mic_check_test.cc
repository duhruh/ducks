#include <cmath>
#include <vector>

#include <gtest/gtest.h>
#include <juce_audio_basics/juce_audio_basics.h>

#include "audio/ducks/mic_check.h"

namespace ducks
{
    namespace
    {
        constexpr double kSampleRate = 48000.0;
        constexpr int kBlockSize = 480;
        constexpr int kTotalFrames = static_cast<int>(kSampleRate) * MicCheckProcessor::kDurationSeconds;
        constexpr int kNoiseFrames = static_cast<int>(kSampleRate) * MicCheckProcessor::kNoiseWindowSeconds;
        constexpr double kPi = 3.14159265358979323846;

        float dbToLinear(float db)
        {
            return std::pow(10.0f, db / 20.0f);
        }
    } // namespace

    TEST(MicCheckProcessorTest, RecordThenLoopOutputsExactSamples)
    {
        MicCheckProcessor proc;
        proc.prepareToPlay(kSampleRate, kBlockSize);

        EXPECT_EQ(proc.getStatus().phase, "idle");
        EXPECT_FALSE(proc.getStatus().hasRecording);
        EXPECT_FALSE(proc.startLoop());

        proc.startRecord();
        EXPECT_EQ(proc.getStatus().phase, "recording");

        std::vector<float> expectedL(static_cast<std::size_t>(kTotalFrames));
        std::vector<float> expectedR(static_cast<std::size_t>(kTotalFrames));
        juce::MidiBuffer midi;
        juce::AudioBuffer<float> block(2, kBlockSize);

        for (int offset = 0; offset < kTotalFrames; offset += kBlockSize)
        {
            for (int i = 0; i < kBlockSize; ++i)
            {
                const int idx = offset + i;
                const float l = std::sin(2.0 * kPi * 220.0 * idx / kSampleRate) * 0.5;
                const float r = std::cos(2.0 * kPi * 330.0 * idx / kSampleRate) * 0.25;
                expectedL[static_cast<std::size_t>(idx)] = l;
                expectedR[static_cast<std::size_t>(idx)] = r;
                block.setSample(0, i, l);
                block.setSample(1, i, r);
            }
            proc.processBlock(block, midi);
        }

        const auto readyStatus = proc.getStatus();
        EXPECT_EQ(readyStatus.phase, "ready");
        EXPECT_TRUE(readyStatus.hasRecording);
        EXPECT_FLOAT_EQ(readyStatus.progress, 1.0f);
        EXPECT_NEAR(readyStatus.durationSec, 5.0f, 1e-4f);

        ASSERT_TRUE(proc.startLoop());
        EXPECT_EQ(proc.getStatus().phase, "looping");

        // Feed silence; processor must overwrite with exact recorded dry samples
        // and wrap cleanly back to frame 0 after 5 seconds.
        for (int offset = 0; offset < kTotalFrames + kBlockSize * 2; offset += kBlockSize)
        {
            block.clear();
            proc.processBlock(block, midi);
            for (int i = 0; i < kBlockSize; ++i)
            {
                const int wrappedIdx = (offset + i) % kTotalFrames;
                EXPECT_FLOAT_EQ(block.getSample(0, i), expectedL[static_cast<std::size_t>(wrappedIdx)]);
                EXPECT_FLOAT_EQ(block.getSample(1, i), expectedR[static_cast<std::size_t>(wrappedIdx)]);
            }
        }

        proc.stop();
        EXPECT_EQ(proc.getStatus().phase, "ready");
        EXPECT_TRUE(proc.getStatus().hasRecording);
    }

    TEST(MicCheckProcessorTest, CalibrateComputesLevelsAndSuggestions)
    {
        MicCheckProcessor proc;
        proc.prepareToPlay(kSampleRate, kBlockSize);

        proc.startCalibrate();
        EXPECT_EQ(proc.getStatus().phase, "calibrating");

        const float noiseAmp = dbToLinear(-50.0f) * std::sqrt(2.0f); // RMS = -50 dBFS
        const float speechAmp = dbToLinear(-20.0f) * std::sqrt(2.0f); // RMS = -20 dBFS, peak ~ -16.99 dBFS

        juce::MidiBuffer midi;
        juce::AudioBuffer<float> block(2, kBlockSize);

        for (int offset = 0; offset < kTotalFrames; offset += kBlockSize)
        {
            for (int i = 0; i < kBlockSize; ++i)
            {
                const int idx = offset + i;
                const float amp = (idx < kNoiseFrames) ? noiseAmp : speechAmp;
                const float sample = amp * static_cast<float>(std::sin(2.0 * kPi * 1000.0 * idx / kSampleRate));
                block.setSample(0, i, sample);
                block.setSample(1, i, sample);
            }
            proc.processBlock(block, midi);
        }

        const auto st = proc.getStatus();
        EXPECT_EQ(st.phase, "calibrated");
        EXPECT_TRUE(st.hasRecording);
        EXPECT_FLOAT_EQ(st.progress, 1.0f);

        EXPECT_NEAR(st.noiseFloorDb, -50.0f, 0.2f);
        EXPECT_NEAR(st.speechRmsDb, -20.0f, 0.2f);
        EXPECT_NEAR(st.speechPeakDb, -20.0f + 3.0103f, 0.2f);

        EXPECT_NEAR(st.suggestedGateThresholdDb, -42.0f, 0.2f);
        EXPECT_NEAR(st.suggestedCompThresholdDb, -26.0f, 0.2f);
        EXPECT_NEAR(st.suggestedCompMakeupDb, 6.0f, 0.2f);
        EXPECT_FLOAT_EQ(st.suggestedDenoiseStrength, 72.0f);

        // User can immediately loop the calibrated dry capture.
        EXPECT_TRUE(proc.startLoop());
        EXPECT_EQ(proc.getStatus().phase, "looping");
    }

    TEST(MicCheckProcessorTest, CalibrateClampsExtremeSuggestions)
    {
        MicCheckProcessor proc;
        proc.prepareToPlay(kSampleRate, kBlockSize);

        auto runCalibration = [&](float noiseDb, float speechDb) -> MicCheckStatus {
            proc.startCalibrate();
            const float noiseVal = dbToLinear(noiseDb);
            const float speechVal = dbToLinear(speechDb);
            juce::MidiBuffer midi;
            juce::AudioBuffer<float> block(2, kBlockSize);
            for (int offset = 0; offset < kTotalFrames; offset += kBlockSize)
            {
                for (int i = 0; i < kBlockSize; ++i)
                {
                    const float v = (offset + i < kNoiseFrames) ? noiseVal : speechVal;
                    block.setSample(0, i, v);
                    block.setSample(1, i, v);
                }
                proc.processBlock(block, midi);
            }
            return proc.getStatus();
        };

        // Very noisy / very quiet speech -> clamped highs/lows
        const auto noisy = runCalibration(-25.0f, -40.0f);
        EXPECT_FLOAT_EQ(noisy.suggestedGateThresholdDb, -25.0f);
        EXPECT_FLOAT_EQ(noisy.suggestedCompThresholdDb, -36.0f);
        EXPECT_FLOAT_EQ(noisy.suggestedCompMakeupDb, 14.0f);
        EXPECT_FLOAT_EQ(noisy.suggestedDenoiseStrength, 90.0f);

        // Very quiet noise / very loud speech -> clamped lows/zeros
        const auto clean = runCalibration(-75.0f, -2.0f);
        EXPECT_FLOAT_EQ(clean.suggestedGateThresholdDb, -60.0f);
        EXPECT_FLOAT_EQ(clean.suggestedCompThresholdDb, -12.0f);
        EXPECT_FLOAT_EQ(clean.suggestedCompMakeupDb, 0.0f);
        EXPECT_FLOAT_EQ(clean.suggestedDenoiseStrength, 50.0f);
    }

    TEST(MicCheckProcessorTest, StopReturnsIdleWhenEmpty)
    {
        MicCheckProcessor proc;
        proc.prepareToPlay(kSampleRate, kBlockSize);
        proc.stop();
        EXPECT_EQ(proc.getStatus().phase, "idle");
    }
} // namespace ducks
