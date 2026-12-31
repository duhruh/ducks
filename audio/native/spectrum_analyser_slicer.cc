#include "audio/native/spectrum_analyser_slicer.h"

#include <algorithm>
#include <cmath>
#include <cstddef>
#include <cstring>

#include <pocketfft_hdronly.h>

#include "audio/native/types.h"

namespace ducks::native
{
    namespace
    {
        constexpr double kTwoPi = 6.28318530717958647692;
    } // namespace

    SpectrumAnalyserSlicer::SpectrumAnalyserSlicer()
    {
        for (int i = 0; i < fftSize; ++i)
        {
            const double phase = kTwoPi * static_cast<double>(i) / static_cast<double>(fftSize - 1);
            hannWindow_[static_cast<std::size_t>(i)] = static_cast<float>(0.5 * (1.0 - std::cos(phase)));
        }
    }

    SpectrumAnalyserSlicer::~SpectrumAnalyserSlicer()
    {
        removeAllStreamers();
    }

    void SpectrumAnalyserSlicer::drawNextFrameOfSpectrum()
    {
        for (int i = 0; i < fftSize; ++i)
        {
            const auto idx = static_cast<std::size_t>(i);
            fftInput_[idx] *= hannWindow_[idx];
        }

        const pocketfft::shape_t shape{static_cast<std::size_t>(fftSize)};
        const pocketfft::stride_t strideIn{static_cast<std::ptrdiff_t>(sizeof(float))};
        const pocketfft::stride_t strideOut{static_cast<std::ptrdiff_t>(sizeof(std::complex<float>))};

        pocketfft::r2c(shape, strideIn, strideOut, std::size_t{0}, pocketfft::FORWARD,
                       fftInput_.data(), fftOutput_.data(), 1.0f);

        // Compensate for Hann coherent gain (~0.5) and one-sided real FFT factor (0.5)
        constexpr float normScale = 1.0f / (static_cast<float>(fftSize) * 0.25f);

        std::array<float, scopeSize> localScope{};
        localScope[0] = 0.0f; // Suppress DC offset
        for (int i = 1; i < scopeSize; ++i)
        {
            const auto idx = static_cast<std::size_t>(i);
            const float magnitude = std::abs(fftOutput_[idx]) * normScale;
            const float db = gainToDb(magnitude, kMinDb);
            localScope[idx] = mapRange(std::clamp(db, kMinDb, kMaxDb), kMinDb, kMaxDb, 0.0f, 1.0f);
        }

        {
            std::lock_guard<std::mutex> lock(scopeMutex_);
            scopeData_ = localScope;
        }
    }

    void SpectrumAnalyserSlicer::pushNextSampleIntoFifo(float sample) noexcept
    {
        fifo_.push(sample);
    }

    bool SpectrumAnalyserSlicer::processAvailableFrames()
    {
        const std::size_t required = static_cast<std::size_t>(hasInitialFrame_ ? hopSize : fftSize);
        std::size_t numReady = fifo_.availableToRead();
        if (numReady < required)
        {
            return false;
        }

        // Discard excess oldest samples if consumer fell behind so display stays synced to live audio.
        if (numReady > static_cast<std::size_t>(fftSize * 2))
        {
            const std::size_t toDiscard = numReady - static_cast<std::size_t>(fftSize);
            fifo_.discard(toDiscard);
            hasInitialFrame_ = false;
        }

        const std::size_t readCount = static_cast<std::size_t>(hasInitialFrame_ ? hopSize : fftSize);
        if (fifo_.availableToRead() < readCount)
        {
            return false;
        }

        float *dest = analysisWindow_.data();
        if (hasInitialFrame_)
        {
            std::memmove(analysisWindow_.data(),
                         analysisWindow_.data() + hopSize,
                         static_cast<std::size_t>(fftSize - hopSize) * sizeof(float));
            dest = analysisWindow_.data() + (fftSize - hopSize);
        }

        const std::size_t popped = fifo_.pop(dest, readCount);
        if (popped < readCount)
        {
            return false;
        }
        hasInitialFrame_ = true;

        std::memcpy(fftInput_.data(), analysisWindow_.data(), static_cast<std::size_t>(fftSize) * sizeof(float));
        drawNextFrameOfSpectrum();

        std::array<float, scopeSize> snapshot{};
        {
            std::lock_guard<std::mutex> lock(scopeMutex_);
            snapshot = scopeData_;
        }

        {
            std::lock_guard<std::mutex> lock(streamerMutex_);
            for (auto &entry : streamers_)
            {
                if (entry.streamer != nullptr)
                {
                    entry.streamer->streamAudio(snapshot.data());
                }
            }
        }

        return true;
    }

    int SpectrumAnalyserSlicer::useTimeSlice()
    {
        constexpr int kPollIntervalMs = 5;
        processAvailableFrames();
        return kPollIntervalMs;
    }

    void SpectrumAnalyserSlicer::addStreamer(std::unique_ptr<ducks::GrpcAudioStreamer> s)
    {
        (void)addStreamerWithToken(std::move(s));
    }

    uint64_t SpectrumAnalyserSlicer::addStreamerWithToken(std::unique_ptr<ducks::GrpcAudioStreamer> s)
    {
        std::lock_guard<std::mutex> lock(streamerMutex_);
        const uint64_t token = nextStreamerToken_++;
        if (s != nullptr)
        {
            streamers_.push_back(StreamerEntry{token, std::move(s)});
        }
        return token;
    }

    void SpectrumAnalyserSlicer::removeStreamer(uint64_t token)
    {
        std::lock_guard<std::mutex> lock(streamerMutex_);
        streamers_.erase(
            std::remove_if(streamers_.begin(), streamers_.end(), [token](const StreamerEntry &e) {
                return e.token == token;
            }),
            streamers_.end());
    }

    void SpectrumAnalyserSlicer::removeAllStreamers()
    {
        std::lock_guard<std::mutex> lock(streamerMutex_);
        streamers_.clear();
    }

    std::array<float, SpectrumAnalyserSlicer::scopeSize> SpectrumAnalyserSlicer::getScopeData() const
    {
        std::lock_guard<std::mutex> lock(scopeMutex_);
        return scopeData_;
    }
} // namespace ducks::native
