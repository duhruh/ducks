#pragma once

#include "builtin_dsp_node.h"

namespace ducks::builtin
{
    class GateProcessor final : public BuiltinDspNode
    {
    public:
        static constexpr const char *kName = "Ducks Gate";

        GateProcessor();

        void prepareToPlay(double sampleRate, int samplesPerBlock) override;
        void releaseResources() override;
        void processBlock(juce::AudioBuffer<float> &buffer, juce::MidiBuffer &) override;

    private:
        juce::AudioParameterFloat *threshold = nullptr;
        juce::AudioParameterFloat *range = nullptr;
        juce::AudioParameterFloat *ratio = nullptr;
        juce::AudioParameterFloat *attackMs = nullptr;
        juce::AudioParameterFloat *holdMs = nullptr;
        juce::AudioParameterFloat *releaseMs = nullptr;
        juce::AudioParameterBool *bypass = nullptr;

        float envelope = 0.0f;
        float gainDb = 0.0f;
        int holdSamplesRemaining = 0;

        JUCE_DECLARE_NON_COPYABLE_WITH_LEAK_DETECTOR(GateProcessor)
    };
} // namespace ducks::builtin
