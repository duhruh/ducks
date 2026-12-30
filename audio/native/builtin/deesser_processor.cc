#include "audio/native/builtin/deesser_processor.h"

#include <algorithm>
#include <cmath>

namespace ducks::native::builtin
{
    DeEsserProcessor::DeEsserProcessor()
        : BuiltinDspNode(kName, "Ducks De-Esser", "Dynamics")
    {
        thresholdDb_ = addFloatParam("threshold", "Threshold", -45.0f, 0.0f, 0.1f, -22.0f, "dB");
        frequencyHz_ = addFloatParam("frequency", "Frequency", 4000.0f, 10000.0f, 50.0f, 6500.0f, "Hz");
        rangeDb_ = addFloatParam("range", "Range", 0.0f, 15.0f, 0.1f, 6.0f, "dB");
        bypass_ = addBoolParam("bypass", "Bypass", false);
    }

    void DeEsserProcessor::updateFiltersIfNeeded(bool force)
    {
        const double sr = currentSampleRate();
        const float freq = std::min(frequencyHz_->get(), static_cast<float>(sr * 0.45));
        if (!force && std::abs(sr - lastSampleRate_) < 0.5 && std::abs(freq - lastFreq_) < 1.0f)
        {
            return;
        }
        lastSampleRate_ = sr;
        lastFreq_ = freq;
        const auto coeffs = BiquadCoeffs::makeBandPass(sr, freq, 2.0f);
        for (int ch = 0; ch < kMaxChannels; ++ch)
        {
            bandFilters_[static_cast<std::size_t>(ch)].setCoeffs(coeffs);
        }
    }

    void DeEsserProcessor::prepare(double sampleRate, int)
    {
        setCurrentSampleRate(sampleRate);
        for (int ch = 0; ch < kMaxChannels; ++ch)
        {
            bandFilters_[static_cast<std::size_t>(ch)].reset();
        }
        envelope_ = 0.0f;
        reductionDb_ = 0.0f;
        setGainReductionDb(0.0f);
        updateFiltersIfNeeded(true);
    }

    void DeEsserProcessor::release() {}

    void DeEsserProcessor::process(AudioBuffer &buffer, MidiBuffer &)
    {
        if (bypass_->get())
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
        const float threshDb = thresholdDb_->get();
        const float maxRedDb = rangeDb_->get();
        const float envAtk = std::exp(-1.0f / (0.001f * sr));
        const float envRel = std::exp(-1.0f / (0.040f * sr));
        const float gainAtk = std::exp(-1.0f / (0.002f * sr));
        const float gainRel = std::exp(-1.0f / (0.060f * sr));

        float *const *channels = buffer.getArrayOfWritePointers();

        for (int i = 0; i < numSamples; ++i)
        {
            std::array<float, kMaxChannels> bandSamples{};
            float scPeak = 0.0f;
            for (int ch = 0; ch < numChannels; ++ch)
            {
                const float bp = bandFilters_[static_cast<std::size_t>(ch)].processSample(channels[ch][i]);
                bandSamples[static_cast<std::size_t>(ch)] = bp;
                scPeak = std::max(scPeak, std::abs(bp));
            }

            if (scPeak > envelope_)
            {
                envelope_ = envAtk * envelope_ + (1.0f - envAtk) * scPeak;
            }
            else
            {
                envelope_ = envRel * envelope_ + (1.0f - envRel) * scPeak;
            }
            if (envelope_ < 1e-20f)
            {
                envelope_ = 0.0f;
            }

            const float scDb = gainToDb(envelope_, -96.0f);
            float targetRedDb = 0.0f;
            if (scDb > threshDb)
            {
                targetRedDb = std::min(maxRedDb, (scDb - threshDb) * 0.75f);
            }

            const float coeff = (targetRedDb > reductionDb_) ? gainAtk : gainRel;
            reductionDb_ = coeff * reductionDb_ + (1.0f - coeff) * targetRedDb;
            if (reductionDb_ < 1e-12f)
            {
                reductionDb_ = 0.0f;
            }

            const float bandGain = dbToGain(-reductionDb_);
            const float subtractScale = 1.0f - bandGain;

            for (int ch = 0; ch < numChannels; ++ch)
            {
                channels[ch][i] -= subtractScale * bandSamples[static_cast<std::size_t>(ch)];
            }
        }
        setGainReductionDb(std::max(0.0f, reductionDb_));
    }
} // namespace ducks::native::builtin
