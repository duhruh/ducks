#include "audio/native/builtin/eq_processor.h"

#include <algorithm>
#include <cmath>

namespace ducks::native::builtin
{
    EqProcessor::EqProcessor()
        : BuiltinDspNode(kName, "Ducks EQ", "EQ")
    {
        highPassHz_ = addFloatParam("highpass", "High-Pass", 20.0f, 250.0f, 1.0f, 80.0f, "Hz");
        lowGainDb_ = addFloatParam("low_gain", "Low Gain", -12.0f, 12.0f, 0.1f, 2.0f, "dB");
        midFreqHz_ = addFloatParam("mid_freq", "Mid Freq", 200.0f, 3000.0f, 1.0f, 350.0f, "Hz");
        midGainDb_ = addFloatParam("mid_gain", "Mid Gain", -12.0f, 12.0f, 0.1f, -2.0f, "dB");
        highGainDb_ = addFloatParam("high_gain", "High Gain", -12.0f, 12.0f, 0.1f, 2.5f, "dB");
        outputGainDb_ = addFloatParam("output", "Output", -12.0f, 12.0f, 0.1f, 0.0f, "dB");
        bypass_ = addBoolParam("bypass", "Bypass", false);
    }

    void EqProcessor::updateFiltersIfNeeded(bool force)
    {
        const double sr = currentSampleRate();
        const float hpf = highPassHz_->get();
        const float lowG = lowGainDb_->get();
        const float midF = std::min(midFreqHz_->get(), static_cast<float>(sr * 0.45));
        const float midG = midGainDb_->get();
        const float highG = highGainDb_->get();

        const bool changed = force ||
                             std::abs(sr - lastSampleRate_) > 0.5 ||
                             std::abs(hpf - lastHpf_) > 0.1f ||
                             std::abs(lowG - lastLowGain_) > 0.01f ||
                             std::abs(midF - lastMidFreq_) > 0.5f ||
                             std::abs(midG - lastMidGain_) > 0.01f ||
                             std::abs(highG - lastHighGain_) > 0.01f;
        if (!changed)
        {
            return;
        }

        lastSampleRate_ = sr;
        lastHpf_ = hpf;
        lastLowGain_ = lowG;
        lastMidFreq_ = midF;
        lastMidGain_ = midG;
        lastHighGain_ = highG;

        const auto hpfCoeffs = BiquadCoeffs::makeHighPass(sr, hpf, 0.7071f);
        const auto lowCoeffs = BiquadCoeffs::makeLowShelf(sr, 140.0f, 0.7071f, dbToGain(lowG));
        const auto midCoeffs = BiquadCoeffs::makePeakFilter(sr, midF, 1.2f, dbToGain(midG));
        const auto highCoeffs = BiquadCoeffs::makeHighShelf(
            sr, std::min(4500.0f, static_cast<float>(sr * 0.45)), 0.7071f, dbToGain(highG));

        for (int ch = 0; ch < kMaxChannels; ++ch)
        {
            const auto idx = static_cast<std::size_t>(ch);
            hpfFilters_[idx].setCoeffs(hpfCoeffs);
            lowShelfFilters_[idx].setCoeffs(lowCoeffs);
            midPeakFilters_[idx].setCoeffs(midCoeffs);
            highShelfFilters_[idx].setCoeffs(highCoeffs);
        }
    }

    void EqProcessor::prepare(double sampleRate, int)
    {
        setCurrentSampleRate(sampleRate);
        for (int ch = 0; ch < kMaxChannels; ++ch)
        {
            const auto idx = static_cast<std::size_t>(ch);
            hpfFilters_[idx].reset();
            lowShelfFilters_[idx].reset();
            midPeakFilters_[idx].reset();
            highShelfFilters_[idx].reset();
        }
        outGainSmoothed_.reset(currentSampleRate(), 0.015);
        outGainSmoothed_.setCurrentAndTargetValue(dbToGain(outputGainDb_->get()));
        updateFiltersIfNeeded(true);
    }

    void EqProcessor::release() {}

    void EqProcessor::process(AudioBuffer &buffer, MidiBuffer &)
    {
        if (bypass_->get())
        {
            return;
        }

        updateFiltersIfNeeded(false);
        outGainSmoothed_.setTargetValue(dbToGain(outputGainDb_->get()));

        const int numChannels = std::min(buffer.getNumChannels(), kMaxChannels);
        const int numSamples = buffer.getNumSamples();
        for (int i = 0; i < numSamples; ++i)
        {
            const float outGain = outGainSmoothed_.getNextValue();
            for (int ch = 0; ch < numChannels; ++ch)
            {
                const auto idx = static_cast<std::size_t>(ch);
                float sample = buffer.getSample(ch, i);
                sample = hpfFilters_[idx].processSample(sample);
                sample = lowShelfFilters_[idx].processSample(sample);
                sample = midPeakFilters_[idx].processSample(sample);
                sample = highShelfFilters_[idx].processSample(sample);
                buffer.setSample(ch, i, sample * outGain);
            }
        }
    }
} // namespace ducks::native::builtin
