#pragma once

#include <atomic>
#include <memory>
#include <string>
#include <string_view>

#include <juce_audio_devices/juce_audio_devices.h>

#include "stereo_ring_buffer.h"

namespace ducks
{
    // Wraps a dedicated JUCE AudioDeviceManager capturing stereo input from a
    // single hardware/virtual input device into a lock-free StereoRingBuffer.
    class DeviceInputEndpoint final : public juce::AudioIODeviceCallback
    {
    public:
        DeviceInputEndpoint() = default;
        ~DeviceInputEndpoint() override;

        DeviceInputEndpoint(const DeviceInputEndpoint &) = delete;
        DeviceInputEndpoint &operator=(const DeviceInputEndpoint &) = delete;

        bool open(std::string_view deviceType,
                  std::string_view deviceName,
                  double targetSampleRate,
                  std::shared_ptr<StereoRingBuffer> ringBuffer,
                  std::string *errorOut = nullptr);
        void close();

        [[nodiscard]] bool isOpen() const noexcept { return open_.load(std::memory_order_acquire); }
        [[nodiscard]] double actualSampleRate() const noexcept
        {
            return actualSampleRate_.load(std::memory_order_acquire);
        }

        void audioDeviceAboutToStart(juce::AudioIODevice *device) override;
        void audioDeviceStopped() override;
        void audioDeviceIOCallbackWithContext(const float *const *inputChannelData,
                                              int numInputChannels,
                                              float *const *outputChannelData,
                                              int numOutputChannels,
                                              int numSamples,
                                              const juce::AudioIODeviceCallbackContext &context) override;

    private:
        std::unique_ptr<juce::AudioDeviceManager> deviceManager_;
        std::shared_ptr<StereoRingBuffer> ringBuffer_;
        std::atomic<double> actualSampleRate_{48000.0};
        double targetSampleRate_ = 48000.0;
        std::atomic<bool> open_{false};
    };

    // Wraps a dedicated JUCE AudioDeviceManager playing stereo output from a
    // lock-free StereoRingBuffer to a single hardware/virtual output device.
    class DeviceOutputEndpoint final : public juce::AudioIODeviceCallback
    {
    public:
        DeviceOutputEndpoint() = default;
        ~DeviceOutputEndpoint() override;

        DeviceOutputEndpoint(const DeviceOutputEndpoint &) = delete;
        DeviceOutputEndpoint &operator=(const DeviceOutputEndpoint &) = delete;

        bool open(std::string_view deviceType,
                  std::string_view deviceName,
                  std::shared_ptr<StereoRingBuffer> ringBuffer,
                  std::string *errorOut = nullptr);
        void close();

        [[nodiscard]] bool isOpen() const noexcept { return open_.load(std::memory_order_acquire); }
        [[nodiscard]] double actualSampleRate() const noexcept
        {
            return actualSampleRate_.load(std::memory_order_acquire);
        }

        void audioDeviceAboutToStart(juce::AudioIODevice *device) override;
        void audioDeviceStopped() override;
        void audioDeviceIOCallbackWithContext(const float *const *inputChannelData,
                                              int numInputChannels,
                                              float *const *outputChannelData,
                                              int numOutputChannels,
                                              int numSamples,
                                              const juce::AudioIODeviceCallbackContext &context) override;

    private:
        std::unique_ptr<juce::AudioDeviceManager> deviceManager_;
        std::shared_ptr<StereoRingBuffer> ringBuffer_;
        std::atomic<double> actualSampleRate_{48000.0};
        std::atomic<bool> open_{false};
        std::vector<float> leftScratch_;
        std::vector<float> rightScratch_;
    };
} // namespace ducks
