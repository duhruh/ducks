#pragma once

#include <array>
#include <vector>

#include "audio/engine/builtin/builtin_dsp_node.h"

namespace ducks::native::builtin
{
    class LimiterProcessor final : public BuiltinDspNode
    {
    public:
        static constexpr const char *kName = "Ducks Limiter";

        LimiterProcessor();

        void prepare(double sampleRate, int maxBlockSize) override;
        void release() override;
        void process(AudioBuffer &buffer, MidiBuffer &midi) override;

    private:
        FloatParam *inputGainDb_ = nullptr;
        FloatParam *ceilingDb_ = nullptr;
        FloatParam *releaseMs_ = nullptr;
        BoolParam *bypass_ = nullptr;

        static constexpr int kMaxChannels = 2;
        int lookaheadSamples_ = 144;
        std::array<std::vector<float>, kMaxChannels> delayLines_{};
        int writePos_ = 0;
        float currentGain_ = 1.0f;
    };
} // namespace ducks::native::builtin
