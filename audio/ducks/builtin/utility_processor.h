#pragma once

#include "builtin_dsp_node.h"

namespace ducks::builtin
{
    class UtilityProcessor final : public BuiltinDspNode
    {
    public:
        static constexpr const char *kName = "Ducks Utility";

        UtilityProcessor();

        void prepareToPlay(double sampleRate, int samplesPerBlock) override;
        void releaseResources() override;
        void processBlock(juce::AudioBuffer<float> &buffer, juce::MidiBuffer &) override;

    private:
        juce::AudioParameterFloat *gainDb = nullptr;
        juce::AudioParameterFloat *panPercent = nullptr;
        juce::AudioParameterChoice *monoMode = nullptr;
        juce::AudioParameterBool *phaseInvert = nullptr;
        juce::AudioParameterBool *bypass = nullptr;

        juce::SmoothedValue<float, juce::ValueSmoothingTypes::Linear> gainSmoothed;

        JUCE_DECLARE_NON_COPYABLE_WITH_LEAK_DETECTOR(UtilityProcessor)
    };
} // namespace ducks::builtin
