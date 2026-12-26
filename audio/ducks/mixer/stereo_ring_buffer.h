#pragma once

#include <algorithm>
#include <array>
#include <atomic>
#include <cstddef>
#include <cstdint>

namespace ducks
{
    // Lock-free single-producer, single-consumer stereo ring buffer with linear
    // resampling and gentle adaptive clock-drift compensation.
    class StereoRingBuffer final
    {
    public:
        static constexpr std::size_t kCapacity = 16384; // power of 2
        static constexpr std::size_t kMask = kCapacity - 1;
        static constexpr std::size_t kTargetFill = 1024;
        static constexpr std::size_t kMaxFill = 8192;
        static constexpr int kFadeOutFrames = 32;

        StereoRingBuffer() = default;

        void reset() noexcept
        {
            readPos_.store(0, std::memory_order_relaxed);
            writePos_.store(0, std::memory_order_relaxed);
            fracPos_ = 0.0;
            lastPopL_ = 0.0f;
            lastPopR_ = 0.0f;
        }

        [[nodiscard]] std::size_t availableToRead() const noexcept
        {
            const std::size_t w = writePos_.load(std::memory_order_acquire);
            const std::size_t r = readPos_.load(std::memory_order_relaxed);
            return w - r;
        }

        [[nodiscard]] std::size_t availableToWrite() const noexcept
        {
            const std::size_t r = readPos_.load(std::memory_order_acquire);
            const std::size_t w = writePos_.load(std::memory_order_relaxed);
            return kCapacity - (w - r);
        }

        // Producer-only: pushes `numFrames` of stereo (or mono when right == nullptr)
        // audio, resampling from sourceSampleRate to targetSampleRate with adaptive
        // drift compensation. Returns number of output frames written.
        int pushResampled(const float *left,
                          const float *right,
                          int numFrames,
                          double sourceSampleRate,
                          double targetSampleRate) noexcept
        {
            if (left == nullptr || numFrames <= 0)
            {
                return 0;
            }
            if (sourceSampleRate <= 0.0)
            {
                sourceSampleRate = targetSampleRate > 0.0 ? targetSampleRate : 48000.0;
            }
            if (targetSampleRate <= 0.0)
            {
                targetSampleRate = sourceSampleRate;
            }

            std::size_t w = writePos_.load(std::memory_order_relaxed);
            const std::size_t r = readPos_.load(std::memory_order_acquire);
            std::size_t fill = w - r;

            // Adaptive drift compensation ratio nudge (only when stream has buffered audio)
            const bool applyLowFillNudge = fill > 0 && fill < static_cast<std::size_t>(kTargetFill * 0.4) && numFrames >= 256;
            const bool applyHighFillNudge = fill > static_cast<std::size_t>(kTargetFill * 2.5);
            double ratio = sourceSampleRate / targetSampleRate;
            if (applyHighFillNudge)
            {
                ratio *= 1.0015;
            }
            else if (applyLowFillNudge)
            {
                ratio *= 0.9985;
            }

            // Fast exact-rate path when rates match and no drift nudge is needed
            if (sourceSampleRate == targetSampleRate && !applyLowFillNudge && !applyHighFillNudge)
            {
                fracPos_ = 0.0;
                const std::size_t capAvail = (fill < kMaxFill) ? (kMaxFill - fill) : 0;
                const std::size_t toWrite = std::min(static_cast<std::size_t>(numFrames), capAvail);
                for (std::size_t i = 0; i < toWrite; ++i)
                {
                    const std::size_t idx = (w + i) & kMask;
                    left_[idx] = left[i];
                    right_[idx] = right != nullptr ? right[i] : left[i];
                }
                writePos_.store(w + toWrite, std::memory_order_release);
                return static_cast<int>(toWrite);
            }

            int written = 0;
            double pos = fracPos_;
            const double maxPos = static_cast<double>(numFrames);

            while (pos < maxPos)
            {
                if (fill >= kMaxFill || (kCapacity - fill) == 0)
                {
                    // Drop remaining excess input to keep latency bounded.
                    fracPos_ = 0.0;
                    break;
                }

                const int i0 = static_cast<int>(pos);
                const int i1 = std::min(i0 + 1, numFrames - 1);
                const float frac = static_cast<float>(pos - static_cast<double>(i0));

                const float l0 = left[i0];
                const float l1 = left[i1];
                const float r0 = right != nullptr ? right[i0] : l0;
                const float r1 = right != nullptr ? right[i1] : l1;

                const std::size_t idx = w & kMask;
                left_[idx] = l0 + (l1 - l0) * frac;
                right_[idx] = r0 + (r1 - r0) * frac;

                ++w;
                ++fill;
                ++written;
                pos += ratio;
            }

            if (pos >= maxPos)
            {
                fracPos_ = pos - maxPos;
            }
            writePos_.store(w, std::memory_order_release);
            return written;
        }

        // Consumer-only: pops up to `numFrames` into `left`/`right`. On underrun,
        // fades the last sample smoothly to zero over up to kFadeOutFrames to avoid clicks.
        // Returns number of real frames read from the buffer.
        int pop(float *left, float *right, int numFrames) noexcept
        {
            if (left == nullptr || right == nullptr || numFrames <= 0)
            {
                return 0;
            }

            const std::size_t r = readPos_.load(std::memory_order_relaxed);
            const std::size_t w = writePos_.load(std::memory_order_acquire);
            const std::size_t avail = w - r;
            const std::size_t toRead = std::min(static_cast<std::size_t>(numFrames), avail);

            for (std::size_t i = 0; i < toRead; ++i)
            {
                const std::size_t idx = (r + i) & kMask;
                left[i] = left_[idx];
                right[i] = right_[idx];
            }

            if (toRead > 0)
            {
                lastPopL_ = left[toRead - 1];
                lastPopR_ = right[toRead - 1];
                readPos_.store(r + toRead, std::memory_order_release);
            }

            const int missing = numFrames - static_cast<int>(toRead);
            if (missing > 0)
            {
                const int offset = static_cast<int>(toRead);
                for (int i = 0; i < missing; ++i)
                {
                    if (i < kFadeOutFrames && (lastPopL_ != 0.0f || lastPopR_ != 0.0f))
                    {
                        const float gain = 1.0f - static_cast<float>(i + 1) / static_cast<float>(kFadeOutFrames);
                        left[offset + i] = lastPopL_ * gain;
                        right[offset + i] = lastPopR_ * gain;
                    }
                    else
                    {
                        left[offset + i] = 0.0f;
                        right[offset + i] = 0.0f;
                    }
                }
                lastPopL_ = 0.0f;
                lastPopR_ = 0.0f;
            }

            return static_cast<int>(toRead);
        }

    private:
        std::array<float, kCapacity> left_{};
        std::array<float, kCapacity> right_{};
        std::atomic<std::size_t> readPos_{0};
        std::atomic<std::size_t> writePos_{0};

        // Producer-owned
        double fracPos_ = 0.0;

        // Consumer-owned
        float lastPopL_ = 0.0f;
        float lastPopR_ = 0.0f;
    };
} // namespace ducks
