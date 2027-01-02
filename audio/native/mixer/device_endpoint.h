#pragma once

#include <atomic>
#include <functional>
#include <memory>
#include <optional>
#include <string>
#include <string_view>
#include <vector>

#include "audio/native/mixer/stereo_ring_buffer.h"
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

    // Single shared full-duplex PortAudio ASIO master stream (analogous to
    // Voicemeeter's A1 ASIO master). Because Windows ASIO drivers allow only one
    // open handle per hardware interface, MixerEngine opens one
    // SharedAsioDuplexEndpoint per ASIO driver name and fans its input channels
    // out to every attached Mixer input strip while summing every attached Mixer
    // output bus back into the same ASIO stream's output channels.
    class SharedAsioDuplexEndpoint final
    {
    public:
        // Optional master-clock callback invoked synchronously inside the real-time
        // ASIO callback after hardware inputs have been pushed to inputRings and
        // immediately before hardware outputs are popped from outputRings.
        // Driving MixerEngine directly from this callback eliminates clock drift and
        // ring-buffer underruns completely.
        using RenderClockCallback = std::function<void(int numFrames, double sampleRate)>;

        SharedAsioDuplexEndpoint() = default;
        ~SharedAsioDuplexEndpoint();

        SharedAsioDuplexEndpoint(const SharedAsioDuplexEndpoint &) = delete;
        SharedAsioDuplexEndpoint &operator=(const SharedAsioDuplexEndpoint &) = delete;

        bool open(std::string_view deviceName,
                  double mixerSampleRate,
                  std::string *errorOut = nullptr,
                  int preferredBufferSize = 0);
        void close();

        // Lock-free update of attached strip input rings and bus output rings
        // without closing or glitching the open ASIO stream.
        void setAttachments(std::vector<std::shared_ptr<ducks::StereoRingBuffer>> inputRings,
                            std::vector<std::shared_ptr<ducks::StereoRingBuffer>> outputRings);

        // Lock-free update of the synchronous ASIO master-clock render callback.
        void setRenderClockCallback(RenderClockCallback cb);

        // Updates the target mixer sample rate used for input ring writes.
        void setMixerSampleRate(double rate) noexcept
        {
            mixerSampleRate_.store(rate > 0.0 ? rate : 48000.0, std::memory_order_release);
        }

        [[nodiscard]] bool isOpen() const noexcept { return open_.load(std::memory_order_acquire); }
        [[nodiscard]] double actualSampleRate() const noexcept
        {
            return actualSampleRate_.load(std::memory_order_acquire);
        }
        [[nodiscard]] int actualBlockSize() const noexcept
        {
            return actualBlockSize_.load(std::memory_order_acquire);
        }
        [[nodiscard]] int inputChannelCount() const noexcept { return inputChannels_; }
        [[nodiscard]] int outputChannelCount() const noexcept { return outputChannels_; }
        [[nodiscard]] const std::string &deviceName() const noexcept { return deviceName_; }

        // Direct audio block entry point used by streamCallback and unit tests.
        void processBlock(const float *const *inputs,
                          int numInputChannels,
                          float *const *outputs,
                          int numOutputChannels,
                          int numFrames);

    private:
        static constexpr std::size_t kScratchFrames = 8192;

        struct AttachmentSnapshot
        {
            std::vector<std::shared_ptr<ducks::StereoRingBuffer>> inputRings;
            std::vector<std::shared_ptr<ducks::StereoRingBuffer>> outputRings;
        };

        struct SpinLock
        {
            std::atomic_flag flag = ATOMIC_FLAG_INIT;

            void lock() noexcept
            {
                while (flag.test_and_set(std::memory_order_acquire))
                {
                }
            }

            void unlock() noexcept
            {
                flag.clear(std::memory_order_release);
            }
        };

        static int streamCallback(const void *inputBuffer,
                                  void *outputBuffer,
                                  unsigned long framesPerBuffer,
                                  const PaStreamCallbackTimeInfo *timeInfo,
                                  PaStreamCallbackFlags statusFlags,
                                  void *userData);

        std::optional<PortAudioLease> paLease_;
        PaStream *stream_ = nullptr;
        std::string deviceName_;
        int inputChannels_ = 0;
        int outputChannels_ = 0;
        std::atomic<double> mixerSampleRate_{48000.0};
        std::atomic<double> actualSampleRate_{48000.0};
        std::atomic<int> actualBlockSize_{256};
        std::atomic<bool> open_{false};

        mutable SpinLock attachLock_;
        std::shared_ptr<const AttachmentSnapshot> attachments_;
        std::shared_ptr<const RenderClockCallback> renderClockCallback_;

        std::vector<float> leftScratch_;
        std::vector<float> rightScratch_;
        std::vector<float> mixLeft_;
        std::vector<float> mixRight_;
    };
} // namespace ducks::native
