#pragma once

#include <array>
#include <vector>

#include "builtin_dsp_node.h"

namespace ducks::builtin
{
    class LimiterProcessor final : public BuiltinDspNode
    {
    public:
        static constexpr const char *kName = "Ducks Limiter";

        LimiterProcessor();

        void prepareToPlay(double sampleRate, int samplesPerBlock) override;
        void releaseResources() override;
        void processBlock(juce::AudioBuffer<float> &buffer, juce::MidiBuffer &) override;

    private:
        juce::AudioParameterFloat *inputGainDb = nullptr;
        juce::AudioParameterFloat *ceilingDb = nullptr;
        juce::AudioParameterFloat *releaseMs = nullptr;
        juce::AudioParameterBool *bypass = nullptr;

        static constexpr int kMaxChannels = 2;
        int lookaheadSamples = 144;
        std::array<std::vector<float>, kMaxChannels> delayLines;
        int writePos = 0;
        float currentGain = 1.0f;

        JUCE_DECLARE_NON_COPYABLE_WITH_LEAK_DETECTOR(LimiterProcessor)
    };
} // namespace ducks::builtin
