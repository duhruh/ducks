#include "deesser_processor.h"

#include <algorithm>
#include <cmath>

namespace ducks::builtin
{
    DeEsserProcessor::DeEsserProcessor()
        : BuiltinDspNode(kName, "Ducks De-Esser", "Dynamics")
    {
        addNodeParameter(thresholdDb = new juce::AudioParameterFloat(
                         juce::ParameterID{"threshold", 1}, "Threshold",
                         juce::NormalisableRange<float>(-45.0f, 0.0f, 0.1f), -22.0f,
                         juce::AudioParameterFloatAttributes().withLabel("dB")));
        addNodeParameter(frequencyHz = new juce::AudioParameterFloat(
                         juce::ParameterID{"frequency", 1}, "Frequency",
                         juce::NormalisableRange<float>(4000.0f, 10000.0f, 50.0f), 6500.0f,
                         juce::AudioParameterFloatAttributes().withLabel("Hz")));
        addNodeParameter(rangeDb = new juce::AudioParameterFloat(
                         juce::ParameterID{"range", 1}, "Range",
                         juce::NormalisableRange<float>(0.0f, 15.0f, 0.1f), 6.0f,
                         juce::AudioParameterFloatAttributes().withLabel("dB")));
        addNodeParameter(bypass = new juce::AudioParameterBool(
                         juce::ParameterID{"bypass", 1}, "Bypass", false));
    }

    void DeEsserProcessor::updateFiltersIfNeeded(bool force)
    {
        const double sr = currentSampleRate();
        const float freq = std::min(frequencyHz->get(), static_cast<float>(sr * 0.45));
        if (!force && std::abs(sr - lastSampleRate) < 0.5 && std::abs(freq - lastFreq) < 1.0f)
        {
            return;
        }
        lastSampleRate = sr;
        lastFreq = freq;
        auto coeffs = juce::dsp::IIR::Coefficients<float>::makeBandPass(sr, freq, 2.0f);
        for (int ch = 0; ch < kMaxChannels; ++ch)
        {
            bandFilters[static_cast<size_t>(ch)].coefficients = coeffs;
        }
    }

    void DeEsserProcessor::prepareToPlay(double sampleRate, int samplesPerBlock)
    {
        setCurrentSampleRate(sampleRate);
        juce::dsp::ProcessSpec spec{
            currentSampleRate(),
            static_cast<juce::uint32>(std::max(1, samplesPerBlock)),
            1,
        };
        for (int ch = 0; ch < kMaxChannels; ++ch)
        {
            bandFilters[static_cast<size_t>(ch)].prepare(spec);
            bandFilters[static_cast<size_t>(ch)].reset();
        }
        envelope = 0.0f;
        reductionDb = 0.0f;
        setGainReductionDb(0.0f);
        updateFiltersIfNeeded(true);
    }

    void DeEsserProcessor::releaseResources() {}

    void DeEsserProcessor::processBlock(juce::AudioBuffer<float> &buffer, juce::MidiBuffer &)
    {
        juce::ScopedNoDenormals noDenormals;
        if (bypass->get())
        {
            setGainReductionDb(0.0f);
            return;
        }

        const int numChannels = std::min(buffer.getNumChannels(), kMaxChannels);
        const int numSamples = buffer.getNumSamples();
        if (numChannels <= 0 || numSamples <= 0)
        {
            return;
        }

        updateFiltersIfNeeded(false);

        const float sr = static_cast<float>(currentSampleRate());
        const float threshDb = thresholdDb->get();
        const float maxRedDb = rangeDb->get();
        const float envAtk = std::exp(-1.0f / (0.001f * sr));
        const float envRel = std::exp(-1.0f / (0.040f * sr));
        const float gainAtk = std::exp(-1.0f / (0.002f * sr));
        const float gainRel = std::exp(-1.0f / (0.060f * sr));

        auto *const *channels = buffer.getArrayOfWritePointers();

        for (int i = 0; i < numSamples; ++i)
        {
            std::array<float, kMaxChannels> bandSamples{};
            float scPeak = 0.0f;
            for (int ch = 0; ch < numChannels; ++ch)
            {
                const float bp = bandFilters[static_cast<size_t>(ch)].processSample(channels[ch][i]);
                bandSamples[static_cast<size_t>(ch)] = bp;
                scPeak = std::max(scPeak, std::abs(bp));
            }

            if (scPeak > envelope)
            {
                envelope = envAtk * envelope + (1.0f - envAtk) * scPeak;
            }
            else
            {
                envelope = envRel * envelope + (1.0f - envRel) * scPeak;
            }

            const float scDb = juce::Decibels::gainToDecibels(envelope, -96.0f);
            float targetRedDb = 0.0f;
            if (scDb > threshDb)
            {
                targetRedDb = std::min(maxRedDb, (scDb - threshDb) * 0.75f);
            }

            const float coeff = (targetRedDb > reductionDb) ? gainAtk : gainRel;
            reductionDb = coeff * reductionDb + (1.0f - coeff) * targetRedDb;

            const float bandGain = juce::Decibels::decibelsToGain(-reductionDb);
            const float subtractScale = 1.0f - bandGain;

            for (int ch = 0; ch < numChannels; ++ch)
            {
                channels[ch][i] -= subtractScale * bandSamples[static_cast<size_t>(ch)];
            }
        }
        setGainReductionDb(std::max(0.0f, reductionDb));
    }
} // namespace ducks::builtin
