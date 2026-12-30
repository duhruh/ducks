#include "audio/native/builtin/compressor_processor.h"

#include <algorithm>
#include <cmath>

namespace ducks::native::builtin
{
    CompressorProcessor::CompressorProcessor()
        : BuiltinDspNode(kName, "Ducks Comp", "Dynamics")
    {
        thresholdDb_ = addFloatParam("threshold", "Threshold", -48.0f, 0.0f, 0.1f, -20.0f, "dB");
        ratio_ = addFloatParam("ratio", "Ratio", 1.0f, 12.0f, 0.1f, 3.2f, ":1");
        attackMs_ = addFloatParam("attack", "Attack", 1.0f, 80.0f, 0.5f, 10.0f, "ms");
        releaseMs_ = addFloatParam("release", "Release", 20.0f, 500.0f, 1.0f, 120.0f, "ms");
        makeupDb_ = addFloatParam("makeup", "Makeup", 0.0f, 24.0f, 0.1f, 6.0f, "dB");
        mixPercent_ = addFloatParam("mix", "Mix", 0.0f, 100.0f, 1.0f, 100.0f, "%");
        bypass_ = addBoolParam("bypass", "Bypass", false);
    }

    void CompressorProcessor::prepare(double sampleRate, int)
    {
        setCurrentSampleRate(sampleRate);
        gainReductionDb_ = 0.0f;
        setGainReductionDb(0.0f);
    }

    void CompressorProcessor::release() {}

    void CompressorProcessor::process(AudioBuffer &buffer, MidiBuffer &)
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
        const float thresh = thresholdDb_->get();
        const float rat = std::max(1.0f, ratio_->get());
        const float atkCoeff = std::exp(-1.0f / (std::max(1.0f, attackMs_->get()) * 0.001f * sr));
        const float relCoeff = std::exp(-1.0f / (std::max(10.0f, releaseMs_->get()) * 0.001f * sr));
        const float makeupLin = dbToGain(makeupDb_->get());
        const float wet = mixPercent_->get() * 0.01f;
        const float dry = 1.0f - wet;

        constexpr float kneeWidth = 6.0f;
        const float halfKnee = kneeWidth * 0.5f;
        const float slope = 1.0f - (1.0f / rat);

        float *const *channels = buffer.getArrayOfWritePointers();

        for (int i = 0; i < numSamples; ++i)
        {
            float peak = 0.0f;
            for (int ch = 0; ch < numChannels; ++ch)
            {
                peak = std::max(peak, std::abs(channels[ch][i]));
            }

            const float inputDb = gainToDb(peak, -96.0f);
            const float diff = inputDb - thresh;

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

            const float coeff = (targetGrDb > gainReductionDb_) ? atkCoeff : relCoeff;
            gainReductionDb_ = coeff * gainReductionDb_ + (1.0f - coeff) * targetGrDb;
            if (gainReductionDb_ < 1e-12f)
            {
                gainReductionDb_ = 0.0f;
            }

            const float compGain = dbToGain(-gainReductionDb_) * makeupLin;
            const float blendedGain = dry + wet * compGain;

            for (int ch = 0; ch < numChannels; ++ch)
            {
                channels[ch][i] *= blendedGain;
            }
        }
        setGainReductionDb(std::max(0.0f, gainReductionDb_));
    }
} // namespace ducks::native::builtin
