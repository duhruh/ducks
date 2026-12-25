#pragma once

#include <memory>
#include <optional>
#include <string>
#include <string_view>
#include <utility>
#include <vector>

#include <juce_audio_devices/juce_audio_devices.h>
#include <juce_core/juce_core.h>

namespace ducks
{
    struct Device
    {
        juce::String name;
        int defaultBufferSize = 0;
        juce::StringArray inputChannelNames;
        juce::StringArray outputChannelNames;
        juce::Array<double> availableSampleRate;
        juce::Array<int> availableBufferSizes;
    };

    struct DeviceType
    {
        juce::String name;
        bool hasSeparateInputsAndOutputs = false;
        std::vector<Device> outputs;
        std::vector<Device> inputs;
    };

    struct CurrentDeviceInfo
    {
        std::string type;
        std::string name;
        std::string inputDeviceName;
        std::string outputDeviceName;
        double sampleRate = 0.0;
        int bufferSize = 0;
        std::vector<double> sampleRates;
        std::vector<int> bufferSizes;
        std::vector<std::string> inputChannelNames;
        std::vector<std::string> outputChannelNames;
    };

    class AudioDeviceController final
    {
    public:
        static constexpr double kDefaultSampleRate = 48000.0;
        static constexpr int kDefaultBufferSize = 512;

        AudioDeviceController();
        ~AudioDeviceController() = default;

        AudioDeviceController(const AudioDeviceController &) = delete;
        AudioDeviceController &operator=(const AudioDeviceController &) = delete;
        AudioDeviceController(AudioDeviceController &&) = delete;
        AudioDeviceController &operator=(AudioDeviceController &&) = delete;

        [[nodiscard]] bool isInitialised() const noexcept;

        std::string initialiseDefaultDevices(int inputChannels, int outputChannels);
        [[nodiscard]] std::vector<DeviceType> listAudioDevices(std::string_view typeFilter = {}) const;
        std::string setAudioDevice(std::string_view type,
                                   std::string_view input,
                                   std::string_view output);
        [[nodiscard]] std::optional<CurrentDeviceInfo> currentAudioDeviceInfo() const;
        [[nodiscard]] std::pair<double, int> audioSetupOrDefault() const;

        void attachAudioCallback(juce::AudioIODeviceCallback *callback);
        void detachAudioCallback(juce::AudioIODeviceCallback *callback);

        void setupDefaultMidiDevices(juce::MidiInputCallback *callback);
        void addMidiDevice(std::string_view deviceId, juce::MidiInputCallback *callback);
        void toggleMidiDevice(std::string_view deviceId, bool enabled);
        [[nodiscard]] static juce::Array<juce::MidiDeviceInfo> listMidiDevices();

        void shutdown(juce::AudioIODeviceCallback *audioCallback,
                      juce::MidiInputCallback *midiCallback);

    private:
        [[nodiscard]] static DeviceType generateDeviceType(juce::AudioIODeviceType *type);
        [[nodiscard]] static juce::String toJuceString(std::string_view sv);

        std::unique_ptr<juce::AudioDeviceManager> deviceManager;
        std::vector<juce::String> enabledMidiInputIds;
    };
} // namespace ducks
