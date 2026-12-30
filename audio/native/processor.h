#pragma once

#include <atomic>
#include <string>
#include <string_view>
#include <vector>

#include "audio/native/types.h"

namespace ducks::native
{
    class AudioProcessor
    {
    public:
        static constexpr int kMaxParameterNameLength = 100;

        virtual ~AudioProcessor() = default;

        [[nodiscard]] virtual std::string getName() const = 0;
        virtual void prepare(double sampleRate, int maxBlockSize) = 0;
        virtual void release() {}
        virtual void process(AudioBuffer &audio, MidiBuffer &midi) = 0;

        [[nodiscard]] virtual int getNumInputChannels() const { return 2; }
        [[nodiscard]] virtual int getNumOutputChannels() const { return 2; }
        [[nodiscard]] virtual int getLatencySamples() const noexcept
        {
            return latencySamples_.load(std::memory_order_relaxed);
        }
        [[nodiscard]] virtual bool acceptsMidi() const { return false; }
        [[nodiscard]] virtual bool producesMidi() const { return false; }

        [[nodiscard]] virtual std::vector<PluginParameterInfo> getParameters() const { return {}; }
        virtual bool setParameterByName(std::string_view /*name*/, float /*normalizedValue*/) { return false; }
        virtual bool setChildParameter(std::string_view /*nodeId*/,
                                       std::string_view /*paramName*/,
                                       float /*normalizedValue*/)
        {
            return false;
        }

        [[nodiscard]] virtual std::string getStateBase64() { return {}; }
        virtual bool setStateBase64(std::string_view /*stateBase64*/) { return false; }

        [[nodiscard]] virtual float getGainReductionDb() const noexcept
        {
            return gainReductionDb_.load(std::memory_order_relaxed);
        }

        [[nodiscard]] virtual bool hasEditor() const { return false; }
        // Returns a Steinberg::IPlugView* (ownership transferred to caller) or nullptr.
        [[nodiscard]] virtual void *createVst3PlugView() { return nullptr; }

        [[nodiscard]] virtual PluginDescription getDescription() const
        {
            PluginDescription d;
            d.name = getName();
            d.descriptiveName = d.name;
            d.numInputChannels = getNumInputChannels();
            d.numOutputChannels = getNumOutputChannels();
            return d;
        }

    protected:
        void setLatencySamples(int samples) noexcept
        {
            latencySamples_.store(samples > 0 ? samples : 0, std::memory_order_relaxed);
        }

        void setGainReductionDb(float db) noexcept
        {
            gainReductionDb_.store(db, std::memory_order_relaxed);
        }

    private:
        std::atomic<int> latencySamples_{0};
        std::atomic<float> gainReductionDb_{0.0f};
    };
} // namespace ducks::native
