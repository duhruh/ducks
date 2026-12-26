#pragma once

#include <atomic>
#include <string>
#include <string_view>

#include <juce_audio_processors/juce_audio_processors.h>
#include <juce_core/juce_core.h>

namespace ducks::builtin
{
    class BuiltinDspNode : public juce::AudioPluginInstance
    {
    public:
        BuiltinDspNode(std::string_view name,
                       std::string_view descriptiveName,
                       std::string_view category);
        ~BuiltinDspNode() override = default;

        void fillInPluginDescription(juce::PluginDescription &desc) const override;

        void getStateInformation(juce::MemoryBlock &destData) override;
        void setStateInformation(const void *data, int sizeInBytes) override;

        juce::AudioProcessorEditor *createEditor() override;
        [[nodiscard]] bool hasEditor() const override;
        [[nodiscard]] const juce::String getName() const override;
        [[nodiscard]] bool acceptsMidi() const override;
        [[nodiscard]] bool producesMidi() const override;
        [[nodiscard]] double getTailLengthSeconds() const override;
        int getNumPrograms() override;
        int getCurrentProgram() override;
        void setCurrentProgram(int) override;
        const juce::String getProgramName(int) override;
        void changeProgramName(int, const juce::String &) override;

        [[nodiscard]] static int computeUniqueId(std::string_view name) noexcept;

        void setGainReductionDb(float db) noexcept { gainReductionDb_.store(db, std::memory_order_relaxed); }
        [[nodiscard]] float getGainReductionDb() const noexcept { return gainReductionDb_.load(std::memory_order_relaxed); }

    protected:
        void addNodeParameter(juce::AudioProcessorParameter *param) { juce::AudioProcessor::addParameter(param); }
        [[nodiscard]] double currentSampleRate() const noexcept { return sampleRateHz; }
        void setCurrentSampleRate(double sr) noexcept { sampleRateHz = sr > 1.0 ? sr : 48000.0; }

    private:
        std::string nodeName;
        std::string nodeDescriptiveName;
        std::string nodeCategory;
        int nodeUniqueId = 0;
        double sampleRateHz = 48000.0;
        std::atomic<float> gainReductionDb_{0.0f};

        JUCE_DECLARE_NON_COPYABLE_WITH_LEAK_DETECTOR(BuiltinDspNode)
    };
} // namespace ducks::builtin
