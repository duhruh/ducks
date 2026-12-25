#include "spectrum_analyser_slicer.h"

#include <algorithm>
#include <cmath>
#include <cstring>

namespace ducks
{
    SpectrumAnalyserSlicer::SpectrumAnalyserSlicer()
        : forwardFFT(fftOrder),
          window(fftSize, juce::dsp::WindowingFunction<float>::hann)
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

        // Compensate for Hann coherent gain (~0.5) and one-sided real FFT factor (0.5)
        constexpr float normScale = 1.0f / (static_cast<float>(fftSize) * 0.25f);

        std::array<float, scopeSize> localScope{};
        localScope[0] = 0.0f; // Suppress DC offset
        for (int i = 1; i < scopeSize; ++i)
        {
            const float magnitude = fftData[static_cast<size_t>(i)] * normScale;
            const float db = juce::Decibels::gainToDecibels(magnitude, kMinDb);
            localScope[static_cast<size_t>(i)] = juce::jmap(juce::jlimit(kMinDb, kMaxDb, db), kMinDb, kMaxDb, 0.0f, 1.0f);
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

        const int required = hasInitialFrame ? hopSize : fftSize;
        int numReady = abstractFifo.getNumReady();
        if (numReady < required)
        {
            return sleepTimeMs;
        }

        // Discard excess oldest samples if consumer fell behind so display stays synced to live audio.
        if (numReady > fftSize * 2)
        {
            const int toDiscard = numReady - fftSize;
            int dStart1 = 0;
            int dSize1 = 0;
            int dStart2 = 0;
            int dSize2 = 0;
            abstractFifo.prepareToRead(toDiscard, dStart1, dSize1, dStart2, dSize2);
            abstractFifo.finishedRead(dSize1 + dSize2);
            hasInitialFrame = false;
        }

        const int readCount = hasInitialFrame ? hopSize : fftSize;
        int start1 = 0;
        int size1 = 0;
        int start2 = 0;
        int size2 = 0;
        abstractFifo.prepareToRead(readCount, start1, size1, start2, size2);
        if (size1 + size2 < readCount)
        {
            abstractFifo.finishedRead(0);
            return sleepTimeMs;
        }

        float *dest = analysisWindow.data();
        if (hasInitialFrame)
        {
            std::memmove(analysisWindow.data(),
                         analysisWindow.data() + hopSize,
                         static_cast<size_t>(fftSize - hopSize) * sizeof(float));
            dest = analysisWindow.data() + (fftSize - hopSize);
        }

        if (size1 > 0)
        {
            std::memcpy(dest, fifoBuffer.data() + start1, static_cast<size_t>(size1) * sizeof(float));
        }
        if (size2 > 0)
        {
            std::memcpy(dest + size1, fifoBuffer.data() + start2, static_cast<size_t>(size2) * sizeof(float));
        }
        abstractFifo.finishedRead(size1 + size2);
        hasInitialFrame = true;

        std::fill(fftData.begin(), fftData.end(), 0.0f);
        std::memcpy(fftData.data(), analysisWindow.data(), static_cast<size_t>(fftSize) * sizeof(float));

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
