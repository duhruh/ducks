#include "utility_processor.h"

#include <cmath>

namespace ducks::builtin
{
    UtilityProcessor::UtilityProcessor()
        : BuiltinDspNode(kName, "Ducks Utility", "Utility")
    {
        addNodeParameter(gainDb = new juce::AudioParameterFloat(
                         juce::ParameterID{"gain", 1}, "Gain",
                         juce::NormalisableRange<float>(-24.0f, 24.0f, 0.1f), 0.0f,
                         juce::AudioParameterFloatAttributes().withLabel("dB")));
        addNodeParameter(panPercent = new juce::AudioParameterFloat(
                         juce::ParameterID{"pan", 1}, "Pan",
                         juce::NormalisableRange<float>(-100.0f, 100.0f, 1.0f), 0.0f,
                         juce::AudioParameterFloatAttributes().withLabel("%")));
        addNodeParameter(monoMode = new juce::AudioParameterChoice(
                         juce::ParameterID{"mono_mode", 1}, "Mono Mode",
                         juce::StringArray{"Stereo", "Sum L+R", "Copy Left", "Copy Right"}, 0));
        addNodeParameter(phaseInvert = new juce::AudioParameterBool(
                         juce::ParameterID{"phase_invert", 1}, "Phase Invert", false));
        addNodeParameter(bypass = new juce::AudioParameterBool(
                         juce::ParameterID{"bypass", 1}, "Bypass", false));
    }

    void UtilityProcessor::prepareToPlay(double sampleRate, int)
    {
        setCurrentSampleRate(sampleRate);
        gainSmoothed.reset(currentSampleRate(), 0.015);
        gainSmoothed.setCurrentAndTargetValue(juce::Decibels::decibelsToGain(gainDb->get()));
    }

    void UtilityProcessor::releaseResources() {}

    void UtilityProcessor::processBlock(juce::AudioBuffer<float> &buffer, juce::MidiBuffer &)
    {
        juce::ScopedNoDenormals noDenormals;
        if (bypass->get())
        {
            return;
        }

        const int numChannels = buffer.getNumChannels();
        const int numSamples = buffer.getNumSamples();
        if (numChannels <= 0 || numSamples <= 0)
        {
            return;
        }

        gainSmoothed.setTargetValue(juce::Decibels::decibelsToGain(gainDb->get()));
        const float polarity = phaseInvert->get() ? -1.0f : 1.0f;
        const int mode = monoMode->getIndex();

        // Constant-power pan law for -100..+100% -> 0..pi/2
        const float panNorm = (panPercent->get() + 100.0f) * 0.005f;
        constexpr float halfPi = 1.5707963267948966f;
        const float leftPan = std::cos(panNorm * halfPi) * 1.41421356f;
        const float rightPan = std::sin(panNorm * halfPi) * 1.41421356f;

        if (numChannels == 1)
        {
            auto *ch0 = buffer.getWritePointer(0);
            for (int i = 0; i < numSamples; ++i)
            {
                ch0[i] *= gainSmoothed.getNextValue() * polarity;
            }
            return;
        }

        auto *left = buffer.getWritePointer(0);
        auto *right = buffer.getWritePointer(1);
        for (int i = 0; i < numSamples; ++i)
        {
            float l = left[i];
            float r = right[i];

            if (mode == 1) // Sum L+R
            {
                const float mono = 0.5f * (l + r);
                l = mono;
                r = mono;
            }
            else if (mode == 2) // Copy Left
            {
                r = l;
            }
            else if (mode == 3) // Copy Right
            {
                l = r;
            }

            const float g = gainSmoothed.getNextValue() * polarity;
            left[i] = l * g * leftPan;
            right[i] = r * g * rightPan;
        }
    }
} // namespace ducks::builtin
