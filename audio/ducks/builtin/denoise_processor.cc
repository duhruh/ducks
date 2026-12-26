#include "denoise_processor.h"

#include <algorithm>
#include <cmath>
#include <cstring>

#include <rnnoise.h>

namespace ducks::builtin
{
    DenoiseProcessor::DenoiseProcessor()
        : BuiltinDspNode(kName, "Ducks Denoise", "Restoration"),
          spectralFft(kSpectralFftOrder),
          spectralWindow(kSpectralFftSize, juce::dsp::WindowingFunction<float>::hann, false)
    {
        addNodeParameter(modeParam = new juce::AudioParameterChoice(
                         juce::ParameterID{"mode", 1}, "Mode",
                         juce::StringArray{"AI", "Studio"}, 0));
        addNodeParameter(strengthParam = new juce::AudioParameterFloat(
                         juce::ParameterID{"strength", 1}, "Strength",
                         juce::NormalisableRange<float>(0.0f, 100.0f, 1.0f), 85.0f,
                         juce::AudioParameterFloatAttributes().withLabel("%")));
        addNodeParameter(highPassParam = new juce::AudioParameterFloat(
                         juce::ParameterID{"highpass", 1}, "High-Pass",
                         juce::NormalisableRange<float>(20.0f, 200.0f, 1.0f), 75.0f,
                         juce::AudioParameterFloatAttributes().withLabel("Hz")));
        addNodeParameter(bypassParam = new juce::AudioParameterBool(
                         juce::ParameterID{"bypass", 1}, "Bypass", false));

        for (int ch = 0; ch < kMaxChannels; ++ch)
        {
            rnnoiseStates[static_cast<size_t>(ch)] = rnnoise_create(nullptr);
        }
    }

    DenoiseProcessor::~DenoiseProcessor()
    {
        for (auto *&state : rnnoiseStates)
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
        const float hpf = std::min(highPassParam->get(), static_cast<float>(sr * 0.4));
        if (!force && std::abs(sr - lastSampleRate) < 0.5 && std::abs(hpf - lastHpfHz) < 0.5f)
        {
            return;
        }
        lastSampleRate = sr;
        lastHpfHz = hpf;
        auto coeffs = juce::dsp::IIR::Coefficients<float>::makeHighPass(sr, hpf, 0.7071f);
        for (int ch = 0; ch < kMaxChannels; ++ch)
        {
            hpfFilters[static_cast<size_t>(ch)].coefficients = coeffs;
        }
    }

    void DenoiseProcessor::resetDspState()
    {
        const int dryLen = std::max(
            kRnnoiseFrameSize,
            static_cast<int>(std::lround(currentSampleRate() * (static_cast<double>(kRnnoiseFrameSize) / 48000.0))));

        for (int ch = 0; ch < kMaxChannels; ++ch)
        {
            const auto idx = static_cast<size_t>(ch);
            aiInputFifo[idx].clear();
            aiOutputFifo[idx].assign(static_cast<size_t>(dryLen), 0.0f);
            aiDryDelay[idx].assign(static_cast<size_t>(dryLen), 0.0f);
            aiDryWritePos[idx] = 0;
            inResamplers[idx].reset();
            outResamplers[idx].reset();
            resampleInScratch[idx].clear();

            studioInputFifo[idx].clear();
            studioOutputAccum[idx].assign(kSpectralFftSize, 0.0f);
            studioOutputFifo[idx].assign(kSpectralHopSize, 0.0f);
            noisePsd[idx].fill(1e-6f);
            prevGain[idx].fill(1.0f);
            noiseInitialized[idx] = false;
            studioFrameCount[idx] = 0;
        }
    }

    void DenoiseProcessor::prepareToPlay(double sampleRate, int samplesPerBlock)
    {
        setCurrentSampleRate(sampleRate);
        juce::dsp::ProcessSpec spec{
            currentSampleRate(),
            static_cast<juce::uint32>(std::max(1, samplesPerBlock)),
            1,
        };
        for (int ch = 0; ch < kMaxChannels; ++ch)
        {
            hpfFilters[static_cast<size_t>(ch)].prepare(spec);
            hpfFilters[static_cast<size_t>(ch)].reset();
        }
        resetDspState();
        updateHighPassIfNeeded(true);

        const int aiLatency = static_cast<int>(
            std::lround(currentSampleRate() * (static_cast<double>(kRnnoiseFrameSize) / 48000.0)));
        setLatencySamples(modeParam->getIndex() == 0 ? aiLatency : kSpectralHopSize);
    }

    void DenoiseProcessor::releaseResources() {}

    void DenoiseProcessor::processAiChannel(int ch, float *samples, int numSamples, float wet)
    {
        const auto idx = static_cast<size_t>(ch);
        auto *state = rnnoiseStates[idx];
        if (state == nullptr)
        {
            return;
        }

        const double sr = currentSampleRate();
        const bool isNative48k = std::abs(sr - 48000.0) <= 1.0;
        const float dry = 1.0f - wet;
        auto &inFifo = aiInputFifo[idx];
        auto &outFifo = aiOutputFifo[idx];
        auto &dryLine = aiDryDelay[idx];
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
                        frameIn[static_cast<size_t>(k)] = inFifo[static_cast<size_t>(k)] * 32768.0f;
                    }
                    inFifo.erase(inFifo.begin(), inFifo.begin() + kRnnoiseFrameSize);

                    rnnoise_process_frame(state, frameOut.data(), frameIn.data());

                    for (int k = 0; k < kRnnoiseFrameSize; ++k)
                    {
                        outFifo.push_back(frameOut[static_cast<size_t>(k)] * (1.0f / 32768.0f));
                    }
                }
            }
        }
        else
        {
            // Resample host rate -> 48 kHz for RNNoise, then 48 kHz -> host rate
            auto &scratch = resampleInScratch[idx];
            for (int i = 0; i < numSamples; ++i)
            {
                scratch.push_back(samples[i]);
            }

            const double ratioTo48k = sr / 48000.0;
            const double ratioFrom48k = 48000.0 / sr;
            const int max48kOut = std::max(1, static_cast<int>(std::floor(static_cast<double>(scratch.size()) / ratioTo48k)));
            if (max48kOut > 0)
            {
                std::vector<float> buf48k(static_cast<size_t>(max48kOut), 0.0f);
                const int consumed = inResamplers[idx].process(
                    ratioTo48k, scratch.data(), buf48k.data(), max48kOut);
                if (consumed > 0)
                {
                    const int clamped = std::min(consumed, static_cast<int>(scratch.size()));
                    scratch.erase(scratch.begin(), scratch.begin() + clamped);
                }
                for (float s : buf48k)
                {
                    inFifo.push_back(s);
                    if (static_cast<int>(inFifo.size()) >= kRnnoiseFrameSize)
                    {
                        for (int k = 0; k < kRnnoiseFrameSize; ++k)
                        {
                            frameIn[static_cast<size_t>(k)] = inFifo[static_cast<size_t>(k)] * 32768.0f;
                        }
                        inFifo.erase(inFifo.begin(), inFifo.begin() + kRnnoiseFrameSize);

                        rnnoise_process_frame(state, frameOut.data(), frameIn.data());

                        for (int k = 0; k < kRnnoiseFrameSize; ++k)
                        {
                            frameOut[static_cast<size_t>(k)] *= (1.0f / 32768.0f);
                        }
                        const int outHostCount = std::max(
                            1, static_cast<int>(std::lround(static_cast<double>(kRnnoiseFrameSize) / ratioFrom48k)));
                        std::vector<float> hostChunk(static_cast<size_t>(outHostCount), 0.0f);
                        outResamplers[idx].process(
                            ratioFrom48k, frameOut.data(), hostChunk.data(), outHostCount);
                        outFifo.insert(outFifo.end(), hostChunk.begin(), hostChunk.end());
                    }
                }
            }
        }

        for (int i = 0; i < numSamples; ++i)
        {
            const float drySample = dryLine[static_cast<size_t>(aiDryWritePos[idx])];
            dryLine[static_cast<size_t>(aiDryWritePos[idx])] = samples[i];
            aiDryWritePos[idx] = (aiDryWritePos[idx] + 1) % dryLen;

            float wetSample = 0.0f;
            if (!outFifo.empty())
            {
                wetSample = outFifo.front();
                outFifo.erase(outFifo.begin());
            }
            samples[i] = dry * drySample + wet * wetSample;
        }
    }

    void DenoiseProcessor::processStudioChannel(int ch, float *samples, int numSamples, float strength)
    {
        const auto idx = static_cast<size_t>(ch);
        auto &inFifo = studioInputFifo[idx];
        auto &outAccum = studioOutputAccum[idx];
        auto &outFifo = studioOutputFifo[idx];
        auto &noise = noisePsd[idx];
        auto &prevG = prevGain[idx];

        // Scale over-subtraction factor & spectral floor by Strength (0..100%)
        const float alpha = 0.5f + strength * 2.5f;
        const float floorGain = juce::jmap(strength, 0.0f, 1.0f, 0.5f, 0.05f);

        for (int i = 0; i < numSamples; ++i)
        {
            inFifo.push_back(samples[i]);
            if (static_cast<int>(inFifo.size()) >= kSpectralFftSize)
            {
                // Window and compute real forward FFT
                std::fill(fftWork.begin(), fftWork.end(), 0.0f);
                std::memcpy(fftWork.data(), inFifo.data(), kSpectralFftSize * sizeof(float));
                spectralWindow.multiplyWithWindowingTable(fftWork.data(), kSpectralFftSize);
                spectralFft.performRealOnlyForwardTransform(fftWork.data(), false);

                float totalPower = 0.0f;
                for (int k = 0; k < kSpectralBins; ++k)
                {
                    const float re = fftWork[static_cast<size_t>(2 * k)];
                    const float im = fftWork[static_cast<size_t>(2 * k + 1)];
                    totalPower += re * re + im * im;
                }
                const float meanPower = totalPower / static_cast<float>(kSpectralBins);

                // Seed initial noise profile from first few frames, then adapt downward quickly / upward slowly
                ++studioFrameCount[idx];
                const bool isBootstrapping = !noiseInitialized[idx] && studioFrameCount[idx] <= 8;
                if (isBootstrapping)
                {
                    for (int k = 0; k < kSpectralBins; ++k)
                    {
                        const float re = fftWork[static_cast<size_t>(2 * k)];
                        const float im = fftWork[static_cast<size_t>(2 * k + 1)];
                        const float p = re * re + im * im;
                        noise[static_cast<size_t>(k)] = (studioFrameCount[idx] == 1)
                                                            ? std::max(1e-7f, p)
                                                            : (0.7f * noise[static_cast<size_t>(k)] + 0.3f * p);
                    }
                    if (studioFrameCount[idx] >= 8)
                    {
                        noiseInitialized[idx] = true;
                    }
                }

                float avgNoise = 0.0f;
                for (float n : noise)
                {
                    avgNoise += n;
                }
                avgNoise /= static_cast<float>(kSpectralBins);

                // Only adapt upward when frame energy is near the noise floor
                const bool likelyNoiseFrame = meanPower < avgNoise * 2.5f;

                for (int k = 0; k < kSpectralBins; ++k)
                {
                    const auto bin = static_cast<size_t>(k);
                    const float re = fftWork[2 * bin];
                    const float im = fftWork[2 * bin + 1];
                    const float magSq = re * re + im * im + 1e-12f;

                    if (noiseInitialized[idx])
                    {
                        if (magSq < noise[bin])
                        {
                            // Fast downward tracking finds true noise floor between words
                            noise[bin] = 0.85f * noise[bin] + 0.15f * magSq;
                        }
                        else if (likelyNoiseFrame)
                        {
                            // Slow upward tracking handles gentle fan/AC drift
                            noise[bin] = 0.992f * noise[bin] + 0.008f * magSq;
                        }
                    }

                    // Wiener / spectral subtraction gain with temporal smoothing
                    const float rawGain = std::clamp(1.0f - (alpha * noise[bin]) / magSq, floorGain, 1.0f);
                    const float smoothGain = 0.6f * prevG[bin] + 0.4f * rawGain;
                    prevG[bin] = smoothGain;

                    fftWork[2 * bin] = re * smoothGain;
                    fftWork[2 * bin + 1] = im * smoothGain;
                }

                // Inverse FFT and overlap-add reconstruction (Hann synthesis window scales cleanly with 50% overlap)
                spectralFft.performRealOnlyInverseTransform(fftWork.data());
                spectralWindow.multiplyWithWindowingTable(fftWork.data(), kSpectralFftSize);

                // Gain compensation for squared Hann window at 50% overlap (~0.75 peak sum)
                constexpr float olaScale = 1.0f / 0.75f;
                for (int k = 0; k < kSpectralFftSize; ++k)
                {
                    outAccum[static_cast<size_t>(k)] += fftWork[static_cast<size_t>(k)] * olaScale;
                }

                for (int k = 0; k < kSpectralHopSize; ++k)
                {
                    outFifo.push_back(outAccum[static_cast<size_t>(k)]);
                }
                std::memmove(outAccum.data(),
                             outAccum.data() + kSpectralHopSize,
                             kSpectralHopSize * sizeof(float));
                std::fill(outAccum.begin() + kSpectralHopSize, outAccum.end(), 0.0f);

                // Slide input FIFO by hopSize
                inFifo.erase(inFifo.begin(), inFifo.begin() + kSpectralHopSize);
            }

            if (!outFifo.empty())
            {
                samples[i] = outFifo.front();
                outFifo.erase(outFifo.begin());
            }
            else
            {
                samples[i] = 0.0f;
            }
        }
    }

    void DenoiseProcessor::processBlock(juce::AudioBuffer<float> &buffer, juce::MidiBuffer &)
    {
        juce::ScopedNoDenormals noDenormals;
        if (bypassParam->get())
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

        const float strength = std::clamp(strengthParam->get() * 0.01f, 0.0f, 1.0f);
        const int mode = modeParam->getIndex();

        for (int ch = 0; ch < numChannels; ++ch)
        {
            auto *samples = buffer.getWritePointer(ch);
            auto &hpf = hpfFilters[static_cast<size_t>(ch)];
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
} // namespace ducks::builtin
