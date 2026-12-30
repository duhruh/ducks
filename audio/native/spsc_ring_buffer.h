#pragma once

#include <algorithm>
#include <array>
#include <atomic>
#include <cstddef>
#include <type_traits>

namespace ducks::native
{
    // Lock-free single-producer, single-consumer ring buffer with power-of-2 capacity.
    template <typename T, std::size_t Capacity>
    class SpscRingBuffer final
    {
        static_assert(Capacity >= 2 && (Capacity & (Capacity - 1)) == 0,
                      "SpscRingBuffer Capacity must be a power of 2 >= 2");
        static_assert(std::is_trivially_copyable_v<T>,
                      "SpscRingBuffer element type must be trivially copyable");

    public:
        static constexpr std::size_t kCapacity = Capacity;
        static constexpr std::size_t kMask = Capacity - 1;

        SpscRingBuffer() = default;

        SpscRingBuffer(const SpscRingBuffer &) = delete;
        SpscRingBuffer &operator=(const SpscRingBuffer &) = delete;

        void reset() noexcept
        {
            readPos_.store(0, std::memory_order_relaxed);
            writePos_.store(0, std::memory_order_relaxed);
        }

        [[nodiscard]] static constexpr std::size_t capacity() noexcept
        {
            return Capacity;
        }

        [[nodiscard]] std::size_t availableToRead() const noexcept
        {
            const std::size_t w = writePos_.load(std::memory_order_acquire);
            const std::size_t r = readPos_.load(std::memory_order_acquire);
            return w - r;
        }

        [[nodiscard]] std::size_t availableToWrite() const noexcept
        {
            const std::size_t w = writePos_.load(std::memory_order_acquire);
            const std::size_t r = readPos_.load(std::memory_order_acquire);
            return Capacity - (w - r);
        }

        // Producer-only: pushes a single item. Returns false if buffer is full.
        bool push(const T &item) noexcept
        {
            const std::size_t w = writePos_.load(std::memory_order_relaxed);
            const std::size_t r = readPos_.load(std::memory_order_acquire);
            if ((w - r) >= Capacity)
            {
                return false;
            }
            buffer_[w & kMask] = item;
            writePos_.store(w + 1, std::memory_order_release);
            return true;
        }

        // Producer-only: pushes up to `count` items. Returns number pushed.
        std::size_t push(const T *items, std::size_t count) noexcept
        {
            if (items == nullptr || count == 0)
            {
                return 0;
            }
            const std::size_t w = writePos_.load(std::memory_order_relaxed);
            const std::size_t r = readPos_.load(std::memory_order_acquire);
            const std::size_t freeSpace = Capacity - (w - r);
            const std::size_t toWrite = std::min(count, freeSpace);
            for (std::size_t i = 0; i < toWrite; ++i)
            {
                buffer_[(w + i) & kMask] = items[i];
            }
            if (toWrite > 0)
            {
                writePos_.store(w + toWrite, std::memory_order_release);
            }
            return toWrite;
        }

        // Consumer-only: pops a single item. Returns false if buffer is empty.
        bool pop(T &out) noexcept
        {
            const std::size_t r = readPos_.load(std::memory_order_relaxed);
            const std::size_t w = writePos_.load(std::memory_order_acquire);
            if (r == w)
            {
                return false;
            }
            out = buffer_[r & kMask];
            readPos_.store(r + 1, std::memory_order_release);
            return true;
        }

        // Consumer-only: pops up to `count` items into `out`. Returns number popped.
        std::size_t pop(T *out, std::size_t count) noexcept
        {
            if (out == nullptr || count == 0)
            {
                return 0;
            }
            const std::size_t r = readPos_.load(std::memory_order_relaxed);
            const std::size_t w = writePos_.load(std::memory_order_acquire);
            const std::size_t avail = w - r;
            const std::size_t toRead = std::min(count, avail);
            for (std::size_t i = 0; i < toRead; ++i)
            {
                out[i] = buffer_[(r + i) & kMask];
            }
            if (toRead > 0)
            {
                readPos_.store(r + toRead, std::memory_order_release);
            }
            return toRead;
        }

        // Consumer-only: discards up to `count` oldest items. Returns number discarded.
        std::size_t discard(std::size_t count) noexcept
        {
            if (count == 0)
            {
                return 0;
            }
            const std::size_t r = readPos_.load(std::memory_order_relaxed);
            const std::size_t w = writePos_.load(std::memory_order_acquire);
            const std::size_t avail = w - r;
            const std::size_t toDiscard = std::min(count, avail);
            if (toDiscard > 0)
            {
                readPos_.store(r + toDiscard, std::memory_order_release);
            }
            return toDiscard;
        }

    private:
        std::array<T, Capacity> buffer_{};
        alignas(64) std::atomic<std::size_t> readPos_{0};
        alignas(64) std::atomic<std::size_t> writePos_{0};
    };
} // namespace ducks::native
