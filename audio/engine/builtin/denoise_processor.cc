#include "audio/engine/builtin/denoise_processor.h"

#include <algorithm>
#include <cmath>
#include <cstddef>
#include <cstring>

#include <pocketfft_hdronly.h>
#include <rnnoise.h>

namespace ducks::native::builtin
{
    namespace
    {
        constexpr double kTwoPi = 6.28318530717958647692;
    } // namespace

    DenoiseProcessor::DenoiseProcessor()
        : BuiltinDspNode(kName, "Ducks Denoise", "Restoration")
    {
        modeParam_ = addChoiceParam("mode", "Mode", {"AI", "Studio"}, 0);
        strengthParam_ = addFloatParam("strength", "Strength", 0.0f, 100.0f, 1.0f, 85.0f, "%");
        highPassParam_ = addFloatParam("highpass", "High-Pass", 20.0f, 200.0f, 1.0f, 75.0f, "Hz");
        bypassParam_ = addBoolParam("bypass", "Bypass", false);

        for (int i = 0; i < kSpectralFftSize; ++i)
        {
            const double phase = kTwoPi * static_cast<double>(i) / static_cast<double>(kSpectralFftSize - 1);
            spectralWindow_[static_cast<std::size_t>(i)] = static_cast<float>(0.5 * (1.0 - std::cos(phase)));
        }

        for (int ch = 0; ch < kMaxChannels; ++ch)
        {
            rnnoiseStates_[static_cast<std::size_t>(ch)] = rnnoise_create(nullptr);
        }
    }

    DenoiseProcessor::~DenoiseProcessor()
    {
        for (auto *&state : rnnoiseStates_)
        {
            if (state != nullptr)
            {
                rnnoise_destroy(state);
                state = nullptr;
            }
        }
    }

    void DenoiseProcessor::updateHighPassIfNeeded(bool force)
    {
        const double sr = currentSampleRate();
        const float hpf = std::min(highPassParam_->get(), static_cast<float>(sr * 0.4));
        if (!force && std::abs(sr - lastSampleRate_) < 0.5 && std::abs(hpf - lastHpfHz_) < 0.5f)
        {
            return;
        }
        lastSampleRate_ = sr;
        lastHpfHz_ = hpf;
        const auto coeffs = BiquadCoeffs::makeHighPass(sr, hpf, 0.7071f);
        for (int ch = 0; ch < kMaxChannels; ++ch)
        {
            hpfFilters_[static_cast<std::size_t>(ch)].setCoeffs(coeffs);
        }
    }

    void DenoiseProcessor::resetDspState()
    {
        const bool isNative48k = std::abs(currentSampleRate() - 48000.0) <= 1.0;
        const int dryLen = std::max(
            kRnnoiseFrameSize,
            static_cast<int>(std::lround(currentSampleRate() * (static_cast<double>(kRnnoiseFrameSize) / 48000.0))));
        // Add a small 16-sample cushion when resampling non-48kHz rates so rounding jitter
        // in ratioTo48k/ratioFrom48k never underflows aiOutputFifo_.
        const int initialWetPad = isNative48k ? dryLen : (dryLen + 16);

        for (int ch = 0; ch < kMaxChannels; ++ch)
        {
            const auto idx = static_cast<std::size_t>(ch);
            aiInputFifo_[idx].clear();
            aiOutputFifo_[idx].assign(static_cast<std::size_t>(initialWetPad), 0.0f);
            aiDryDelay_[idx].assign(static_cast<std::size_t>(dryLen), 0.0f);
            aiDryWritePos_[idx] = 0;
            lastAiWetSample_[idx] = 0.0f;
            resampleInScratch_[idx].clear();
            resampleOutScratch_[idx].clear();
            resampleInPhase_[idx] = 0.0;
            resampleOutPhase_[idx] = 0.0;

            studioInputFifo_[idx].clear();
            studioOutputAccum_[idx].assign(kSpectralFftSize, 0.0f);
            studioOutputFifo_[idx].assign(kSpectralHopSize, 0.0f);
            noisePsd_[idx].fill(1e-6f);
            prevGain_[idx].fill(1.0f);
            noiseInitialized_[idx] = false;
            studioFrameCount_[idx] = 0;
        }
    }

    void DenoiseProcessor::prepare(double sampleRate, int)
    {
        setCurrentSampleRate(sampleRate);
        for (int ch = 0; ch < kMaxChannels; ++ch)
        {
            hpfFilters_[static_cast<std::size_t>(ch)].reset();
        }
        resetDspState();
        updateHighPassIfNeeded(true);

        const int aiLatency = static_cast<int>(
            std::lround(currentSampleRate() * (static_cast<double>(kRnnoiseFrameSize) / 48000.0)));
        setLatencySamples(modeParam_->getIndex() == 0 ? aiLatency : kSpectralHopSize);
    }

    void DenoiseProcessor::release() {}

    void DenoiseProcessor::processAiChannel(int ch, float *samples, int numSamples, float wet)
    {
        const auto idx = static_cast<std::size_t>(ch);
        auto *state = rnnoiseStates_[idx];
        if (state == nullptr)
        {
            return;
        }

        const double sr = currentSampleRate();
        const bool isNative48k = std::abs(sr - 48000.0) <= 1.0;
        const float dry = 1.0f - wet;
        auto &inFifo = aiInputFifo_[idx];
        auto &outFifo = aiOutputFifo_[idx];
        auto &dryLine = aiDryDelay_[idx];
        const int dryLen = static_cast<int>(dryLine.size());

        std::array<float, kRnnoiseFrameSize> frameIn{};
        std::array<float, kRnnoiseFrameSize> frameOut{};

        if (isNative48k)
        {
            for (int i = 0; i < numSamples; ++i)
            {
                inFifo.push_back(samples[i]);
                if (static_cast<int>(inFifo.size()) >= kRnnoiseFrameSize)
                {
                    for (int k = 0; k < kRnnoiseFrameSize; ++k)
                    {
                        frameIn[static_cast<std::size_t>(k)] = inFifo.front() * 32768.0f;
                        inFifo.pop_front();
                    }

                    rnnoise_process_frame(state, frameOut.data(), frameIn.data());

                    for (int k = 0; k < kRnnoiseFrameSize; ++k)
                    {
                        outFifo.push_back(frameOut[static_cast<std::size_t>(k)] * (1.0f / 32768.0f));
                    }
                }
            }
        }
        else
        {
            // Linear resample host rate -> 48 kHz for RNNoise, then 48 kHz -> host rate
            auto &inScratch = resampleInScratch_[idx];
            auto &outScratch = resampleOutScratch_[idx];
            double &inPhase = resampleInPhase_[idx];
            double &outPhase = resampleOutPhase_[idx];

            for (int i = 0; i < numSamples; ++i)
            {
                inScratch.push_back(samples[i]);
            }

            const double ratioTo48k = sr / 48000.0;
            const double ratioFrom48k = 48000.0 / sr;

            while (inPhase + 1.0 < static_cast<double>(inScratch.size()))
            {
                const auto i0 = static_cast<std::size_t>(inPhase);
                const float frac = static_cast<float>(inPhase - static_cast<double>(i0));
                const float s48k = inScratch[i0] + (inScratch[i0 + 1] - inScratch[i0]) * frac;
                inPhase += ratioTo48k;

                inFifo.push_back(s48k);
                if (static_cast<int>(inFifo.size()) >= kRnnoiseFrameSize)
                {
                    for (int k = 0; k < kRnnoiseFrameSize; ++k)
                    {
                        frameIn[static_cast<std::size_t>(k)] = inFifo.front() * 32768.0f;
                        inFifo.pop_front();
                    }

                    rnnoise_process_frame(state, frameOut.data(), frameIn.data());

                    for (int k = 0; k < kRnnoiseFrameSize; ++k)
                    {
                        outScratch.push_back(frameOut[static_cast<std::size_t>(k)] * (1.0f / 32768.0f));
                    }

                    while (outPhase + 1.0 < static_cast<double>(outScratch.size()))
                    {
                        const auto j0 = static_cast<std::size_t>(outPhase);
                        const float oFrac = static_cast<float>(outPhase - static_cast<double>(j0));
                        const float sHost = outScratch[j0] + (outScratch[j0 + 1] - outScratch[j0]) * oFrac;
                        outFifo.push_back(sHost);
                        outPhase += ratioFrom48k;
                    }

                    const auto outConsumed = static_cast<std::size_t>(outPhase);
                    for (std::size_t c = 0; c < outConsumed && !outScratch.empty(); ++c)
                    {
                        outScratch.pop_front();
                    }
                    outPhase -= static_cast<double>(outConsumed);
                }
            }

            const auto inConsumed = static_cast<std::size_t>(inPhase);
            for (std::size_t c = 0; c < inConsumed && !inScratch.empty(); ++c)
            {
                inScratch.pop_front();
            }
            inPhase -= static_cast<double>(inConsumed);
        }

        for (int i = 0; i < numSamples; ++i)
        {
            const float drySample = dryLine[static_cast<std::size_t>(aiDryWritePos_[idx])];
            dryLine[static_cast<std::size_t>(aiDryWritePos_[idx])] = samples[i];
            aiDryWritePos_[idx] = (aiDryWritePos_[idx] + 1) % dryLen;

            float wetSample = lastAiWetSample_[idx];
            if (!outFifo.empty())
            {
                wetSample = outFifo.front();
                outFifo.pop_front();
                lastAiWetSample_[idx] = wetSample;
            }
            samples[i] = dry * drySample + wet * wetSample;
        }
    }

    void DenoiseProcessor::processStudioChannel(int ch, float *samples, int numSamples, float strength)
    {
        const auto idx = static_cast<std::size_t>(ch);
        auto &inFifo = studioInputFifo_[idx];
        auto &outAccum = studioOutputAccum_[idx];
        auto &outFifo = studioOutputFifo_[idx];
        auto &noise = noisePsd_[idx];
        auto &prevG = prevGain_[idx];

        const float alpha = 0.5f + strength * 2.5f;
        const float floorGain = mapRange(strength, 0.0f, 1.0f, 0.5f, 0.05f);

        const pocketfft::shape_t shape{static_cast<std::size_t>(kSpectralFftSize)};
        const pocketfft::stride_t strideReal{static_cast<std::ptrdiff_t>(sizeof(float))};
        const pocketfft::stride_t strideComplex{static_cast<std::ptrdiff_t>(sizeof(std::complex<float>))};
        constexpr float kInvFftSize = 1.0f / static_cast<float>(kSpectralFftSize);

        for (int i = 0; i < numSamples; ++i)
        {
            inFifo.push_back(samples[i]);
            if (static_cast<int>(inFifo.size()) >= kSpectralFftSize)
            {
                for (int k = 0; k < kSpectralFftSize; ++k)
                {
                    const auto ku = static_cast<std::size_t>(k);
                    fftRealWork_[ku] = inFifo[ku] * spectralWindow_[ku];
                }

                pocketfft::r2c(shape, strideReal, strideComplex, std::size_t{0}, pocketfft::FORWARD,
                               fftRealWork_.data(), fftComplexWork_.data(), 1.0f);

                float totalPower = 0.0f;
                for (int k = 0; k < kSpectralBins; ++k)
                {
                    const auto c = fftComplexWork_[static_cast<std::size_t>(k)];
                    totalPower += c.real() * c.real() + c.imag() * c.imag();
                }
                const float meanPower = totalPower / static_cast<float>(kSpectralBins);

                ++studioFrameCount_[idx];
                const bool isBootstrapping = !noiseInitialized_[idx] && studioFrameCount_[idx] <= 8;
                if (isBootstrapping)
                {
                    for (int k = 0; k < kSpectralBins; ++k)
                    {
                        const auto bin = static_cast<std::size_t>(k);
                        const auto c = fftComplexWork_[bin];
                        const float p = c.real() * c.real() + c.imag() * c.imag();
                        noise[bin] = (studioFrameCount_[idx] == 1)
                                         ? std::max(1e-7f, p)
                                         : (0.7f * noise[bin] + 0.3f * p);
                    }
                    if (studioFrameCount_[idx] >= 8)
                    {
                        noiseInitialized_[idx] = true;
                    }
                }

                float avgNoise = 0.0f;
                for (float n : noise)
                {
                    avgNoise += n;
                }
                avgNoise /= static_cast<float>(kSpectralBins);

                const bool likelyNoiseFrame = meanPower < avgNoise * 2.5f;

                for (int k = 0; k < kSpectralBins; ++k)
                {
                    const auto bin = static_cast<std::size_t>(k);
                    const float re = fftComplexWork_[bin].real();
                    const float im = fftComplexWork_[bin].imag();
                    const float magSq = re * re + im * im + 1e-12f;

                    if (noiseInitialized_[idx])
                    {
                        if (magSq < noise[bin])
                        {
                            noise[bin] = 0.85f * noise[bin] + 0.15f * magSq;
                        }
                        else if (likelyNoiseFrame)
                        {
                            noise[bin] = 0.992f * noise[bin] + 0.008f * magSq;
                        }
                    }

                    const float rawGain = std::clamp(1.0f - (alpha * noise[bin]) / magSq, floorGain, 1.0f);
                    const float smoothGain = 0.6f * prevG[bin] + 0.4f * rawGain;
                    prevG[bin] = smoothGain;

                    fftComplexWork_[bin] = std::complex<float>(re * smoothGain, im * smoothGain);
                }

                pocketfft::c2r(shape, strideComplex, strideReal, std::size_t{0}, pocketfft::BACKWARD,
                               fftComplexWork_.data(), fftRealWork_.data(), kInvFftSize);

                // Gain compensation for squared Hann window at 50% overlap (~0.75 peak sum)
                constexpr float olaScale = 1.0f / 0.75f;
                for (int k = 0; k < kSpectralFftSize; ++k)
                {
                    const auto ku = static_cast<std::size_t>(k);
                    outAccum[ku] += fftRealWork_[ku] * spectralWindow_[ku] * olaScale;
                }

                for (int k = 0; k < kSpectralHopSize; ++k)
                {
                    outFifo.push_back(outAccum[static_cast<std::size_t>(k)]);
                }
                std::memmove(outAccum.data(),
                             outAccum.data() + kSpectralHopSize,
                             static_cast<std::size_t>(kSpectralHopSize) * sizeof(float));
                std::fill(outAccum.begin() + kSpectralHopSize, outAccum.end(), 0.0f);

                for (int k = 0; k < kSpectralHopSize && !inFifo.empty(); ++k)
                {
                    inFifo.pop_front();
                }
            }

            if (!outFifo.empty())
            {
                samples[i] = outFifo.front();
                outFifo.pop_front();
            }
            else
            {
                samples[i] = 0.0f;
            }
        }
    }

    void DenoiseProcessor::process(AudioBuffer &buffer, MidiBuffer &)
    {
        if (bypassParam_->get())
        {
            return;
        }

        const int numChannels = std::min(buffer.getNumChannels(), kMaxChannels);
        const int numSamples = buffer.getNumSamples();
        if (numChannels <= 0 || numSamples <= 0)
        {
            return;
        }

        updateHighPassIfNeeded(false);

        const float strength = std::clamp(strengthParam_->get() * 0.01f, 0.0f, 1.0f);
        const int mode = modeParam_->getIndex();

        for (int ch = 0; ch < numChannels; ++ch)
        {
            float *samples = buffer.getWritePointer(ch);
            auto &hpf = hpfFilters_[static_cast<std::size_t>(ch)];
            for (int i = 0; i < numSamples; ++i)
            {
                samples[i] = hpf.processSample(samples[i]);
            }

            if (mode == 0)
            {
                processAiChannel(ch, samples, numSamples, strength);
            }
            else
            {
                processStudioChannel(ch, samples, numSamples, strength);
            }
        }
    }
} // namespace ducks::native::builtin
