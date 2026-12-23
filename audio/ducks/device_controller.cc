#include "device_controller.h"

#include <algorithm>

#include "spdlog/spdlog.h"

namespace ducks
{
    AudioDeviceController::AudioDeviceController()
        : deviceManager(std::make_unique<juce::AudioDeviceManager>())
    {
    }

    juce::String AudioDeviceController::toJuceString(std::string_view sv)
    {
        return juce::String::fromUTF8(sv.data(), static_cast<int>(sv.size()));
    }

    bool AudioDeviceController::isInitialised() const noexcept
    {
        return deviceManager != nullptr;
    }

    std::string AudioDeviceController::initialiseDefaultDevices(int inputChannels, int outputChannels)
    {
        if (deviceManager == nullptr)
        {
            return "Audio device manager is not initialized";
        }
        const auto status = deviceManager->initialiseWithDefaultDevices(inputChannels, outputChannels);
        const std::string result = status.toStdString();
        const std::string logMsg = result.empty() ? "no errors" : result;
        spdlog::info("Device initializing inputs[{0}] outputs[{1}]: {2}",
                     inputChannels,
                     outputChannels,
                     logMsg);
        return result;
    }

    std::optional<Device> AudioDeviceController::generateDevice(juce::AudioIODeviceType *type,
                                                                const juce::String &deviceName)
    {
        if (type == nullptr)
        {
            return std::nullopt;
        }

        Device device;
        device.name = deviceName;

        spdlog::debug("Generating Device: {0}:{1}",
                      type->getTypeName().toStdString(),
                      device.name.toStdString());

        std::unique_ptr<juce::AudioIODevice> ioDevice(type->createDevice(device.name, device.name));
        if (ioDevice == nullptr)
        {
            spdlog::error("Cannot create io device: {0}:{1}",
                          type->getTypeName().toStdString(),
                          device.name.toStdString());
            return std::nullopt;
        }

        device.defaultBufferSize = ioDevice->getDefaultBufferSize();
        device.inputChannelNames = ioDevice->getInputChannelNames();
        device.outputChannelNames = ioDevice->getOutputChannelNames();
        device.availableBufferSizes = ioDevice->getAvailableBufferSizes();
        device.availableSampleRate = ioDevice->getAvailableSampleRates();
        return device;
    }

    DeviceType AudioDeviceController::generateDeviceType(juce::AudioIODeviceType *type)
    {
        DeviceType deviceType;
        if (type == nullptr)
        {
            return deviceType;
        }
        deviceType.name = type->getTypeName();
        deviceType.hasSeparateInputsAndOutputs = type->hasSeparateInputsAndOutputs();
        spdlog::debug("Generating DeviceType: {0} separate In/Out: {1}",
                      deviceType.name.toStdString(),
                      deviceType.hasSeparateInputsAndOutputs);

        for (const auto &out : type->getDeviceNames(false))
        {
            if (auto output = generateDevice(type, out))
            {
                deviceType.outputs.push_back(std::move(*output));
            }
        }

        for (const auto &in : type->getDeviceNames(true))
        {
            if (auto input = generateDevice(type, in))
            {
                deviceType.inputs.push_back(std::move(*input));
            }
        }

        return deviceType;
    }

    std::vector<DeviceType> AudioDeviceController::listAudioDevices() const
    {
        std::vector<DeviceType> deviceTypes;
        if (deviceManager == nullptr)
        {
            return deviceTypes;
        }
        for (auto *type : deviceManager->getAvailableDeviceTypes())
        {
            if (type != nullptr)
            {
                deviceTypes.push_back(generateDeviceType(type));
            }
        }
        return deviceTypes;
    }

    std::string AudioDeviceController::setAudioDevice(std::string_view type,
                                                      std::string_view input,
                                                      std::string_view output)
    {
        if (deviceManager == nullptr)
        {
            return "Audio device manager is not initialized";
        }

        const auto juceType = toJuceString(type);
        const auto juceInput = toJuceString(input);
        const auto juceOutput = toJuceString(output);

        deviceManager->setCurrentAudioDeviceType(juceType, true);

        auto setup = deviceManager->getAudioDeviceSetup();
        setup.inputDeviceName = juceInput;
        setup.outputDeviceName = juceOutput;
        setup.useDefaultInputChannels = true;
        setup.useDefaultOutputChannels = true;

        const auto error = deviceManager->setAudioDeviceSetup(setup, true);
        const std::string errorStr = error.toStdString();
        if (!errorStr.empty())
        {
            spdlog::error("Problem setting audio device: type[{0}] input[{1}] output[{2}] : {3}",
                          type,
                          input,
                          output,
                          errorStr);
        }
        else
        {
            spdlog::debug("Successfully set audio device: input[{0}] output[{1}]", input, output);
        }
        return errorStr;
    }

    std::optional<CurrentDeviceInfo> AudioDeviceController::currentAudioDeviceInfo() const
    {
        if (deviceManager == nullptr)
        {
            return std::nullopt;
        }
        auto *device = deviceManager->getCurrentAudioDevice();
        if (device == nullptr)
        {
            spdlog::error("Audio device not selected");
            return std::nullopt;
        }

        CurrentDeviceInfo info;
        info.type = device->getTypeName().toStdString();
        info.name = device->getName().toStdString();
        info.sampleRate = device->getCurrentSampleRate();
        info.bufferSize = device->getCurrentBufferSizeSamples();
        for (double sr : device->getAvailableSampleRates())
        {
            info.sampleRates.push_back(sr);
        }
        for (int bs : device->getAvailableBufferSizes())
        {
            info.bufferSizes.push_back(bs);
        }
        return info;
    }

    std::pair<double, int> AudioDeviceController::audioSetupOrDefault() const
    {
        if (deviceManager == nullptr)
        {
            return {kDefaultSampleRate, kDefaultBufferSize};
        }
        const auto setup = deviceManager->getAudioDeviceSetup();
        const double sampleRate = setup.sampleRate > 0.0 ? setup.sampleRate : kDefaultSampleRate;
        const int bufferSize = setup.bufferSize > 0 ? setup.bufferSize : kDefaultBufferSize;
        return {sampleRate, bufferSize};
    }

    void AudioDeviceController::attachAudioCallback(juce::AudioIODeviceCallback *callback)
    {
        if (deviceManager != nullptr && callback != nullptr)
        {
            deviceManager->addAudioCallback(callback);
        }
    }

    void AudioDeviceController::detachAudioCallback(juce::AudioIODeviceCallback *callback)
    {
        if (deviceManager != nullptr && callback != nullptr)
        {
            deviceManager->removeAudioCallback(callback);
        }
    }

    void AudioDeviceController::setupDefaultMidiDevices(juce::MidiInputCallback *callback)
    {
        if (deviceManager == nullptr || callback == nullptr)
        {
            return;
        }
        const auto inputDevice = juce::MidiInput::getDefaultDevice();
        const auto outputDevice = juce::MidiOutput::getDefaultDevice();
        if (inputDevice.identifier.isNotEmpty())
        {
            deviceManager->setMidiInputDeviceEnabled(inputDevice.identifier, true);
            deviceManager->addMidiInputDeviceCallback(inputDevice.identifier, callback);
            if (std::find(enabledMidiInputIds.begin(), enabledMidiInputIds.end(), inputDevice.identifier) ==
                enabledMidiInputIds.end())
            {
                enabledMidiInputIds.push_back(inputDevice.identifier);
            }
        }
        if (outputDevice.identifier.isNotEmpty())
        {
            deviceManager->setDefaultMidiOutputDevice(outputDevice.identifier);
        }
    }

    void AudioDeviceController::addMidiDevice(std::string_view deviceId, juce::MidiInputCallback *callback)
    {
        if (deviceManager == nullptr || deviceId.empty() || callback == nullptr)
        {
            return;
        }
        const auto id = toJuceString(deviceId);
        deviceManager->setMidiInputDeviceEnabled(id, true);
        deviceManager->removeMidiInputDeviceCallback(id, callback);
        deviceManager->addMidiInputDeviceCallback(id, callback);
        if (std::find(enabledMidiInputIds.begin(), enabledMidiInputIds.end(), id) == enabledMidiInputIds.end())
        {
            enabledMidiInputIds.push_back(id);
        }
        spdlog::info("Successfully added midi device {0}", deviceId);
    }

    void AudioDeviceController::toggleMidiDevice(std::string_view deviceId, bool enabled)
    {
        if (deviceManager == nullptr || deviceId.empty())
        {
            return;
        }
        deviceManager->setMidiInputDeviceEnabled(toJuceString(deviceId), enabled);
    }

    juce::Array<juce::MidiDeviceInfo> AudioDeviceController::listMidiDevices()
    {
        return juce::MidiInput::getAvailableDevices();
    }

    void AudioDeviceController::shutdown(juce::AudioIODeviceCallback *audioCallback,
                                         juce::MidiInputCallback *midiCallback)
    {
        if (deviceManager != nullptr)
        {
            if (audioCallback != nullptr)
            {
                deviceManager->removeAudioCallback(audioCallback);
            }
            if (midiCallback != nullptr)
            {
                for (const auto &id : enabledMidiInputIds)
                {
                    deviceManager->removeMidiInputDeviceCallback(id, midiCallback);
                }
            }
            enabledMidiInputIds.clear();
        }
        deviceManager.reset();
    }
} // namespace ducks
