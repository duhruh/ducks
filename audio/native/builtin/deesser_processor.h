#pragma once

#include <array>

#include "audio/native/builtin/biquad.h"
#include "audio/native/builtin/builtin_dsp_node.h"

namespace ducks::native::builtin
{
    class DeEsserProcessor final : public BuiltinDspNode
    {
    public:
        static constexpr const char *kName = "Ducks De-Esser";

        DeEsserProcessor();

        void prepare(double sampleRate, int maxBlockSize) override;
        void release() override;
        void process(AudioBuffer &buffer, MidiBuffer &midi) override;

    private:
        void updateFiltersIfNeeded(bool force = false);

        FloatParam *thresholdDb_ = nullptr;
        FloatParam *frequencyHz_ = nullptr;
        FloatParam *rangeDb_ = nullptr;
        BoolParam *bypass_ = nullptr;

        static constexpr int kMaxChannels = 2;
        std::array<BiquadFilter, kMaxChannels> bandFilters_{};

        float lastFreq_ = -1.0f;
        double lastSampleRate_ = 0.0;
        float envelope_ = 0.0f;
        float reductionDb_ = 0.0f;
    };
} // namespace ducks::native::builtin
