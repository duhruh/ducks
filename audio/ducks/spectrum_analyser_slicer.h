#ifndef DUCK_SPECTRUM_ANALYSER_SLICER_H
#define DUCK_SPECTRUM_ANALYSER_SLICER_H

#include <array>
#include <memory>
#include <mutex>

#include <juce_core/juce_core.h>
#include <juce_dsp/juce_dsp.h>

#include "grpc_audio_streamable.h"
#include "grpc_audio_streamer.h"

namespace ducks
{
    class SpectrumAnalyserSlicer : public juce::TimeSliceClient, public GrpcAudioStreamable
    {
    public:
        SpectrumAnalyserSlicer();
        ~SpectrumAnalyserSlicer() override;

        int useTimeSlice() override;
        void pushNextSampleIntoFifo(float sample) noexcept;
        void drawNextFrameOfSpectrum();

        void addStreamer(std::unique_ptr<GrpcAudioStreamer> s) override;
        void removeAllStreamers() override;

        std::array<float, 512> getScopeData() const;

        enum
        {
            fftOrder = 11,
            fftSize = 1 << fftOrder,
            scopeSize = 512,
            fifoCapacity = fftSize * 4
        };

    private:
        juce::dsp::FFT forwardFFT;
        juce::dsp::WindowingFunction<float> window;

        juce::AbstractFifo abstractFifo{fifoCapacity};
        std::array<float, fifoCapacity> fifoBuffer{};
        std::array<float, 2 * fftSize> fftData{};
        std::array<float, scopeSize> scopeData{};

        mutable std::mutex scopeMutex;
        std::mutex streamerMutex;
        std::unique_ptr<GrpcAudioStreamer> streamer;

        JUCE_DECLARE_NON_COPYABLE_WITH_LEAK_DETECTOR(SpectrumAnalyserSlicer)
    };
} // namespace ducks

#endif
