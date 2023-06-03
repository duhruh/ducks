#ifndef DUCK_SPECTRUM_ANALYSER_SLICER_H
#define DUCK_SPECTRUM_ANALYSER_SLICER_H

#include <memory>

#include <grpcpp/grpcpp.h>
#include <juce_core/juce_core.h>
#include <juce_dsp/juce_dsp.h>

#include "audio/proto/v1/audio/audio.grpc.pb.h"
#include "grpc_audio_streamer.h"
#include "grpc_audio_streamable.h"

namespace ducks
{
    class SpectrumAnalyserSlicer : public juce::TimeSliceClient, public GrpcAudioStreamable
    {
    public:
        SpectrumAnalyserSlicer();
        ~SpectrumAnalyserSlicer();

        int useTimeSlice();
        void pushNextSampleIntoFifo(float sample) noexcept;
        void drawNextFrameOfSpectrum();
        // juce::Value shouldRead();

        void addStreamer(std::unique_ptr<GrpcAudioStreamer> s);
        void removeAllStreamers();
        // bool shouldRead();

        // float* getBuffer();

        enum
        {
            fftOrder = 11,           // [1]
            fftSize = 1 << fftOrder, // [2]
            scopeSize = 512          // [3]
        };

    private:
        juce::dsp::FFT forwardFFT;                  // [4]
        juce::dsp::WindowingFunction<float> window; // [5]

        float fifo[fftSize];        // [6]
        float fftData[2 * fftSize]; // [7]
        int fifoIndex;              // [8]
        bool nextFFTBlockReady;     // [9]
        float scopeData[scopeSize]; // [10]
        bool needToProcess;

        std::unique_ptr<GrpcAudioStreamer> streamer;
        JUCE_DECLARE_NON_COPYABLE_WITH_LEAK_DETECTOR(SpectrumAnalyserSlicer)
    };
} // namespace ducks
#endif