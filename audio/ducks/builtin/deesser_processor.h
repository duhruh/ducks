#pragma once

#include <array>

#include <juce_dsp/juce_dsp.h>

#include "builtin_dsp_node.h"

namespace ducks::builtin
{
    class DeEsserProcessor final : public BuiltinDspNode
    {
    public:
        static constexpr const char *kName = "Ducks De-Esser";

        DeEsserProcessor();

        void prepareToPlay(double sampleRate, int samplesPerBlock) override;
        void releaseResources() override;
        void processBlock(juce::AudioBuffer<float> &buffer, juce::MidiBuffer &) override;

    private:
        void updateFiltersIfNeeded(bool force = false);

        juce::AudioParameterFloat *thresholdDb = nullptr;
        juce::AudioParameterFloat *frequencyHz = nullptr;
        juce::AudioParameterFloat *rangeDb = nullptr;
        juce::AudioParameterBool *bypass = nullptr;

        static constexpr int kMaxChannels = 2;
        std::array<juce::dsp::IIR::Filter<float>, kMaxChannels> bandFilters;

        float lastFreq = -1.0f;
        double lastSampleRate = 0.0;
        float envelope = 0.0f;
        float reductionDb = 0.0f;

        JUCE_DECLARE_NON_COPYABLE_WITH_LEAK_DETECTOR(DeEsserProcessor)
    };
} // namespace ducks::builtin
