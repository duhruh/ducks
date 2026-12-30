#include "audio/native/builtin/utility_processor.h"

#include <cmath>

namespace ducks::native::builtin
{
    UtilityProcessor::UtilityProcessor()
        : BuiltinDspNode(kName, "Ducks Utility", "Utility")
    {
        gainDb_ = addFloatParam("gain", "Gain", -24.0f, 24.0f, 0.1f, 0.0f, "dB");
        panPercent_ = addFloatParam("pan", "Pan", -100.0f, 100.0f, 1.0f, 0.0f, "%");
        monoMode_ = addChoiceParam("mono_mode", "Mono Mode",
                                   {"Stereo", "Sum L+R", "Copy Left", "Copy Right"}, 0);
        phaseInvert_ = addBoolParam("phase_invert", "Phase Invert", false);
        bypass_ = addBoolParam("bypass", "Bypass", false);
    }

    void UtilityProcessor::prepare(double sampleRate, int)
    {
        setCurrentSampleRate(sampleRate);
        gainSmoothed_.reset(currentSampleRate(), 0.015);
        gainSmoothed_.setCurrentAndTargetValue(dbToGain(gainDb_->get()));
    }

    void UtilityProcessor::release() {}

    void UtilityProcessor::process(AudioBuffer &buffer, MidiBuffer &)
    {
        if (bypass_->get())
        {
            return;
        }

        const int numChannels = buffer.getNumChannels();
        const int numSamples = buffer.getNumSamples();
        if (numChannels <= 0 || numSamples <= 0)
        {
            return;
        }

        gainSmoothed_.setTargetValue(dbToGain(gainDb_->get()));
        const float polarity = phaseInvert_->get() ? -1.0f : 1.0f;
        const int mode = monoMode_->getIndex();

        // Constant-power pan law for -100..+100% -> 0..pi/2
        const float panNorm = (panPercent_->get() + 100.0f) * 0.005f;
        constexpr float halfPi = 1.5707963267948966f;
        const float leftPan = std::cos(panNorm * halfPi) * 1.41421356f;
        const float rightPan = std::sin(panNorm * halfPi) * 1.41421356f;

        if (numChannels == 1)
        {
            float *ch0 = buffer.getWritePointer(0);
            for (int i = 0; i < numSamples; ++i)
            {
                ch0[i] *= gainSmoothed_.getNextValue() * polarity;
            }
            return;
        }

        float *left = buffer.getWritePointer(0);
        float *right = buffer.getWritePointer(1);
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

            const float g = gainSmoothed_.getNextValue() * polarity;
            left[i] = l * g * leftPan;
            right[i] = r * g * rightPan;
        }
    }
} // namespace ducks::native::builtin
