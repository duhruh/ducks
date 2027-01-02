#include "audio/engine/gain_processor.h"

#include <algorithm>
#include <cmath>
#include <cstdint>
#include <cstring>

#include "audio/engine/base64.h"

namespace ducks::native
{
    void GainProcessor::prepare(double sampleRate, int)
    {
        const double sr = sampleRate > 1.0 ? sampleRate : 48000.0;
        const float rampSamples = std::max(1.0f, static_cast<float>(sr * 0.005)); // 5 ms smoothing
        smoothStepPerSample_ = 1.0f / rampSamples;
        currentGain_ = targetGain_.load(std::memory_order_relaxed);
        snapOnNextBlock_.store(false, std::memory_order_relaxed);
    }

    void GainProcessor::release() {}

    void GainProcessor::setGain(float value) noexcept
    {
        const float clamped = std::isfinite(value) ? std::clamp(value, 0.0f, 1.0f) : kDefaultGain;
        targetGain_.store(clamped, std::memory_order_relaxed);
    }

    void GainProcessor::process(AudioBuffer &audio, MidiBuffer &)
    {
        const int numChannels = audio.getNumChannels();
        const int numSamples = audio.getNumSamples();
        if (numChannels <= 0 || numSamples <= 0)
        {
            return;
        }

        const float target = targetGain_.load(std::memory_order_relaxed);
        if (snapOnNextBlock_.exchange(false, std::memory_order_relaxed))
        {
            currentGain_ = target;
        }

        if (std::abs(currentGain_ - target) <= 1e-6f)
        {
            currentGain_ = target;
            audio.applyGain(currentGain_);
            return;
        }

        const float maxDelta = smoothStepPerSample_;
        float *const *channels = audio.getArrayOfWritePointers();
        for (int i = 0; i < numSamples; ++i)
        {
            const float diff = target - currentGain_;
            if (std::abs(diff) <= maxDelta)
            {
                currentGain_ = target;
            }
            else
            {
                currentGain_ += (diff > 0.0f) ? maxDelta : -maxDelta;
            }
            for (int ch = 0; ch < numChannels; ++ch)
            {
                channels[ch][i] *= currentGain_;
            }
        }
    }

    std::vector<PluginParameterInfo> GainProcessor::getParameters() const
    {
        PluginParameterInfo info;
        info.name = kGainParamName;
        info.value = targetGain_.load(std::memory_order_relaxed);
        info.defaultValue = kDefaultGain;
        info.label = "";
        info.numSteps = 0;
        info.isDiscrete = false;
        info.isBoolean = false;
        info.isAutomatable = true;
        info.paramId = fnv1a32("gain");
        return {info};
    }

    bool GainProcessor::setParameterByName(std::string_view name, float normalizedValue)
    {
        if (name != kGainParamName && name != "gain")
        {
            return false;
        }
        setGain(normalizedValue);
        return true;
    }

    std::string GainProcessor::getStateBase64()
    {
        const float value = targetGain_.load(std::memory_order_relaxed);
        uint8_t bytes[sizeof(float)]{};
        std::memcpy(bytes, &value, sizeof(float));
        return base64Encode(bytes, sizeof(float));
    }

    bool GainProcessor::setStateBase64(std::string_view stateBase64)
    {
        const auto decoded = base64Decode(stateBase64);
        if (decoded.size() < sizeof(float))
        {
            return false;
        }
        float value = kDefaultGain;
        std::memcpy(&value, decoded.data(), sizeof(float));
        if (!std::isfinite(value))
        {
            return false;
        }
        setGain(value);
        snapOnNextBlock_.store(true, std::memory_order_relaxed);
        return true;
    }
} // namespace ducks::native
