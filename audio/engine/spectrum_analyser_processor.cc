#include "audio/engine/spectrum_analyser_processor.h"

#include <chrono>

namespace ducks::native
{
    SpectrumAnalyserProcessor::SpectrumAnalyserProcessor(std::shared_ptr<SpectrumAnalyserSlicer> externalSlicer)
        : slicer_(externalSlicer != nullptr ? std::move(externalSlicer) : std::make_shared<SpectrumAnalyserSlicer>()),
          ownsSlicer_(externalSlicer == nullptr)
    {
        if (ownsSlicer_)
        {
            renderThread_ = std::thread([this]() { renderLoop(); });
        }
    }

    SpectrumAnalyserProcessor::~SpectrumAnalyserProcessor()
    {
        if (ownsSlicer_)
        {
            stopRequested_.store(true, std::memory_order_release);
            sleepCv_.notify_all();
            if (renderThread_.joinable())
            {
                renderThread_.join();
            }
            if (slicer_ != nullptr)
            {
                slicer_->removeAllStreamers();
            }
        }
    }

    void SpectrumAnalyserProcessor::renderLoop()
    {
        std::unique_lock<std::mutex> lock(sleepMutex_);
        while (!stopRequested_.load(std::memory_order_acquire))
        {
            lock.unlock();
            if (slicer_ != nullptr)
            {
                slicer_->processAvailableFrames();
            }
            lock.lock();
            sleepCv_.wait_for(lock, std::chrono::milliseconds(5), [this]() {
                return stopRequested_.load(std::memory_order_acquire);
            });
        }
    }

    void SpectrumAnalyserProcessor::prepare(double, int) {}
    void SpectrumAnalyserProcessor::release() {}

    void SpectrumAnalyserProcessor::process(AudioBuffer &audio, MidiBuffer &)
    {
        const int numChannels = audio.getNumChannels();
        const int numSamples = audio.getNumSamples();
        if (numChannels <= 0 || numSamples <= 0 || slicer_ == nullptr)
        {
            return;
        }

        if (numChannels == 1)
        {
            const float *channelData = audio.getReadPointer(0);
            for (int i = 0; i < numSamples; ++i)
            {
                slicer_->pushNextSampleIntoFifo(channelData[i]);
            }
            return;
        }

        const float *const *channels = audio.getArrayOfReadPointers();
        const float inv = 1.0f / static_cast<float>(numChannels);
        for (int i = 0; i < numSamples; ++i)
        {
            float sum = 0.0f;
            for (int ch = 0; ch < numChannels; ++ch)
            {
                sum += channels[ch][i];
            }
            slicer_->pushNextSampleIntoFifo(sum * inv);
        }
    }

    std::shared_ptr<SpectrumAnalyserSlicer> SpectrumAnalyserProcessor::getSlicer() const
    {
        return slicer_;
    }
} // namespace ducks::native
