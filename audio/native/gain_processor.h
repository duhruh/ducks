#pragma once

#include <atomic>
#include <string>
#include <string_view>
#include <vector>

#include "audio/native/processor.h"

namespace ducks::native
{
    class GainProcessor final : public AudioProcessor
    {
    public:
        static constexpr const char *kName = "Gain Processor";
        static constexpr const char *kGainParamName = "Gain";
        static constexpr float kDefaultGain = 0.5f;

        GainProcessor() = default;
        ~GainProcessor() override = default;

        GainProcessor(const GainProcessor &) = delete;
        GainProcessor &operator=(const GainProcessor &) = delete;

        [[nodiscard]] std::string getName() const override { return kName; }
        void prepare(double sampleRate, int maxBlockSize) override;
        void release() override;
        void process(AudioBuffer &audio, MidiBuffer &midi) override;

        [[nodiscard]] int getNumInputChannels() const override { return 2; }
        [[nodiscard]] int getNumOutputChannels() const override { return 2; }
        [[nodiscard]] bool acceptsMidi() const override { return false; }
        [[nodiscard]] bool producesMidi() const override { return false; }

        [[nodiscard]] std::vector<PluginParameterInfo> getParameters() const override;
        bool setParameterByName(std::string_view name, float normalizedValue) override;

        [[nodiscard]] std::string getStateBase64() override;
        bool setStateBase64(std::string_view stateBase64) override;

        [[nodiscard]] float getGain() const noexcept
        {
            return targetGain_.load(std::memory_order_relaxed);
        }

        void setGain(float value) noexcept;

    private:
        std::atomic<float> targetGain_{kDefaultGain};
        std::atomic<bool> snapOnNextBlock_{true};
        float currentGain_ = kDefaultGain;
        float smoothStepPerSample_ = 1.0f / 240.0f; // ~5 ms at 48 kHz
    };
} // namespace ducks::native
