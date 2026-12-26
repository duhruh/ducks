#include "limiter_processor.h"

#include <algorithm>
#include <cmath>

namespace ducks::builtin
{
    LimiterProcessor::LimiterProcessor()
        : BuiltinDspNode(kName, "Ducks Limiter", "Dynamics")
    {
        addNodeParameter(inputGainDb = new juce::AudioParameterFloat(
                         juce::ParameterID{"input_gain", 1}, "Input Gain",
                         juce::NormalisableRange<float>(-6.0f, 18.0f, 0.1f), 0.0f,
                         juce::AudioParameterFloatAttributes().withLabel("dB")));
        addNodeParameter(ceilingDb = new juce::AudioParameterFloat(
                         juce::ParameterID{"ceiling", 1}, "Ceiling",
                         juce::NormalisableRange<float>(-12.0f, 0.0f, 0.1f), -1.0f,
                         juce::AudioParameterFloatAttributes().withLabel("dB")));
        addNodeParameter(releaseMs = new juce::AudioParameterFloat(
                         juce::ParameterID{"release", 1}, "Release",
                         juce::NormalisableRange<float>(10.0f, 300.0f, 1.0f), 80.0f,
                         juce::AudioParameterFloatAttributes().withLabel("ms")));
        addNodeParameter(bypass = new juce::AudioParameterBool(
                         juce::ParameterID{"bypass", 1}, "Bypass", false));
    }

    void LimiterProcessor::prepareToPlay(double sampleRate, int)
    {
        setCurrentSampleRate(sampleRate);
        lookaheadSamples = std::max(1, static_cast<int>(std::lround(currentSampleRate() * 0.003)));
        for (auto &line : delayLines)
        {
            line.assign(static_cast<size_t>(lookaheadSamples), 0.0f);
        }
        writePos = 0;
        currentGain = 1.0f;
        setGainReductionDb(0.0f);
        setLatencySamples(lookaheadSamples);
    }

    void LimiterProcessor::releaseResources() {}

    void LimiterProcessor::processBlock(juce::AudioBuffer<float> &buffer, juce::MidiBuffer &)
    {
        juce::ScopedNoDenormals noDenormals;
        if (bypass->get())
        {
            setGainReductionDb(0.0f);
            return;
        }

        const int numChannels = std::min(buffer.getNumChannels(), kMaxChannels);
        const int numSamples = buffer.getNumSamples();
        if (numChannels <= 0 || numSamples <= 0 || lookaheadSamples <= 0)
        {
            return;
        }

        const float sr = static_cast<float>(currentSampleRate());
        const float inGain = juce::Decibels::decibelsToGain(inputGainDb->get());
        const float ceiling = juce::Decibels::decibelsToGain(ceilingDb->get());
        const float relCoeff = std::exp(-1.0f / (std::max(10.0f, releaseMs->get()) * 0.001f * sr));

        auto *const *channels = buffer.getArrayOfWritePointers();

        for (int i = 0; i < numSamples; ++i)
        {
            // Push new gain-adjusted samples into lookahead delay line
            float incomingPeak = 0.0f;
            for (int ch = 0; ch < numChannels; ++ch)
            {
                const float driven = channels[ch][i] * inGain;
                incomingPeak = std::max(incomingPeak, std::abs(driven));
                const float delayed = delayLines[static_cast<size_t>(ch)][static_cast<size_t>(writePos)];
                delayLines[static_cast<size_t>(ch)][static_cast<size_t>(writePos)] = driven;
                channels[ch][i] = delayed;
            }

            // Advance circular index
            writePos = (writePos + 1) % lookaheadSamples;

            // Compute peak across the entire lookahead window
            float windowPeak = incomingPeak;
            for (int ch = 0; ch < numChannels; ++ch)
            {
                for (float s : delayLines[static_cast<size_t>(ch)])
                {
                    windowPeak = std::max(windowPeak, std::abs(s));
                }
            }

            const float requiredGain = (windowPeak > ceiling && windowPeak > 1e-9f)
                                           ? (ceiling / windowPeak)
                                           : 1.0f;

            if (requiredGain < currentGain)
            {
                currentGain = requiredGain;
            }
            else
            {
                currentGain = relCoeff * currentGain + (1.0f - relCoeff) * requiredGain;
            }

            // Hard safety clamp on delayed output so ceiling is strictly respected
            float outPeak = 0.0f;
            for (int ch = 0; ch < numChannels; ++ch)
            {
                outPeak = std::max(outPeak, std::abs(channels[ch][i] * currentGain));
            }
            const float finalGain = (outPeak > ceiling && outPeak > 1e-9f)
                                        ? (currentGain * (ceiling / outPeak))
                                        : currentGain;

            for (int ch = 0; ch < numChannels; ++ch)
            {
                channels[ch][i] = std::clamp(channels[ch][i] * finalGain, -ceiling, ceiling);
            }
        }
        const float grDb = -juce::Decibels::gainToDecibels(std::max(currentGain, 1e-5f));
        setGainReductionDb(std::max(0.0f, grDb));
    }
} // namespace ducks::builtin
