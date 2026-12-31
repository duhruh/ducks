#pragma once

#include <array>
#include <complex>
#include <deque>
#include <vector>

#include "audio/native/builtin/biquad.h"
#include "audio/native/builtin/builtin_dsp_node.h"

struct DenoiseState;

namespace ducks::native::builtin
{
    class DenoiseProcessor final : public BuiltinDspNode
    {
    public:
        static constexpr const char *kName = "Ducks Denoise";
        static constexpr int kRnnoiseFrameSize = 480;
        static constexpr int kSpectralFftOrder = 9;
        static constexpr int kSpectralFftSize = 1 << kSpectralFftOrder; // 512
        static constexpr int kSpectralHopSize = kSpectralFftSize / 2;   // 256
        static constexpr int kSpectralBins = kSpectralFftSize / 2 + 1;  // 257

        DenoiseProcessor();
        ~DenoiseProcessor() override;

        void prepare(double sampleRate, int maxBlockSize) override;
        void release() override;
        void process(AudioBuffer &buffer, MidiBuffer &midi) override;

    private:
        void updateHighPassIfNeeded(bool force = false);
        void resetDspState();
        void processAiChannel(int ch, float *samples, int numSamples, float wet);
        void processStudioChannel(int ch, float *samples, int numSamples, float strength);

        ChoiceParam *modeParam_ = nullptr;
        FloatParam *strengthParam_ = nullptr;
        FloatParam *highPassParam_ = nullptr;
        BoolParam *bypassParam_ = nullptr;

        static constexpr int kMaxChannels = 2;

        // Pre-high-pass filter (removes rumble before AI/spectral analysis)
        std::array<BiquadFilter, kMaxChannels> hpfFilters_{};
        float lastHpfHz_ = -1.0f;
        double lastSampleRate_ = 0.0;

        // AI mode (RNNoise v0.2, true stereo)
        std::array<DenoiseState *, kMaxChannels> rnnoiseStates_{nullptr, nullptr};
        std::array<std::deque<float>, kMaxChannels> aiInputFifo_{};
        std::array<std::deque<float>, kMaxChannels> aiOutputFifo_{};
        std::array<std::vector<float>, kMaxChannels> aiDryDelay_{};
        std::array<int, kMaxChannels> aiDryWritePos_{0, 0};
        std::array<float, kMaxChannels> lastAiWetSample_{0.0f, 0.0f};
        std::array<std::deque<float>, kMaxChannels> resampleInScratch_{};
        std::array<std::deque<float>, kMaxChannels> resampleOutScratch_{};
        std::array<double, kMaxChannels> resampleInPhase_{0.0, 0.0};
        std::array<double, kMaxChannels> resampleOutPhase_{0.0, 0.0};

        // Studio mode (100% in-house STFT Spectral Wiener / MMSE using PocketFFT)
        std::array<float, kSpectralFftSize> spectralWindow_{};
        std::array<std::deque<float>, kMaxChannels> studioInputFifo_{};
        std::array<std::vector<float>, kMaxChannels> studioOutputAccum_{};
        std::array<std::deque<float>, kMaxChannels> studioOutputFifo_{};
        std::array<std::array<float, kSpectralBins>, kMaxChannels> noisePsd_{};
        std::array<std::array<float, kSpectralBins>, kMaxChannels> prevGain_{};
        std::array<bool, kMaxChannels> noiseInitialized_{false, false};
        std::array<int, kMaxChannels> studioFrameCount_{0, 0};
        std::array<float, kSpectralFftSize> fftRealWork_{};
        std::array<std::complex<float>, kSpectralBins> fftComplexWork_{};
    };
} // namespace ducks::native::builtin
