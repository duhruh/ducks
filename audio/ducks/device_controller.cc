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

    DeviceType AudioDeviceController::generateDeviceType(juce::AudioIODeviceType *type)
    {
        DeviceType deviceType;
        if (type == nullptr)
        {
            return deviceType;
        }
        type->scanForDevices();
        deviceType.name = type->getTypeName();
        deviceType.hasSeparateInputsAndOutputs = type->hasSeparateInputsAndOutputs();

        for (const auto &out : type->getDeviceNames(false))
        {
            Device output;
            output.name = out;
            deviceType.outputs.push_back(std::move(output));
        }

        for (const auto &in : type->getDeviceNames(true))
        {
            Device input;
            input.name = in;
            deviceType.inputs.push_back(std::move(input));
        }

        spdlog::debug("Listed DeviceType: {0} separateInOut={1} inputs={2} outputs={3}",
                      deviceType.name.toStdString(),
                      deviceType.hasSeparateInputsAndOutputs,
                      deviceType.inputs.size(),
                      deviceType.outputs.size());

        return deviceType;
    }

    std::vector<DeviceType> AudioDeviceController::listAudioDevices(std::string_view typeFilter) const
    {
        std::vector<DeviceType> deviceTypes;
        if (deviceManager == nullptr)
        {
            return deviceTypes;
        }
        for (auto *type : deviceManager->getAvailableDeviceTypes())
        {
            if (type == nullptr)
            {
                continue;
            }
            if (!typeFilter.empty() && type->getTypeName().toStdString() != typeFilter)
            {
                continue;
            }
            deviceTypes.push_back(generateDeviceType(type));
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

        auto *currentType = deviceManager->getCurrentDeviceTypeObject();
        const bool separateIO = currentType != nullptr && currentType->hasSeparateInputsAndOutputs();

        auto setup = deviceManager->getAudioDeviceSetup();
        if (!separateIO)
        {
            const auto unified = juceInput.isNotEmpty() ? juceInput : juceOutput;
            if (unified.isNotEmpty())
            {
                setup.inputDeviceName = unified;
                setup.outputDeviceName = unified;
            }
        }
        else
        {
            if (juceInput.isNotEmpty())
            {
                setup.inputDeviceName = juceInput;
            }
            if (juceOutput.isNotEmpty())
            {
                setup.outputDeviceName = juceOutput;
            }
        }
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

        const auto setup = deviceManager->getAudioDeviceSetup();
        CurrentDeviceInfo info;
        info.type = device->getTypeName().toStdString();
        info.name = device->getName().toStdString();
        info.inputDeviceName = setup.inputDeviceName.isNotEmpty()
                                   ? setup.inputDeviceName.toStdString()
                                   : info.name;
        info.outputDeviceName = setup.outputDeviceName.isNotEmpty()
                                    ? setup.outputDeviceName.toStdString()
                                    : info.name;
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
        for (const auto &ch : device->getInputChannelNames())
        {
            info.inputChannelNames.push_back(ch.toStdString());
        }
        for (const auto &ch : device->getOutputChannelNames())
        {
            info.outputChannelNames.push_back(ch.toStdString());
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
