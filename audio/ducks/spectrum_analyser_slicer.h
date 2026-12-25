#pragma once

#include <array>
#include <memory>
#include <mutex>

#include <juce_core/juce_core.h>
#include <juce_dsp/juce_dsp.h>

#include "grpc_audio_streamable.h"
#include "grpc_audio_streamer.h"

namespace ducks
{
    class SpectrumAnalyserSlicer final : public juce::TimeSliceClient, public GrpcAudioStreamable
    {
    public:
        enum
        {
            fftOrder = 11,
            fftSize = 1 << fftOrder,
            hopSize = fftSize / 2,
            scopeSize = fftSize / 2,
            fifoCapacity = fftSize * 4
        };

        static constexpr float kMinDb = -72.0f;
        static constexpr float kMaxDb = 0.0f;

        SpectrumAnalyserSlicer();
        ~SpectrumAnalyserSlicer() override;

        int useTimeSlice() override;
        void pushNextSampleIntoFifo(float sample) noexcept;
        void drawNextFrameOfSpectrum();

        void addStreamer(std::unique_ptr<GrpcAudioStreamer> s) override;
        void removeAllStreamers() override;

        [[nodiscard]] std::array<float, scopeSize> getScopeData() const;

    private:
        juce::dsp::FFT forwardFFT;
        juce::dsp::WindowingFunction<float> window;

        juce::AbstractFifo abstractFifo{fifoCapacity};
        std::array<float, fifoCapacity> fifoBuffer{};
        std::array<float, fftSize> analysisWindow{};
        bool hasInitialFrame = false;
        std::array<float, 2 * fftSize> fftData{};
        std::array<float, scopeSize> scopeData{};

        mutable std::mutex scopeMutex;
        std::mutex streamerMutex;
        std::unique_ptr<GrpcAudioStreamer> streamer;

        JUCE_DECLARE_NON_COPYABLE_WITH_LEAK_DETECTOR(SpectrumAnalyserSlicer)
    };
} // namespace ducks
