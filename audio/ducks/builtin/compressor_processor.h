#pragma once

#include "builtin_dsp_node.h"

namespace ducks::builtin
{
    class CompressorProcessor final : public BuiltinDspNode
    {
    public:
        static constexpr const char *kName = "Ducks Comp";

        CompressorProcessor();

        void prepareToPlay(double sampleRate, int samplesPerBlock) override;
        void releaseResources() override;
        void processBlock(juce::AudioBuffer<float> &buffer, juce::MidiBuffer &) override;

    private:
        juce::AudioParameterFloat *thresholdDb = nullptr;
        juce::AudioParameterFloat *ratio = nullptr;
        juce::AudioParameterFloat *attackMs = nullptr;
        juce::AudioParameterFloat *releaseMs = nullptr;
        juce::AudioParameterFloat *makeupDb = nullptr;
        juce::AudioParameterFloat *mixPercent = nullptr;
        juce::AudioParameterBool *bypass = nullptr;

        float gainReductionDb = 0.0f;

        JUCE_DECLARE_NON_COPYABLE_WITH_LEAK_DETECTOR(CompressorProcessor)
    };
} // namespace ducks::builtin
