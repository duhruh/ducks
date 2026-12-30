#pragma once

#include "audio/native/builtin/biquad.h"
#include "audio/native/builtin/builtin_dsp_node.h"

namespace ducks::native::builtin
{
    class UtilityProcessor final : public BuiltinDspNode
    {
    public:
        static constexpr const char *kName = "Ducks Utility";

        UtilityProcessor();

        void prepare(double sampleRate, int maxBlockSize) override;
        void release() override;
        void process(AudioBuffer &buffer, MidiBuffer &midi) override;

    private:
        FloatParam *gainDb_ = nullptr;
        FloatParam *panPercent_ = nullptr;
        ChoiceParam *monoMode_ = nullptr;
        BoolParam *phaseInvert_ = nullptr;
        BoolParam *bypass_ = nullptr;

        SmoothedValue<float> gainSmoothed_{};
    };
} // namespace ducks::native::builtin
