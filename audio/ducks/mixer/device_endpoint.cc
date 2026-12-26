#include "device_endpoint.h"

#include <algorithm>
#include <cstring>

#include "spdlog/spdlog.h"

namespace ducks
{
    namespace
    {
        juce::String toJuce(std::string_view sv)
        {
            return juce::String::fromUTF8(sv.data(), static_cast<int>(sv.size()));
        }

        juce::String effectiveDeviceType(std::string_view requested)
        {
            return requested.empty() ? juce::String("Windows Audio") : toJuce(requested);
        }
    } // namespace

    DeviceInputEndpoint::~DeviceInputEndpoint()
    {
        close();
    }

    bool DeviceInputEndpoint::open(std::string_view deviceType,
                                   std::string_view deviceName,
                                   double targetSampleRate,
                                   std::shared_ptr<StereoRingBuffer> ringBuffer,
                                   std::string *errorOut)
    {
        close();
        if (deviceName.empty() || ringBuffer == nullptr)
        {
            if (errorOut != nullptr)
            {
                *errorOut = "Device name and ring buffer are required for input endpoint";
            }
            return false;
        }

        targetSampleRate_ = targetSampleRate > 0.0 ? targetSampleRate : 48000.0;
        ringBuffer_ = std::move(ringBuffer);
        deviceManager_ = std::make_unique<juce::AudioDeviceManager>();

        const auto juceType = effectiveDeviceType(deviceType);
        const auto juceName = toJuce(deviceName);

        deviceManager_->initialise(2, 0, nullptr, false);
        deviceManager_->setCurrentAudioDeviceType(juceType, true);

        auto *typeObj = deviceManager_->getCurrentDeviceTypeObject();
        const bool separateIO = typeObj == nullptr || typeObj->hasSeparateInputsAndOutputs();

        juce::AudioDeviceManager::AudioDeviceSetup setup;
        deviceManager_->getAudioDeviceSetup(setup);
        setup.inputDeviceName = juceName;
        setup.outputDeviceName = separateIO ? juce::String() : juceName;
        setup.useDefaultInputChannels = true;
        setup.useDefaultOutputChannels = !separateIO;

        const auto err = deviceManager_->setAudioDeviceSetup(setup, true);
        if (err.isNotEmpty())
        {
            spdlog::error("DeviceInputEndpoint: failed opening [{}:{}] : {}",
                          juceType.toStdString(),
                          juceName.toStdString(),
                          err.toStdString());
            if (errorOut != nullptr)
            {
                *errorOut = err.toStdString();
            }
            deviceManager_.reset();
            ringBuffer_.reset();
            return false;
        }

        deviceManager_->addAudioCallback(this);
        open_.store(true, std::memory_order_release);
        spdlog::info("DeviceInputEndpoint: opened [{}:{}]", juceType.toStdString(), juceName.toStdString());
        return true;
    }

    void DeviceInputEndpoint::close()
    {
        open_.store(false, std::memory_order_release);
        if (deviceManager_ != nullptr)
        {
            deviceManager_->removeAudioCallback(this);
            deviceManager_->closeAudioDevice();
            deviceManager_.reset();
        }
        ringBuffer_.reset();
    }

    void DeviceInputEndpoint::audioDeviceAboutToStart(juce::AudioIODevice *device)
    {
        if (device != nullptr && device->getCurrentSampleRate() > 0.0)
        {
            actualSampleRate_.store(device->getCurrentSampleRate(), std::memory_order_release);
        }
    }

    void DeviceInputEndpoint::audioDeviceStopped()
    {
    }

    void DeviceInputEndpoint::audioDeviceIOCallbackWithContext(
        const float *const *inputChannelData,
        int numInputChannels,
        float *const *outputChannelData,
        int numOutputChannels,
        int numSamples,
        const juce::AudioIODeviceCallbackContext &)
    {
        if (ringBuffer_ != nullptr && inputChannelData != nullptr && numInputChannels > 0 && numSamples > 0)
        {
            const float *left = inputChannelData[0];
            const float *right = (numInputChannels > 1 && inputChannelData[1] != nullptr)
                                     ? inputChannelData[1]
                                     : nullptr;
            ringBuffer_->pushResampled(left,
                                       right,
                                       numSamples,
                                       actualSampleRate_.load(std::memory_order_relaxed),
                                       targetSampleRate_);
        }

        for (int ch = 0; ch < numOutputChannels; ++ch)
        {
            if (outputChannelData != nullptr && outputChannelData[ch] != nullptr)
            {
                std::memset(outputChannelData[ch], 0, sizeof(float) * static_cast<std::size_t>(numSamples));
            }
        }
    }

    DeviceOutputEndpoint::~DeviceOutputEndpoint()
    {
        close();
    }

    bool DeviceOutputEndpoint::open(std::string_view deviceType,
                                    std::string_view deviceName,
                                    std::shared_ptr<StereoRingBuffer> ringBuffer,
                                    std::string *errorOut)
    {
        close();
        if (deviceName.empty() || ringBuffer == nullptr)
        {
            if (errorOut != nullptr)
            {
                *errorOut = "Device name and ring buffer are required for output endpoint";
            }
            return false;
        }

        ringBuffer_ = std::move(ringBuffer);
        leftScratch_.assign(2048, 0.0f);
        rightScratch_.assign(2048, 0.0f);
        deviceManager_ = std::make_unique<juce::AudioDeviceManager>();

        const auto juceType = effectiveDeviceType(deviceType);
        const auto juceName = toJuce(deviceName);

        deviceManager_->initialise(0, 2, nullptr, false);
        deviceManager_->setCurrentAudioDeviceType(juceType, true);

        auto *typeObj = deviceManager_->getCurrentDeviceTypeObject();
        const bool separateIO = typeObj == nullptr || typeObj->hasSeparateInputsAndOutputs();

        juce::AudioDeviceManager::AudioDeviceSetup setup;
        deviceManager_->getAudioDeviceSetup(setup);
        setup.inputDeviceName = separateIO ? juce::String() : juceName;
        setup.outputDeviceName = juceName;
        setup.useDefaultInputChannels = !separateIO;
        setup.useDefaultOutputChannels = true;

        const auto err = deviceManager_->setAudioDeviceSetup(setup, true);
        if (err.isNotEmpty())
        {
            spdlog::error("DeviceOutputEndpoint: failed opening [{}:{}] : {}",
                          juceType.toStdString(),
                          juceName.toStdString(),
                          err.toStdString());
            if (errorOut != nullptr)
            {
                *errorOut = err.toStdString();
            }
            deviceManager_.reset();
            ringBuffer_.reset();
            return false;
        }

        deviceManager_->addAudioCallback(this);
        open_.store(true, std::memory_order_release);
        spdlog::info("DeviceOutputEndpoint: opened [{}:{}]", juceType.toStdString(), juceName.toStdString());
        return true;
    }

    void DeviceOutputEndpoint::close()
    {
        open_.store(false, std::memory_order_release);
        if (deviceManager_ != nullptr)
        {
            deviceManager_->removeAudioCallback(this);
            deviceManager_->closeAudioDevice();
            deviceManager_.reset();
        }
        ringBuffer_.reset();
    }

    void DeviceOutputEndpoint::audioDeviceAboutToStart(juce::AudioIODevice *device)
    {
        if (device != nullptr && device->getCurrentSampleRate() > 0.0)
        {
            actualSampleRate_.store(device->getCurrentSampleRate(), std::memory_order_release);
        }
        if (device != nullptr && device->getCurrentBufferSizeSamples() > 0)
        {
            const auto sz = static_cast<std::size_t>(std::max(device->getCurrentBufferSizeSamples(), 2048));
            leftScratch_.resize(sz, 0.0f);
            rightScratch_.resize(sz, 0.0f);
        }
    }

    void DeviceOutputEndpoint::audioDeviceStopped()
    {
    }

    void DeviceOutputEndpoint::audioDeviceIOCallbackWithContext(
        const float *const *,
        int,
        float *const *outputChannelData,
        int numOutputChannels,
        int numSamples,
        const juce::AudioIODeviceCallbackContext &)
    {
        if (outputChannelData == nullptr || numOutputChannels <= 0 || numSamples <= 0)
        {
            return;
        }

        if (ringBuffer_ == nullptr)
        {
            for (int ch = 0; ch < numOutputChannels; ++ch)
            {
                if (outputChannelData[ch] != nullptr)
                {
                    std::memset(outputChannelData[ch], 0, sizeof(float) * static_cast<std::size_t>(numSamples));
                }
            }
            return;
        }

        if (static_cast<std::size_t>(numSamples) > leftScratch_.size())
        {
            for (int ch = 0; ch < numOutputChannels; ++ch)
            {
                if (outputChannelData[ch] != nullptr)
                {
                    std::memset(outputChannelData[ch], 0, sizeof(float) * static_cast<std::size_t>(numSamples));
                }
            }
            return;
        }

        ringBuffer_->pop(leftScratch_.data(), rightScratch_.data(), numSamples);

        if (outputChannelData[0] != nullptr)
        {
            std::memcpy(outputChannelData[0], leftScratch_.data(), sizeof(float) * static_cast<std::size_t>(numSamples));
        }
        if (numOutputChannels > 1 && outputChannelData[1] != nullptr)
        {
            std::memcpy(outputChannelData[1], rightScratch_.data(), sizeof(float) * static_cast<std::size_t>(numSamples));
        }
        for (int ch = 2; ch < numOutputChannels; ++ch)
        {
            if (outputChannelData[ch] != nullptr)
            {
                std::memset(outputChannelData[ch], 0, sizeof(float) * static_cast<std::size_t>(numSamples));
            }
        }
    }
} // namespace ducks
