#include "gate_processor.h"

#include <algorithm>
#include <cmath>

namespace ducks::builtin
{
    GateProcessor::GateProcessor()
        : BuiltinDspNode(kName, "Ducks Gate", "Dynamics")
    {
        addNodeParameter(threshold = new juce::AudioParameterFloat(
                         juce::ParameterID{"threshold", 1}, "Threshold",
                         juce::NormalisableRange<float>(-70.0f, 0.0f, 0.1f), -42.0f,
                         juce::AudioParameterFloatAttributes().withLabel("dB")));
        addNodeParameter(range = new juce::AudioParameterFloat(
                         juce::ParameterID{"range", 1}, "Range",
                         juce::NormalisableRange<float>(-60.0f, 0.0f, 0.1f), -24.0f,
                         juce::AudioParameterFloatAttributes().withLabel("dB")));
        addNodeParameter(ratio = new juce::AudioParameterFloat(
                         juce::ParameterID{"ratio", 1}, "Ratio",
                         juce::NormalisableRange<float>(1.5f, 10.0f, 0.1f), 3.0f,
                         juce::AudioParameterFloatAttributes().withLabel(":1")));
        addNodeParameter(attackMs = new juce::AudioParameterFloat(
                         juce::ParameterID{"attack", 1}, "Attack",
                         juce::NormalisableRange<float>(0.5f, 50.0f, 0.1f), 4.0f,
                         juce::AudioParameterFloatAttributes().withLabel("ms")));
        addNodeParameter(holdMs = new juce::AudioParameterFloat(
                         juce::ParameterID{"hold", 1}, "Hold",
                         juce::NormalisableRange<float>(0.0f, 400.0f, 1.0f), 80.0f,
                         juce::AudioParameterFloatAttributes().withLabel("ms")));
        addNodeParameter(releaseMs = new juce::AudioParameterFloat(
                         juce::ParameterID{"release", 1}, "Release",
                         juce::NormalisableRange<float>(20.0f, 600.0f, 1.0f), 160.0f,
                         juce::AudioParameterFloatAttributes().withLabel("ms")));
        addNodeParameter(bypass = new juce::AudioParameterBool(
                         juce::ParameterID{"bypass", 1}, "Bypass", false));
    }

    void GateProcessor::prepareToPlay(double sampleRate, int)
    {
        setCurrentSampleRate(sampleRate);
        envelope = 0.0f;
        gainDb = 0.0f;
        holdSamplesRemaining = 0;
        setGainReductionDb(0.0f);
    }

    void GateProcessor::releaseResources() {}

    void GateProcessor::processBlock(juce::AudioBuffer<float> &buffer, juce::MidiBuffer &)
    {
        juce::ScopedNoDenormals noDenormals;
        if (bypass->get())
        {
            setGainReductionDb(0.0f);
            return;
        }

        const int numChannels = buffer.getNumChannels();
        const int numSamples = buffer.getNumSamples();
        if (numChannels <= 0 || numSamples <= 0)
        {
            return;
        }

        const float sr = static_cast<float>(currentSampleRate());
        const float threshDb = threshold->get();
        const float floorDb = range->get(); // negative attenuation cap
        const float expRatio = ratio->get();
        const float atkCoeff = std::exp(-1.0f / (std::max(0.5f, attackMs->get()) * 0.001f * sr));
        const float relCoeff = std::exp(-1.0f / (std::max(5.0f, releaseMs->get()) * 0.001f * sr));
        const int holdSamples = static_cast<int>(holdMs->get() * 0.001f * sr);
        const float envAtk = std::exp(-1.0f / (0.002f * sr));
        const float envRel = std::exp(-1.0f / (0.045f * sr));

        auto *const *channels = buffer.getArrayOfWritePointers();

        for (int i = 0; i < numSamples; ++i)
        {
            float peak = 0.0f;
            for (int ch = 0; ch < numChannels; ++ch)
            {
                peak = std::max(peak, std::abs(channels[ch][i]));
            }

            if (peak > envelope)
            {
                envelope = envAtk * envelope + (1.0f - envAtk) * peak;
            }
            else
            {
                envelope = envRel * envelope + (1.0f - envRel) * peak;
            }

            const float levelDb = juce::Decibels::gainToDecibels(envelope, -100.0f);
            float targetGainDb = 0.0f;
            if (levelDb >= threshDb)
            {
                holdSamplesRemaining = holdSamples;
                targetGainDb = 0.0f;
            }
            else if (holdSamplesRemaining > 0)
            {
                --holdSamplesRemaining;
                targetGainDb = 0.0f;
            }
            else
            {
                const float belowDb = threshDb - levelDb;
                const float reductionDb = belowDb * (expRatio - 1.0f);
                targetGainDb = std::max(floorDb, -reductionDb);
            }

            const float coeff = (targetGainDb > gainDb) ? atkCoeff : relCoeff;
            gainDb = coeff * gainDb + (1.0f - coeff) * targetGainDb;
            const float linGain = juce::Decibels::decibelsToGain(gainDb, -100.0f);

            for (int ch = 0; ch < numChannels; ++ch)
            {
                channels[ch][i] *= linGain;
            }
        }
        setGainReductionDb(std::max(0.0f, -gainDb));
    }
} // namespace ducks::builtin
