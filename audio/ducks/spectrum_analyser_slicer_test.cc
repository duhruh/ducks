#include "spectrum_analyser_slicer.h"

#include <atomic>
#include <cmath>
#include <memory>
#include <thread>
#include <vector>

#include <gtest/gtest.h>

#include "grpc_audio_streamer.h"

namespace ducks
{
    namespace
    {
        class RecordingStreamer : public GrpcAudioStreamer
        {
        public:
            std::atomic<int> callCount{0};
            std::vector<float> lastFrame;

            void streamAudio(float *buffer) override
            {
                if (buffer == nullptr)
                {
                    return;
                }
                lastFrame.assign(buffer, buffer + SpectrumAnalyserSlicer::scopeSize);
                callCount.fetch_add(1);
            }
        };

        TEST(SpectrumAnalyserSlicerTest, DoesNotEmitBeforeFftSizeSamples)
        {
            SpectrumAnalyserSlicer slicer;
            auto streamer = std::make_unique<RecordingStreamer>();
            auto *raw = streamer.get();
            slicer.addStreamer(std::move(streamer));

            for (int i = 0; i < SpectrumAnalyserSlicer::fftSize - 1; ++i)
            {
                slicer.pushNextSampleIntoFifo(0.5f);
            }
            slicer.useTimeSlice();
            EXPECT_EQ(raw->callCount.load(), 0);
        }

        TEST(SpectrumAnalyserSlicerTest, ComputesFftAndStreamsSineWave)
        {
            SpectrumAnalyserSlicer slicer;
            auto streamer = std::make_unique<RecordingStreamer>();
            auto *raw = streamer.get();
            slicer.addStreamer(std::move(streamer));

            constexpr float sampleRate = 48000.0f;
            constexpr float freq = 1000.0f;
            constexpr float twoPi = 6.28318530717958647692f;

            for (int i = 0; i < SpectrumAnalyserSlicer::fftSize; ++i)
            {
                const float sample = std::sin(twoPi * freq * static_cast<float>(i) / sampleRate);
                slicer.pushNextSampleIntoFifo(sample);
            }

            slicer.useTimeSlice();
            EXPECT_EQ(raw->callCount.load(), 1);
            ASSERT_EQ(raw->lastFrame.size(), static_cast<size_t>(SpectrumAnalyserSlicer::scopeSize));

            float maxLevel = 0.0f;
            int maxBin = -1;
            for (int i = 0; i < SpectrumAnalyserSlicer::scopeSize; ++i)
            {
                const float v = raw->lastFrame[static_cast<size_t>(i)];
                EXPECT_GE(v, 0.0f);
                EXPECT_LE(v, 1.0f);
                if (v > maxLevel)
                {
                    maxLevel = v;
                    maxBin = i;
                }
            }

            const int expectedBin = static_cast<int>(std::lround(freq * static_cast<float>(SpectrumAnalyserSlicer::fftSize) / sampleRate));
            EXPECT_NEAR(maxBin, expectedBin, 1);
            EXPECT_GT(maxLevel, 0.90f);
            EXPECT_FLOAT_EQ(raw->lastFrame[0], 0.0f);
            EXPECT_LT(raw->lastFrame[500], 0.05f);

            const auto scope = slicer.getScopeData();
            EXPECT_FLOAT_EQ(scope[static_cast<size_t>(maxBin)], raw->lastFrame[static_cast<size_t>(maxBin)]);
        }

        TEST(SpectrumAnalyserSlicerTest, QuietNoiseFloorStaysZero)
        {
            SpectrumAnalyserSlicer slicer;
            auto streamer = std::make_unique<RecordingStreamer>();
            auto *raw = streamer.get();
            slicer.addStreamer(std::move(streamer));

            constexpr float sampleRate = 48000.0f;
            constexpr float freq = 1000.0f;
            constexpr float twoPi = 6.28318530717958647692f;
            constexpr float amplitude = 0.0001f; // -80 dBFS

            for (int i = 0; i < SpectrumAnalyserSlicer::fftSize; ++i)
            {
                slicer.pushNextSampleIntoFifo(amplitude * std::sin(twoPi * freq * static_cast<float>(i) / sampleRate));
            }

            slicer.useTimeSlice();
            ASSERT_EQ(raw->callCount.load(), 1);
            for (float v : raw->lastFrame)
            {
                EXPECT_FLOAT_EQ(v, 0.0f);
            }
        }

        TEST(SpectrumAnalyserSlicerTest, EmitsOverlappingFramesEveryHopSize)
        {
            SpectrumAnalyserSlicer slicer;
            auto streamer = std::make_unique<RecordingStreamer>();
            auto *raw = streamer.get();
            slicer.addStreamer(std::move(streamer));

            for (int i = 0; i < SpectrumAnalyserSlicer::fftSize; ++i)
            {
                slicer.pushNextSampleIntoFifo(0.0f);
            }
            slicer.useTimeSlice();
            EXPECT_EQ(raw->callCount.load(), 1);

            for (int i = 0; i < SpectrumAnalyserSlicer::hopSize - 1; ++i)
            {
                slicer.pushNextSampleIntoFifo(0.0f);
            }
            slicer.useTimeSlice();
            EXPECT_EQ(raw->callCount.load(), 1);

            slicer.pushNextSampleIntoFifo(0.0f);
            slicer.useTimeSlice();
            EXPECT_EQ(raw->callCount.load(), 2);
        }

        TEST(SpectrumAnalyserSlicerTest, ConcurrentAddRemoveAndProcessIsSafe)
        {
            SpectrumAnalyserSlicer slicer;
            std::atomic<bool> stop{false};

            std::thread producer([&]() {
                int n = 0;
                while (!stop.load())
                {
                    slicer.pushNextSampleIntoFifo(std::sin(0.05f * static_cast<float>(n++)));
                    if ((n % 256) == 0)
                    {
                        std::this_thread::yield();
                    }
                }
            });

            std::thread consumer([&]() {
                while (!stop.load())
                {
                    slicer.useTimeSlice();
                    std::this_thread::yield();
                }
            });

            std::thread toggler([&]() {
                for (int i = 0; i < 50; ++i)
                {
                    slicer.addStreamer(std::make_unique<RecordingStreamer>());
                    std::this_thread::yield();
                    slicer.removeAllStreamers();
                }
            });

            toggler.join();
            stop.store(true);
            producer.join();
            consumer.join();
        }
    } // namespace
} // namespace ducks
