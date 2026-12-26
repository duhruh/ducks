#include "compressor_processor.h"

#include <algorithm>
#include <cmath>

namespace ducks::builtin
{
    CompressorProcessor::CompressorProcessor()
        : BuiltinDspNode(kName, "Ducks Comp", "Dynamics")
    {
        addNodeParameter(thresholdDb = new juce::AudioParameterFloat(
                         juce::ParameterID{"threshold", 1}, "Threshold",
                         juce::NormalisableRange<float>(-48.0f, 0.0f, 0.1f), -20.0f,
                         juce::AudioParameterFloatAttributes().withLabel("dB")));
        addNodeParameter(ratio = new juce::AudioParameterFloat(
                         juce::ParameterID{"ratio", 1}, "Ratio",
                         juce::NormalisableRange<float>(1.0f, 12.0f, 0.1f), 3.2f,
                         juce::AudioParameterFloatAttributes().withLabel(":1")));
        addNodeParameter(attackMs = new juce::AudioParameterFloat(
                         juce::ParameterID{"attack", 1}, "Attack",
                         juce::NormalisableRange<float>(1.0f, 80.0f, 0.5f), 10.0f,
                         juce::AudioParameterFloatAttributes().withLabel("ms")));
        addNodeParameter(releaseMs = new juce::AudioParameterFloat(
                         juce::ParameterID{"release", 1}, "Release",
                         juce::NormalisableRange<float>(20.0f, 500.0f, 1.0f), 120.0f,
                         juce::AudioParameterFloatAttributes().withLabel("ms")));
        addNodeParameter(makeupDb = new juce::AudioParameterFloat(
                         juce::ParameterID{"makeup", 1}, "Makeup",
                         juce::NormalisableRange<float>(0.0f, 24.0f, 0.1f), 6.0f,
                         juce::AudioParameterFloatAttributes().withLabel("dB")));
        addNodeParameter(mixPercent = new juce::AudioParameterFloat(
                         juce::ParameterID{"mix", 1}, "Mix",
                         juce::NormalisableRange<float>(0.0f, 100.0f, 1.0f), 100.0f,
                         juce::AudioParameterFloatAttributes().withLabel("%")));
        addNodeParameter(bypass = new juce::AudioParameterBool(
                         juce::ParameterID{"bypass", 1}, "Bypass", false));
    }

    void CompressorProcessor::prepareToPlay(double sampleRate, int)
    {
        setCurrentSampleRate(sampleRate);
        gainReductionDb = 0.0f;
        setGainReductionDb(0.0f);
    }

    void CompressorProcessor::releaseResources() {}

    void CompressorProcessor::processBlock(juce::AudioBuffer<float> &buffer, juce::MidiBuffer &)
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
        const float thresh = thresholdDb->get();
        const float rat = std::max(1.0f, ratio->get());
        const float atkCoeff = std::exp(-1.0f / (std::max(1.0f, attackMs->get()) * 0.001f * sr));
        const float relCoeff = std::exp(-1.0f / (std::max(10.0f, releaseMs->get()) * 0.001f * sr));
        const float makeupLin = juce::Decibels::decibelsToGain(makeupDb->get());
        const float wet = mixPercent->get() * 0.01f;
        const float dry = 1.0f - wet;

        constexpr float kneeWidth = 6.0f;
        const float halfKnee = kneeWidth * 0.5f;
        const float slope = 1.0f - (1.0f / rat);

        auto *const *channels = buffer.getArrayOfWritePointers();

        for (int i = 0; i < numSamples; ++i)
        {
            float peak = 0.0f;
            for (int ch = 0; ch < numChannels; ++ch)
            {
                peak = std::max(peak, std::abs(channels[ch][i]));
            }

            const float inputDb = juce::Decibels::gainToDecibels(peak, -96.0f);
            const float diff = inputDb - thresh;

            // Soft-knee gain computer returning positive gain reduction in dB
            float targetGrDb = 0.0f;
            if (diff <= -halfKnee)
            {
                targetGrDb = 0.0f;
            }
            else if (diff >= halfKnee)
            {
                targetGrDb = diff * slope;
            }
            else
            {
                const float x = diff + halfKnee;
                targetGrDb = slope * (x * x) / (2.0f * kneeWidth);
            }

            const float coeff = (targetGrDb > gainReductionDb) ? atkCoeff : relCoeff;
            gainReductionDb = coeff * gainReductionDb + (1.0f - coeff) * targetGrDb;

            const float compGain = juce::Decibels::decibelsToGain(-gainReductionDb) * makeupLin;
            const float blendedGain = dry + wet * compGain;

            for (int ch = 0; ch < numChannels; ++ch)
            {
                channels[ch][i] *= blendedGain;
            }
        }
        setGainReductionDb(std::max(0.0f, gainReductionDb));
    }
} // namespace ducks::builtin
