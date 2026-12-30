#pragma once

#include "audio/native/builtin/builtin_dsp_node.h"

namespace ducks::native::builtin
{
    class GateProcessor final : public BuiltinDspNode
    {
    public:
        static constexpr const char *kName = "Ducks Gate";

        GateProcessor();

        void prepare(double sampleRate, int maxBlockSize) override;
        void release() override;
        void process(AudioBuffer &buffer, MidiBuffer &midi) override;

    private:
        FloatParam *threshold_ = nullptr;
        FloatParam *range_ = nullptr;
        FloatParam *ratio_ = nullptr;
        FloatParam *attackMs_ = nullptr;
        FloatParam *holdMs_ = nullptr;
        FloatParam *releaseMs_ = nullptr;
        BoolParam *bypass_ = nullptr;

        float envelope_ = 0.0f;
        float gainDb_ = 0.0f;
        int holdSamplesRemaining_ = 0;
    };
} // namespace ducks::native::builtin
