#include "audio/native/builtin/limiter_processor.h"

#include <algorithm>
#include <cmath>

namespace ducks::native::builtin
{
    LimiterProcessor::LimiterProcessor()
        : BuiltinDspNode(kName, "Ducks Limiter", "Dynamics")
    {
        inputGainDb_ = addFloatParam("input_gain", "Input Gain", -6.0f, 18.0f, 0.1f, 0.0f, "dB");
        ceilingDb_ = addFloatParam("ceiling", "Ceiling", -12.0f, 0.0f, 0.1f, -1.0f, "dB");
        releaseMs_ = addFloatParam("release", "Release", 10.0f, 300.0f, 1.0f, 80.0f, "ms");
        bypass_ = addBoolParam("bypass", "Bypass", false);
    }

    void LimiterProcessor::prepare(double sampleRate, int)
    {
        setCurrentSampleRate(sampleRate);
        lookaheadSamples_ = std::max(1, static_cast<int>(std::lround(currentSampleRate() * 0.003)));
        for (auto &line : delayLines_)
        {
            line.assign(static_cast<std::size_t>(lookaheadSamples_), 0.0f);
        }
        writePos_ = 0;
        currentGain_ = 1.0f;
        setGainReductionDb(0.0f);
        setLatencySamples(lookaheadSamples_);
    }

    void LimiterProcessor::release() {}

    void LimiterProcessor::process(AudioBuffer &buffer, MidiBuffer &)
    {
        if (bypass_->get())
        {
            setGainReductionDb(0.0f);
            return;
        }

        const int numChannels = std::min(buffer.getNumChannels(), kMaxChannels);
        const int numSamples = buffer.getNumSamples();
        if (numChannels <= 0 || numSamples <= 0 || lookaheadSamples_ <= 0)
        {
            return;
        }

        const float sr = static_cast<float>(currentSampleRate());
        const float inGain = dbToGain(inputGainDb_->get());
        const float ceiling = dbToGain(ceilingDb_->get());
        const float relCoeff = std::exp(-1.0f / (std::max(10.0f, releaseMs_->get()) * 0.001f * sr));

        float *const *channels = buffer.getArrayOfWritePointers();

        for (int i = 0; i < numSamples; ++i)
        {
            float incomingPeak = 0.0f;
            for (int ch = 0; ch < numChannels; ++ch)
            {
                const float driven = channels[ch][i] * inGain;
                incomingPeak = std::max(incomingPeak, std::abs(driven));
                const float delayed = delayLines_[static_cast<std::size_t>(ch)][static_cast<std::size_t>(writePos_)];
                delayLines_[static_cast<std::size_t>(ch)][static_cast<std::size_t>(writePos_)] = driven;
                channels[ch][i] = delayed;
            }

            writePos_ = (writePos_ + 1) % lookaheadSamples_;

            float windowPeak = incomingPeak;
            for (int ch = 0; ch < numChannels; ++ch)
            {
                for (float s : delayLines_[static_cast<std::size_t>(ch)])
                {
                    windowPeak = std::max(windowPeak, std::abs(s));
                }
            }

            const float requiredGain = (windowPeak > ceiling && windowPeak > 1e-9f)
                                           ? (ceiling / windowPeak)
                                           : 1.0f;

            if (requiredGain < currentGain_)
            {
                currentGain_ = requiredGain;
            }
            else
            {
                currentGain_ = relCoeff * currentGain_ + (1.0f - relCoeff) * requiredGain;
            }

            float outPeak = 0.0f;
            for (int ch = 0; ch < numChannels; ++ch)
            {
                outPeak = std::max(outPeak, std::abs(channels[ch][i] * currentGain_));
            }
            const float finalGain = (outPeak > ceiling && outPeak > 1e-9f)
                                        ? (currentGain_ * (ceiling / outPeak))
                                        : currentGain_;

            for (int ch = 0; ch < numChannels; ++ch)
            {
                channels[ch][i] = std::clamp(channels[ch][i] * finalGain, -ceiling, ceiling);
            }
        }
        const float grDb = -gainToDb(std::max(currentGain_, 1e-5f));
        setGainReductionDb(std::max(0.0f, grDb));
    }
} // namespace ducks::native::builtin
