#pragma once

#include <array>

#include "audio/engine/builtin/biquad.h"
#include "audio/engine/builtin/builtin_dsp_node.h"

namespace ducks::native::builtin
{
    class EqProcessor final : public BuiltinDspNode
    {
    public:
        static constexpr const char *kName = "Ducks EQ";

        EqProcessor();

        void prepare(double sampleRate, int maxBlockSize) override;
        void release() override;
        void process(AudioBuffer &buffer, MidiBuffer &midi) override;

    private:
        void updateFiltersIfNeeded(bool force = false);

        FloatParam *highPassHz_ = nullptr;
        FloatParam *lowGainDb_ = nullptr;
        FloatParam *midFreqHz_ = nullptr;
        FloatParam *midGainDb_ = nullptr;
        FloatParam *highGainDb_ = nullptr;
        FloatParam *outputGainDb_ = nullptr;
        BoolParam *bypass_ = nullptr;

        static constexpr int kMaxChannels = 2;
        std::array<BiquadFilter, kMaxChannels> hpfFilters_{};
        std::array<BiquadFilter, kMaxChannels> lowShelfFilters_{};
        std::array<BiquadFilter, kMaxChannels> midPeakFilters_{};
        std::array<BiquadFilter, kMaxChannels> highShelfFilters_{};

        float lastHpf_ = -1.0f;
        float lastLowGain_ = 999.0f;
        float lastMidFreq_ = -1.0f;
        float lastMidGain_ = 999.0f;
        float lastHighGain_ = 999.0f;
        double lastSampleRate_ = 0.0;
        SmoothedValue<float> outGainSmoothed_{};
    };
} // namespace ducks::native::builtin
