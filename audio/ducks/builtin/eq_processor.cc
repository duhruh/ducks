#include "eq_processor.h"

#include <algorithm>
#include <cmath>

namespace ducks::builtin
{
    EqProcessor::EqProcessor()
        : BuiltinDspNode(kName, "Ducks EQ", "EQ")
    {
        addNodeParameter(highPassHz = new juce::AudioParameterFloat(
                         juce::ParameterID{"highpass", 1}, "High-Pass",
                         juce::NormalisableRange<float>(20.0f, 250.0f, 1.0f), 80.0f,
                         juce::AudioParameterFloatAttributes().withLabel("Hz")));
        addNodeParameter(lowGainDb = new juce::AudioParameterFloat(
                         juce::ParameterID{"low_gain", 1}, "Low Gain",
                         juce::NormalisableRange<float>(-12.0f, 12.0f, 0.1f), 2.0f,
                         juce::AudioParameterFloatAttributes().withLabel("dB")));
        addNodeParameter(midFreqHz = new juce::AudioParameterFloat(
                         juce::ParameterID{"mid_freq", 1}, "Mid Freq",
                         juce::NormalisableRange<float>(200.0f, 3000.0f, 1.0f), 350.0f,
                         juce::AudioParameterFloatAttributes().withLabel("Hz")));
        addNodeParameter(midGainDb = new juce::AudioParameterFloat(
                         juce::ParameterID{"mid_gain", 1}, "Mid Gain",
                         juce::NormalisableRange<float>(-12.0f, 12.0f, 0.1f), -2.0f,
                         juce::AudioParameterFloatAttributes().withLabel("dB")));
        addNodeParameter(highGainDb = new juce::AudioParameterFloat(
                         juce::ParameterID{"high_gain", 1}, "High Gain",
                         juce::NormalisableRange<float>(-12.0f, 12.0f, 0.1f), 2.5f,
                         juce::AudioParameterFloatAttributes().withLabel("dB")));
        addNodeParameter(outputGainDb = new juce::AudioParameterFloat(
                         juce::ParameterID{"output", 1}, "Output",
                         juce::NormalisableRange<float>(-12.0f, 12.0f, 0.1f), 0.0f,
                         juce::AudioParameterFloatAttributes().withLabel("dB")));
        addNodeParameter(bypass = new juce::AudioParameterBool(
                         juce::ParameterID{"bypass", 1}, "Bypass", false));
    }

    void EqProcessor::updateFiltersIfNeeded(bool force)
    {
        const double sr = currentSampleRate();
        const float hpf = highPassHz->get();
        const float lowG = lowGainDb->get();
        const float midF = std::min(midFreqHz->get(), static_cast<float>(sr * 0.45));
        const float midG = midGainDb->get();
        const float highG = highGainDb->get();

        const bool changed = force ||
                             std::abs(sr - lastSampleRate) > 0.5 ||
                             std::abs(hpf - lastHpf) > 0.1f ||
                             std::abs(lowG - lastLowGain) > 0.01f ||
                             std::abs(midF - lastMidFreq) > 0.5f ||
                             std::abs(midG - lastMidGain) > 0.01f ||
                             std::abs(highG - lastHighGain) > 0.01f;
        if (!changed)
        {
            return;
        }

        lastSampleRate = sr;
        lastHpf = hpf;
        lastLowGain = lowG;
        lastMidFreq = midF;
        lastMidGain = midG;
        lastHighGain = highG;

        auto hpfCoeffs = juce::dsp::IIR::Coefficients<float>::makeHighPass(sr, hpf, 0.7071f);
        auto lowCoeffs = juce::dsp::IIR::Coefficients<float>::makeLowShelf(
            sr, 140.0f, 0.7071f, juce::Decibels::decibelsToGain(lowG));
        auto midCoeffs = juce::dsp::IIR::Coefficients<float>::makePeakFilter(
            sr, midF, 1.2f, juce::Decibels::decibelsToGain(midG));
        auto highCoeffs = juce::dsp::IIR::Coefficients<float>::makeHighShelf(
            sr, std::min(4500.0f, static_cast<float>(sr * 0.45)), 0.7071f,
            juce::Decibels::decibelsToGain(highG));

        for (int ch = 0; ch < kMaxChannels; ++ch)
        {
            hpfFilters[static_cast<size_t>(ch)].coefficients = hpfCoeffs;
            lowShelfFilters[static_cast<size_t>(ch)].coefficients = lowCoeffs;
            midPeakFilters[static_cast<size_t>(ch)].coefficients = midCoeffs;
            highShelfFilters[static_cast<size_t>(ch)].coefficients = highCoeffs;
        }
    }

    void EqProcessor::prepareToPlay(double sampleRate, int samplesPerBlock)
    {
        setCurrentSampleRate(sampleRate);
        juce::dsp::ProcessSpec spec{
            currentSampleRate(),
            static_cast<juce::uint32>(std::max(1, samplesPerBlock)),
            1,
        };
        for (int ch = 0; ch < kMaxChannels; ++ch)
        {
            hpfFilters[static_cast<size_t>(ch)].prepare(spec);
            hpfFilters[static_cast<size_t>(ch)].reset();
            lowShelfFilters[static_cast<size_t>(ch)].prepare(spec);
            lowShelfFilters[static_cast<size_t>(ch)].reset();
            midPeakFilters[static_cast<size_t>(ch)].prepare(spec);
            midPeakFilters[static_cast<size_t>(ch)].reset();
            highShelfFilters[static_cast<size_t>(ch)].prepare(spec);
            highShelfFilters[static_cast<size_t>(ch)].reset();
        }
        outGainSmoothed.reset(currentSampleRate(), 0.015);
        outGainSmoothed.setCurrentAndTargetValue(juce::Decibels::decibelsToGain(outputGainDb->get()));
        updateFiltersIfNeeded(true);
    }

    void EqProcessor::releaseResources() {}

    void EqProcessor::processBlock(juce::AudioBuffer<float> &buffer, juce::MidiBuffer &)
    {
        juce::ScopedNoDenormals noDenormals;
        if (bypass->get())
        {
            return;
        }

        updateFiltersIfNeeded(false);
        outGainSmoothed.setTargetValue(juce::Decibels::decibelsToGain(outputGainDb->get()));

        const int numChannels = std::min(buffer.getNumChannels(), kMaxChannels);
        const int numSamples = buffer.getNumSamples();
        for (int i = 0; i < numSamples; ++i)
        {
            const float outGain = outGainSmoothed.getNextValue();
            for (int ch = 0; ch < numChannels; ++ch)
            {
                const auto idx = static_cast<size_t>(ch);
                float sample = buffer.getSample(ch, i);
                sample = hpfFilters[idx].processSample(sample);
                sample = lowShelfFilters[idx].processSample(sample);
                sample = midPeakFilters[idx].processSample(sample);
                sample = highShelfFilters[idx].processSample(sample);
                buffer.setSample(ch, i, sample * outGain);
            }
        }
    }
} // namespace ducks::builtin
