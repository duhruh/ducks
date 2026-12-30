#pragma once

#include "audio/native/builtin/builtin_dsp_node.h"

namespace ducks::native::builtin
{
    class CompressorProcessor final : public BuiltinDspNode
    {
    public:
        static constexpr const char *kName = "Ducks Comp";

        CompressorProcessor();

        void prepare(double sampleRate, int maxBlockSize) override;
        void release() override;
        void process(AudioBuffer &buffer, MidiBuffer &midi) override;

    private:
        FloatParam *thresholdDb_ = nullptr;
        FloatParam *ratio_ = nullptr;
        FloatParam *attackMs_ = nullptr;
        FloatParam *releaseMs_ = nullptr;
        FloatParam *makeupDb_ = nullptr;
        FloatParam *mixPercent_ = nullptr;
        BoolParam *bypass_ = nullptr;

        float gainReductionDb_ = 0.0f;
    };
} // namespace ducks::native::builtin
