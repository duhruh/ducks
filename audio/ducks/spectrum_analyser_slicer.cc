

#include "spectrum_analyser_slicer.h"

namespace ducks
{
    SpectrumAnalyserSlicer::SpectrumAnalyserSlicer()
        : forwardFFT(fftOrder),
          window(fftSize, juce::dsp::WindowingFunction<float>::rectangular),
          fifoIndex(0),
          nextFFTBlockReady(false),
          needToProcess(false) {}
    SpectrumAnalyserSlicer::~SpectrumAnalyserSlicer() {}

    void SpectrumAnalyserSlicer::drawNextFrameOfSpectrum()
    {
        // first apply a windowing function to our data
        window.multiplyWithWindowingTable(fftData, fftSize); // [1]

        // then render our FFT data..
        forwardFFT.performFrequencyOnlyForwardTransform(fftData); // [2]

        auto mindB = -100.0f;
        auto maxdB = 0.0f;

        for (int i = 0; i < scopeSize; ++i) // [3]
        {
            auto skewedProportionX = 1.0f - std::exp(std::log(1.0f - (float)i / (float)scopeSize) * 0.2f);
            auto fftDataIndex = juce::jlimit(0, fftSize / 2, (int)(skewedProportionX * (float)fftSize * 0.5f));
            auto level = juce::jmap(juce::jlimit(mindB, maxdB, juce::Decibels::gainToDecibels(fftData[fftDataIndex]) - juce::Decibels::gainToDecibels((float)fftSize)),
                                    mindB, maxdB, 0.0f, 1.0f);

            scopeData[i] = level; // [4]
        }
    }
    void SpectrumAnalyserSlicer::pushNextSampleIntoFifo(float sample) noexcept
    {
        // if the fifo contains enough data, set a flag to say
        // that the next frame should now be rendered..
        if (fifoIndex == fftSize) // [11]
        {
            if (!nextFFTBlockReady) // [12]
            {
                juce::zeromem(fftData, sizeof(fftData));
                memcpy(fftData, fifo, sizeof(fifo));
                nextFFTBlockReady = true;
            }

            fifoIndex = 0;
        }

        fifo[fifoIndex++] = sample; // [12]
    }
    int SpectrumAnalyserSlicer::useTimeSlice()
    {

        if (nextFFTBlockReady)
        {
            drawNextFrameOfSpectrum();
            nextFFTBlockReady = false;
            if (streamer != nullptr)
            {
                streamer->streamAudio(scopeData);
            }
        }

        const int sleepTime = 5; // [ms]
        return sleepTime;
    }

    void SpectrumAnalyserSlicer::addStreamer(std::unique_ptr<GrpcAudioStreamer> s)
    {
        streamer = std::move(s);
    }
    void SpectrumAnalyserSlicer::removeAllStreamers()
    {
        streamer = nullptr;
    }

} // namespace ducks
