#pragma once

#include <array>

#include <juce_dsp/juce_dsp.h>

#include "builtin_dsp_node.h"

namespace ducks::builtin
{
    class EqProcessor final : public BuiltinDspNode
    {
    public:
        static constexpr const char *kName = "Ducks EQ";

        EqProcessor();

        void prepareToPlay(double sampleRate, int samplesPerBlock) override;
        void releaseResources() override;
        void processBlock(juce::AudioBuffer<float> &buffer, juce::MidiBuffer &) override;

    private:
        void updateFiltersIfNeeded(bool force = false);

        juce::AudioParameterFloat *highPassHz = nullptr;
        juce::AudioParameterFloat *lowGainDb = nullptr;
        juce::AudioParameterFloat *midFreqHz = nullptr;
        juce::AudioParameterFloat *midGainDb = nullptr;
        juce::AudioParameterFloat *highGainDb = nullptr;
        juce::AudioParameterFloat *outputGainDb = nullptr;
        juce::AudioParameterBool *bypass = nullptr;

        static constexpr int kMaxChannels = 2;
        using Filter = juce::dsp::IIR::Filter<float>;
        std::array<Filter, kMaxChannels> hpfFilters;
        std::array<Filter, kMaxChannels> lowShelfFilters;
        std::array<Filter, kMaxChannels> midPeakFilters;
        std::array<Filter, kMaxChannels> highShelfFilters;

        float lastHpf = -1.0f;
        float lastLowGain = 999.0f;
        float lastMidFreq = -1.0f;
        float lastMidGain = 999.0f;
        float lastHighGain = 999.0f;
        double lastSampleRate = 0.0;
        juce::SmoothedValue<float, juce::ValueSmoothingTypes::Linear> outGainSmoothed;

        JUCE_DECLARE_NON_COPYABLE_WITH_LEAK_DETECTOR(EqProcessor)
    };
} // namespace ducks::builtin
