#include "audio/engine/builtin/gate_processor.h"

#include <algorithm>
#include <cmath>

namespace ducks::native::builtin
{
    GateProcessor::GateProcessor()
        : BuiltinDspNode(kName, "Ducks Gate", "Dynamics")
    {
        threshold_ = addFloatParam("threshold", "Threshold", -70.0f, 0.0f, 0.1f, -42.0f, "dB");
        range_ = addFloatParam("range", "Range", -60.0f, 0.0f, 0.1f, -24.0f, "dB");
        ratio_ = addFloatParam("ratio", "Ratio", 1.5f, 10.0f, 0.1f, 3.0f, ":1");
        attackMs_ = addFloatParam("attack", "Attack", 0.5f, 50.0f, 0.1f, 4.0f, "ms");
        holdMs_ = addFloatParam("hold", "Hold", 0.0f, 400.0f, 1.0f, 80.0f, "ms");
        releaseMs_ = addFloatParam("release", "Release", 20.0f, 600.0f, 1.0f, 160.0f, "ms");
        bypass_ = addBoolParam("bypass", "Bypass", false);
    }

    void GateProcessor::prepare(double sampleRate, int)
    {
        setCurrentSampleRate(sampleRate);
        envelope_ = 0.0f;
        gainDb_ = 0.0f;
        holdSamplesRemaining_ = 0;
        setGainReductionDb(0.0f);
    }

    void GateProcessor::release() {}

    void GateProcessor::process(AudioBuffer &buffer, MidiBuffer &)
    {
        if (bypass_->get())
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
        const float threshDb = threshold_->get();
        const float floorDb = range_->get();
        const float expRatio = ratio_->get();
        const float atkCoeff = std::exp(-1.0f / (std::max(0.5f, attackMs_->get()) * 0.001f * sr));
        const float relCoeff = std::exp(-1.0f / (std::max(5.0f, releaseMs_->get()) * 0.001f * sr));
        const int holdSamples = static_cast<int>(holdMs_->get() * 0.001f * sr);
        const float envAtk = std::exp(-1.0f / (0.002f * sr));
        const float envRel = std::exp(-1.0f / (0.045f * sr));

        float *const *channels = buffer.getArrayOfWritePointers();

        for (int i = 0; i < numSamples; ++i)
        {
            float peak = 0.0f;
            for (int ch = 0; ch < numChannels; ++ch)
            {
                peak = std::max(peak, std::abs(channels[ch][i]));
            }

            if (peak > envelope_)
            {
                envelope_ = envAtk * envelope_ + (1.0f - envAtk) * peak;
            }
            else
            {
                envelope_ = envRel * envelope_ + (1.0f - envRel) * peak;
            }
            if (envelope_ < 1e-20f)
            {
                envelope_ = 0.0f;
            }

            const float levelDb = gainToDb(envelope_, -100.0f);
            float targetGainDb = 0.0f;
            if (levelDb >= threshDb)
            {
                holdSamplesRemaining_ = holdSamples;
                targetGainDb = 0.0f;
            }
            else if (holdSamplesRemaining_ > 0)
            {
                --holdSamplesRemaining_;
                targetGainDb = 0.0f;
            }
            else
            {
                const float belowDb = threshDb - levelDb;
                const float reductionDb = belowDb * (expRatio - 1.0f);
                targetGainDb = std::max(floorDb, -reductionDb);
            }

            const float coeff = (targetGainDb > gainDb_) ? atkCoeff : relCoeff;
            gainDb_ = coeff * gainDb_ + (1.0f - coeff) * targetGainDb;
            const float linGain = dbToGain(gainDb_, -100.0f);

            for (int ch = 0; ch < numChannels; ++ch)
            {
                channels[ch][i] *= linGain;
            }
        }
        setGainReductionDb(std::max(0.0f, -gainDb_));
    }
} // namespace ducks::native::builtin
