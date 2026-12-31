#pragma once

#include <array>
#include <atomic>
#include <chrono>
#include <condition_variable>
#include <cstddef>
#include <deque>
#include <functional>
#include <memory>
#include <mutex>
#include <optional>
#include <string>
#include <string_view>
#include <utility>
#include <vector>

#include "audio/native/portaudio_runtime.h"
#include "audio/native/types.h"

namespace ducks
{
    class StereoRingBuffer;
} // namespace ducks

namespace ducks::native
{
    struct MidiPortStatus
    {
        std::string id;
        std::string name;
        bool opened = false;
        std::string error;
    };

    struct RawMidiPacket
    {
        std::string deviceName;
        std::array<uint8_t, 3> data{};
        int size = 0;
    };

    // RAII session that monitors all available OS MIDI input ports (WinMM on Windows)
    // and queues incoming short messages for streaming to the UI via gRPC.
    class MidiMonitorSession final
    {
    public:
        MidiMonitorSession();
        ~MidiMonitorSession();

        MidiMonitorSession(const MidiMonitorSession &) = delete;
        MidiMonitorSession &operator=(const MidiMonitorSession &) = delete;

        bool refreshPorts();
        [[nodiscard]] std::vector<MidiPortStatus> portStatuses() const;
        bool waitAndDrain(std::vector<RawMidiPacket> &out, std::chrono::milliseconds timeout);
        void stop();

    private:
        struct Impl;
        std::unique_ptr<Impl> impl_;
    };

    class AudioDeviceController final
    {
    public:
        static constexpr double kDefaultSampleRate = 48000.0;
        static constexpr int kDefaultBufferSize = 512;

        using AudioCallback = std::function<void(const float *const *inputs,
                                                 int numInputChannels,
                                                 float *const *outputs,
                                                 int numOutputChannels,
                                                 int numFrames,
                                                 const MidiBuffer &midi)>;

        using DeviceChangedCallback = std::function<void(double sampleRate, int bufferSize)>;

        AudioDeviceController();
        ~AudioDeviceController();

        AudioDeviceController(const AudioDeviceController &) = delete;
        AudioDeviceController &operator=(const AudioDeviceController &) = delete;
        AudioDeviceController(AudioDeviceController &&) = delete;
        AudioDeviceController &operator=(AudioDeviceController &&) = delete;

        [[nodiscard]] bool isInitialised() const noexcept;

        std::string initialiseDefaultDevices(int inputChannels, int outputChannels);
        [[nodiscard]] std::vector<DeviceType> listAudioDevices(std::string_view typeFilter = {}) const;
        std::string setAudioDevice(std::string_view type,
                                   std::string_view input,
                                   std::string_view output,
                                   double requestedSampleRate = 0.0,
                                   int requestedBufferSize = 0);
        [[nodiscard]] std::optional<CurrentDeviceInfo> currentAudioDeviceInfo() const;
        [[nodiscard]] std::pair<double, int> audioSetupOrDefault() const;

        void setAudioCallback(AudioCallback callback);
        void clearAudioCallback();
        void setDeviceChangedCallback(DeviceChangedCallback callback);

        // Temporarily closes active PortAudio streams (preserving configured device info)
        // so Studio Mixer can exclusively own a shared full-duplex ASIO driver.
        void suspendStreams();
        std::string resumeStreams();
        [[nodiscard]] bool isSuspended() const noexcept;

        // Re-probes PortAudio host APIs (WASAPI / ASIO) when no other endpoints hold a lease.
        bool refreshDevices();

        void setupDefaultMidiDevices();
        void addMidiDevice(std::string_view deviceId);
        void toggleMidiDevice(std::string_view deviceId, bool enabled);
        [[nodiscard]] std::size_t openMidiDeviceCount() const;
        [[nodiscard]] static std::vector<MidiDeviceInfo> listMidiDevices();

        void shutdown();

    private:
        struct MidiState;

        static constexpr std::size_t kMidiQueueCapacity = 1024;
        static constexpr std::size_t kMaxMidiDrainPerBlock = 256;
        static constexpr std::size_t kBridgeScratchFrames = 8192;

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

        void closeStreamsLocked();
        std::string openDevicesLocked(const ResolvedDeviceType &resolved,
                                      PaHostApiIndex hostApiIdx,
                                      PaDeviceIndex inputDevice,
                                      PaDeviceIndex outputDevice,
                                      double requestedSampleRate = 0.0,
                                      int requestedBufferSize = 0);
        bool openSingleStreamLocked(const ResolvedDeviceType &resolved,
                                    PaDeviceIndex inputDevice,
                                    int inputChannels,
                                    PaDeviceIndex outputDevice,
                                    int outputChannels,
                                    double sampleRate,
                                    std::string *errorOut,
                                    int requestedBufferSize = 0);
        bool openBridgeStreamsLocked(const ResolvedDeviceType &resolved,
                                     PaDeviceIndex inputDevice,
                                     int inputChannels,
                                     PaDeviceIndex outputDevice,
                                     int outputChannels,
                                     std::string *errorOut);
        void notifyDeviceChanged(double sampleRate, int bufferSize);

        void pushMidiEvent(const MidiEvent &event) noexcept;
        void drainMidiEvents(MidiBuffer &dst) noexcept;

        static int duplexStreamCallback(const void *inputBuffer,
                                        void *outputBuffer,
                                        unsigned long framesPerBuffer,
                                        const PaStreamCallbackTimeInfo *timeInfo,
                                        PaStreamCallbackFlags statusFlags,
                                        void *userData);
        static int bridgeInputCallback(const void *inputBuffer,
                                       void *outputBuffer,
                                       unsigned long framesPerBuffer,
                                       const PaStreamCallbackTimeInfo *timeInfo,
                                       PaStreamCallbackFlags statusFlags,
                                       void *userData);
        static int bridgeOutputCallback(const void *inputBuffer,
                                        void *outputBuffer,
                                        unsigned long framesPerBuffer,
                                        const PaStreamCallbackTimeInfo *timeInfo,
                                        PaStreamCallbackFlags statusFlags,
                                        void *userData);

        mutable std::mutex mutex_;
        PortAudioLease paLease_;
        std::atomic<bool> initialised_{false};

        int requestedInputChannels_ = 2;
        int requestedOutputChannels_ = 2;

        PaStream *mainStream_ = nullptr;
        PaStream *bridgeInputStream_ = nullptr;
        bool bridgeMode_ = false;

        std::unique_ptr<ducks::StereoRingBuffer> bridgeRingBuffer_;
        std::vector<float> bridgeLeft_;
        std::vector<float> bridgeRight_;
        double bridgeInputSampleRate_ = kDefaultSampleRate;

        int activeInputChannels_ = 0;
        int activeOutputChannels_ = 0;
        double actualSampleRate_ = kDefaultSampleRate;
        int actualBufferSize_ = kDefaultBufferSize;

        std::string currentType_;
        std::string currentInputName_;
        std::string currentOutputName_;
        std::vector<double> currentSampleRates_;
        std::vector<int> currentBufferSizes_;
        bool streamOpen_ = false;
        bool suspended_ = false;

        mutable SpinLock callbackLock_;
        std::shared_ptr<const AudioCallback> audioCallback_;
        DeviceChangedCallback deviceChangedCallback_;

        SpinLock midiQueueLock_;
        std::array<MidiEvent, kMidiQueueCapacity> midiQueue_{};
        std::size_t midiReadIdx_ = 0;
        std::size_t midiWriteIdx_ = 0;
        std::size_t midiCount_ = 0;
        MidiBuffer callbackMidiBuffer_;

        std::unique_ptr<MidiState> midiState_;
    };

    using DeviceController = AudioDeviceController;
} // namespace ducks::native
