#pragma once

#include <array>
#include <vector>

#include <juce_audio_basics/juce_audio_basics.h>
#include <juce_dsp/juce_dsp.h>

#include "builtin_dsp_node.h"

struct DenoiseState;

namespace ducks::builtin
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

        void prepareToPlay(double sampleRate, int samplesPerBlock) override;
        void releaseResources() override;
        void processBlock(juce::AudioBuffer<float> &buffer, juce::MidiBuffer &) override;

    private:
        void updateHighPassIfNeeded(bool force = false);
        void resetDspState();
        void processAiChannel(int ch, float *samples, int numSamples, float wet);
        void processStudioChannel(int ch, float *samples, int numSamples, float strength);

        juce::AudioParameterChoice *modeParam = nullptr;
        juce::AudioParameterFloat *strengthParam = nullptr;
        juce::AudioParameterFloat *highPassParam = nullptr;
        juce::AudioParameterBool *bypassParam = nullptr;

        static constexpr int kMaxChannels = 2;

        // Pre-high-pass filter (removes rumble before AI/spectral analysis)
        std::array<juce::dsp::IIR::Filter<float>, kMaxChannels> hpfFilters;
        float lastHpfHz = -1.0f;
        double lastSampleRate = 0.0;

        // AI mode (RNNoise v0.2, true stereo)
        std::array<DenoiseState *, kMaxChannels> rnnoiseStates{nullptr, nullptr};
        std::array<std::vector<float>, kMaxChannels> aiInputFifo;
        std::array<std::vector<float>, kMaxChannels> aiOutputFifo;
        std::array<std::vector<float>, kMaxChannels> aiDryDelay;
        std::array<int, kMaxChannels> aiDryWritePos{0, 0};
        std::array<juce::LagrangeInterpolator, kMaxChannels> inResamplers;
        std::array<juce::LagrangeInterpolator, kMaxChannels> outResamplers;
        std::array<std::vector<float>, kMaxChannels> resampleInScratch;

        // Studio mode (100% in-house STFT Spectral Wiener / MMSE)
        juce::dsp::FFT spectralFft;
        juce::dsp::WindowingFunction<float> spectralWindow;
        std::array<std::vector<float>, kMaxChannels> studioInputFifo;
        std::array<std::vector<float>, kMaxChannels> studioOutputAccum;
        std::array<std::vector<float>, kMaxChannels> studioOutputFifo;
        std::array<std::array<float, kSpectralBins>, kMaxChannels> noisePsd{};
        std::array<std::array<float, kSpectralBins>, kMaxChannels> prevGain{};
        std::array<bool, kMaxChannels> noiseInitialized{false, false};
        std::array<int, kMaxChannels> studioFrameCount{0, 0};
        std::array<float, kSpectralFftSize * 2> fftWork{};

        JUCE_DECLARE_NON_COPYABLE_WITH_LEAK_DETECTOR(DenoiseProcessor)
    };
} // namespace ducks::builtin
