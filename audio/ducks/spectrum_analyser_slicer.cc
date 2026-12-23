#include "spectrum_analyser_slicer.h"

#include <algorithm>
#include <cmath>
#include <cstring>

namespace ducks
{
    SpectrumAnalyserSlicer::SpectrumAnalyserSlicer()
        : forwardFFT(fftOrder),
          window(fftSize, juce::dsp::WindowingFunction<float>::rectangular)
    {
    }

    SpectrumAnalyserSlicer::~SpectrumAnalyserSlicer()
    {
        removeAllStreamers();
    }

    void SpectrumAnalyserSlicer::drawNextFrameOfSpectrum()
    {
        window.multiplyWithWindowingTable(fftData.data(), fftSize);
        forwardFFT.performFrequencyOnlyForwardTransform(fftData.data());

        constexpr float mindB = -100.0f;
        constexpr float maxdB = 0.0f;

        std::array<float, scopeSize> localScope{};
        for (int i = 0; i < scopeSize; ++i)
        {
            const float skewedProportionX = 1.0f - std::exp(std::log(1.0f - static_cast<float>(i) / static_cast<float>(scopeSize)) * 0.2f);
            const int fftDataIndex = juce::jlimit(0, fftSize / 2, static_cast<int>(skewedProportionX * static_cast<float>(fftSize) * 0.5f));
            const float db = juce::Decibels::gainToDecibels(fftData[static_cast<size_t>(fftDataIndex)]) -
                             juce::Decibels::gainToDecibels(static_cast<float>(fftSize));
            localScope[static_cast<size_t>(i)] = juce::jmap(juce::jlimit(mindB, maxdB, db), mindB, maxdB, 0.0f, 1.0f);
        }

        {
            std::lock_guard<std::mutex> lock(scopeMutex);
            scopeData = localScope;
        }
    }

    void SpectrumAnalyserSlicer::pushNextSampleIntoFifo(float sample) noexcept
    {
        int start1 = 0;
        int size1 = 0;
        int start2 = 0;
        int size2 = 0;
        abstractFifo.prepareToWrite(1, start1, size1, start2, size2);
        if (size1 > 0)
        {
            fifoBuffer[static_cast<size_t>(start1)] = sample;
            abstractFifo.finishedWrite(1);
        }
    }

    int SpectrumAnalyserSlicer::useTimeSlice()
    {
        constexpr int sleepTimeMs = 5;

        if (abstractFifo.getNumReady() < fftSize)
        {
            return sleepTimeMs;
        }

        std::fill(fftData.begin(), fftData.end(), 0.0f);

        int start1 = 0;
        int size1 = 0;
        int start2 = 0;
        int size2 = 0;
        abstractFifo.prepareToRead(fftSize, start1, size1, start2, size2);
        if (size1 > 0)
        {
            std::memcpy(fftData.data(), fifoBuffer.data() + start1, static_cast<size_t>(size1) * sizeof(float));
        }
        if (size2 > 0)
        {
            std::memcpy(fftData.data() + size1, fifoBuffer.data() + start2, static_cast<size_t>(size2) * sizeof(float));
        }
        abstractFifo.finishedRead(size1 + size2);

        drawNextFrameOfSpectrum();

        std::array<float, scopeSize> snapshot{};
        {
            std::lock_guard<std::mutex> lock(scopeMutex);
            snapshot = scopeData;
        }

        {
            std::lock_guard<std::mutex> lock(streamerMutex);
            if (streamer != nullptr)
            {
                streamer->streamAudio(snapshot.data());
            }
        }

        return sleepTimeMs;
    }

    void SpectrumAnalyserSlicer::addStreamer(std::unique_ptr<GrpcAudioStreamer> s)
    {
        std::lock_guard<std::mutex> lock(streamerMutex);
        streamer = std::move(s);
    }

    void SpectrumAnalyserSlicer::removeAllStreamers()
    {
        std::lock_guard<std::mutex> lock(streamerMutex);
        streamer.reset();
    }

    std::array<float, SpectrumAnalyserSlicer::scopeSize> SpectrumAnalyserSlicer::getScopeData() const
    {
        std::lock_guard<std::mutex> lock(scopeMutex);
        return scopeData;
    }
} // namespace ducks
