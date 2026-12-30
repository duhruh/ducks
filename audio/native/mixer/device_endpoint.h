#pragma once

#include <atomic>
#include <memory>
#include <optional>
#include <string>
#include <string_view>
#include <vector>

#include "audio/ducks/mixer/stereo_ring_buffer.h"
#include "audio/native/portaudio_runtime.h"

namespace ducks::native
{
    // Wraps a dedicated PortAudio stream capturing stereo input from a
    // single hardware/virtual input device into a lock-free StereoRingBuffer.
    class DeviceInputEndpoint final
    {
    public:
        DeviceInputEndpoint() = default;
        ~DeviceInputEndpoint();

        DeviceInputEndpoint(const DeviceInputEndpoint &) = delete;
        DeviceInputEndpoint &operator=(const DeviceInputEndpoint &) = delete;

        bool open(std::string_view deviceType,
                  std::string_view deviceName,
                  double targetSampleRate,
                  std::shared_ptr<ducks::StereoRingBuffer> ringBuffer,
                  std::string *errorOut = nullptr);
        void close();

        [[nodiscard]] bool isOpen() const noexcept { return open_.load(std::memory_order_acquire); }
        [[nodiscard]] double actualSampleRate() const noexcept
        {
            return actualSampleRate_.load(std::memory_order_acquire);
        }

    private:
        static int streamCallback(const void *inputBuffer,
                                  void *outputBuffer,
                                  unsigned long framesPerBuffer,
                                  const PaStreamCallbackTimeInfo *timeInfo,
                                  PaStreamCallbackFlags statusFlags,
                                  void *userData);

        std::optional<PortAudioLease> paLease_;
        PaStream *stream_ = nullptr;
        std::shared_ptr<ducks::StereoRingBuffer> ringBuffer_;
        int inputChannels_ = 0;
        int outputChannels_ = 0;
        std::atomic<double> actualSampleRate_{48000.0};
        double targetSampleRate_ = 48000.0;
        std::atomic<bool> open_{false};
    };

    // Wraps a dedicated PortAudio stream playing stereo output from a
    // lock-free StereoRingBuffer to a single hardware/virtual output device.
    class DeviceOutputEndpoint final
    {
    public:
        DeviceOutputEndpoint() = default;
        ~DeviceOutputEndpoint();

        DeviceOutputEndpoint(const DeviceOutputEndpoint &) = delete;
        DeviceOutputEndpoint &operator=(const DeviceOutputEndpoint &) = delete;

        bool open(std::string_view deviceType,
                  std::string_view deviceName,
                  std::shared_ptr<ducks::StereoRingBuffer> ringBuffer,
                  std::string *errorOut = nullptr);
        void close();

        [[nodiscard]] bool isOpen() const noexcept { return open_.load(std::memory_order_acquire); }
        [[nodiscard]] double actualSampleRate() const noexcept
        {
            return actualSampleRate_.load(std::memory_order_acquire);
        }

    private:
        static constexpr std::size_t kScratchFrames = 8192;

        static int streamCallback(const void *inputBuffer,
                                  void *outputBuffer,
                                  unsigned long framesPerBuffer,
                                  const PaStreamCallbackTimeInfo *timeInfo,
                                  PaStreamCallbackFlags statusFlags,
                                  void *userData);

        std::optional<PortAudioLease> paLease_;
        PaStream *stream_ = nullptr;
        std::shared_ptr<ducks::StereoRingBuffer> ringBuffer_;
        int outputChannels_ = 0;
        std::atomic<double> actualSampleRate_{48000.0};
        std::atomic<bool> open_{false};
        std::vector<float> leftScratch_;
        std::vector<float> rightScratch_;
    };
} // namespace ducks::native
