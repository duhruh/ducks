#include "audio/native/mic_check.h"

#include <cmath>
#include <vector>

#include <gtest/gtest.h>

namespace ducks::native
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

    TEST(NativeMicCheckProcessorTest, RecordThenLoopOutputsExactSamples)
    {
        MicCheckProcessor proc;
        proc.prepare(kSampleRate, kBlockSize);

        EXPECT_EQ(proc.getStatus().phase, "idle");
        EXPECT_FALSE(proc.getStatus().hasRecording);
        EXPECT_FALSE(proc.startLoop());

        proc.startRecord();
        EXPECT_EQ(proc.getStatus().phase, "recording");

        std::vector<float> expectedL(static_cast<std::size_t>(kTotalFrames));
        std::vector<float> expectedR(static_cast<std::size_t>(kTotalFrames));
        MidiBuffer midi;
        AudioBuffer block(2, kBlockSize);

        for (int offset = 0; offset < kTotalFrames; offset += kBlockSize)
        {
            for (int i = 0; i < kBlockSize; ++i)
            {
                const int idx = offset + i;
                const float l = static_cast<float>(std::sin(2.0 * kPi * 220.0 * idx / kSampleRate) * 0.5);
                const float r = static_cast<float>(std::cos(2.0 * kPi * 330.0 * idx / kSampleRate) * 0.25);
                expectedL[static_cast<std::size_t>(idx)] = l;
                expectedR[static_cast<std::size_t>(idx)] = r;
                block.setSample(0, i, l);
                block.setSample(1, i, r);
            }
            proc.process(block, midi);
        }

        const auto readyStatus = proc.getStatus();
        EXPECT_EQ(readyStatus.phase, "ready");
        EXPECT_TRUE(readyStatus.hasRecording);
        EXPECT_FLOAT_EQ(readyStatus.progress, 1.0f);
        EXPECT_NEAR(readyStatus.durationSec, 5.0f, 1e-4f);

        ASSERT_TRUE(proc.startLoop());
        EXPECT_EQ(proc.getStatus().phase, "looping");

        for (int offset = 0; offset < kTotalFrames + kBlockSize * 2; offset += kBlockSize)
        {
            block.clear();
            proc.process(block, midi);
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

    TEST(NativeMicCheckProcessorTest, CalibrateComputesLevelsAndSuggestions)
    {
        MicCheckProcessor proc;
        proc.prepare(kSampleRate, kBlockSize);

        proc.startCalibrate();
        EXPECT_EQ(proc.getStatus().phase, "calibrating");

        const float noiseAmp = dbToLinear(-50.0f) * std::sqrt(2.0f);
        const float speechAmp = dbToLinear(-20.0f) * std::sqrt(2.0f);

        MidiBuffer midi;
        AudioBuffer block(2, kBlockSize);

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
            proc.process(block, midi);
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

        EXPECT_TRUE(proc.startLoop());
        EXPECT_EQ(proc.getStatus().phase, "looping");
    }

    TEST(NativeMicCheckProcessorTest, CalibrateClampsExtremeSuggestions)
    {
        MicCheckProcessor proc;
        proc.prepare(kSampleRate, kBlockSize);

        auto runCalibration = [&](float noiseDb, float speechDb) -> MicCheckStatus {
            proc.startCalibrate();
            const float noiseVal = dbToLinear(noiseDb);
            const float speechVal = dbToLinear(speechDb);
            MidiBuffer midi;
            AudioBuffer block(2, kBlockSize);
            for (int offset = 0; offset < kTotalFrames; offset += kBlockSize)
            {
                for (int i = 0; i < kBlockSize; ++i)
                {
                    const float v = (offset + i < kNoiseFrames) ? noiseVal : speechVal;
                    block.setSample(0, i, v);
                    block.setSample(1, i, v);
                }
                proc.process(block, midi);
            }
            return proc.getStatus();
        };

        const auto noisy = runCalibration(-25.0f, -40.0f);
        EXPECT_FLOAT_EQ(noisy.suggestedGateThresholdDb, -25.0f);
        EXPECT_FLOAT_EQ(noisy.suggestedCompThresholdDb, -36.0f);
        EXPECT_FLOAT_EQ(noisy.suggestedCompMakeupDb, 14.0f);
        EXPECT_FLOAT_EQ(noisy.suggestedDenoiseStrength, 90.0f);

        const auto clean = runCalibration(-75.0f, -2.0f);
        EXPECT_FLOAT_EQ(clean.suggestedGateThresholdDb, -60.0f);
        EXPECT_FLOAT_EQ(clean.suggestedCompThresholdDb, -12.0f);
        EXPECT_FLOAT_EQ(clean.suggestedCompMakeupDb, 0.0f);
        EXPECT_FLOAT_EQ(clean.suggestedDenoiseStrength, 50.0f);
    }

    TEST(NativeMicCheckProcessorTest, StopReturnsIdleWhenEmpty)
    {
        MicCheckProcessor proc;
        proc.prepare(kSampleRate, kBlockSize);
        proc.stop();
        EXPECT_EQ(proc.getStatus().phase, "idle");
    }
} // namespace ducks::native
