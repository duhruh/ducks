#include "audio/engine/mixer/device_endpoint.h"

#include <algorithm>
#include <cmath>
#include <cstring>

#include "spdlog/spdlog.h"

namespace ducks::native
{
    namespace
    {
        std::string_view effectiveDeviceType(std::string_view requested)
        {
            return requested.empty() ? kDeviceTypeWasapiShared : requested;
        }
    } // namespace

    DeviceInputEndpoint::~DeviceInputEndpoint()
    {
        close();
    }

    bool DeviceInputEndpoint::open(std::string_view deviceType,
                                   std::string_view deviceName,
                                   double targetSampleRate,
                                   std::shared_ptr<ducks::StereoRingBuffer> ringBuffer,
                                   std::string *errorOut)
    {
        close();
        if (deviceName.empty() || ringBuffer == nullptr)
        {
            if (errorOut != nullptr)
            {
                *errorOut = "Device name and ring buffer are required for input endpoint";
            }
            return false;
        }

        paLease_.emplace();
        if (!paLease_->isInitialized())
        {
            if (errorOut != nullptr)
            {
                *errorOut = "PortAudio initialization failed: " + paLease_->errorMessage();
            }
            paLease_.reset();
            return false;
        }

        const auto resolvedOpt = resolveDeviceType(effectiveDeviceType(deviceType));
        if (!resolvedOpt.has_value())
        {
            if (errorOut != nullptr)
            {
                *errorOut = "Unsupported audio device type: " + std::string(deviceType);
            }
            paLease_.reset();
            return false;
        }
        const ResolvedDeviceType resolved = *resolvedOpt;

        const PaHostApiIndex hostApiIdx = findHostApiIndex(resolved.hostApiType);
        if (hostApiIdx < 0)
        {
            if (errorOut != nullptr)
            {
                *errorOut = "Audio host API unavailable: " + resolved.canonicalName;
            }
            paLease_.reset();
            return false;
        }

        const PaDeviceIndex devIdx = findDeviceByName(hostApiIdx, deviceName, true, false);
        if (devIdx == paNoDevice)
        {
            if (errorOut != nullptr)
            {
                *errorOut = "Input device not found: " + std::string(deviceName);
            }
            paLease_.reset();
            return false;
        }

        const PaDeviceInfo *devInfo = Pa_GetDeviceInfo(devIdx);
        if (devInfo == nullptr || devInfo->maxInputChannels <= 0)
        {
            if (errorOut != nullptr)
            {
                *errorOut = "Input device has no input channels: " + std::string(deviceName);
            }
            paLease_.reset();
            return false;
        }

        targetSampleRate_ = targetSampleRate > 0.0 ? targetSampleRate : 48000.0;
        const double openRate = devInfo->defaultSampleRate > 0.0 ? devInfo->defaultSampleRate : targetSampleRate_;
        inputChannels_ = std::min(2, devInfo->maxInputChannels);
        outputChannels_ = 0;
        ringBuffer_ = std::move(ringBuffer);
        actualSampleRate_.store(openRate, std::memory_order_release);

        PaStreamParameters inParams{};
        inParams.device = devIdx;
        inParams.channelCount = inputChannels_;
        inParams.sampleFormat = paFloat32 | paNonInterleaved;
        inParams.suggestedLatency = devInfo->defaultLowInputLatency;
        inParams.hostApiSpecificStreamInfo = nullptr;

#ifdef _WIN32
        PaWasapiStreamInfo wasapiIn = makeWasapiStreamInfo(resolved.wasapiExclusive);
        if (resolved.hostApiType == paWASAPI)
        {
            inParams.hostApiSpecificStreamInfo = &wasapiIn;
        }
#endif

        PaError err = Pa_OpenStream(&stream_,
                                    &inParams,
                                    nullptr,
                                    openRate,
                                    paFramesPerBufferUnspecified,
                                    paClipOff,
                                    &DeviceInputEndpoint::streamCallback,
                                    this);

        // Some ASIO drivers require opening both input and output together.
        if (err != paNoError && !resolved.hasSeparateInputsAndOutputs && devInfo->maxOutputChannels > 0)
        {
            outputChannels_ = std::min(2, devInfo->maxOutputChannels);
            PaStreamParameters outParams{};
            outParams.device = devIdx;
            outParams.channelCount = outputChannels_;
            outParams.sampleFormat = paFloat32 | paNonInterleaved;
            outParams.suggestedLatency = devInfo->defaultLowOutputLatency;
            outParams.hostApiSpecificStreamInfo = nullptr;

            err = Pa_OpenStream(&stream_,
                                &inParams,
                                &outParams,
                                openRate,
                                paFramesPerBufferUnspecified,
                                paClipOff,
                                &DeviceInputEndpoint::streamCallback,
                                this);
        }

        if (err != paNoError || stream_ == nullptr)
        {
            const std::string errStr = formatPortAudioError(err);
            spdlog::error("DeviceInputEndpoint: failed opening [{}:{}] : {}",
                          resolved.canonicalName,
                          deviceName,
                          errStr);
            if (errorOut != nullptr)
            {
                *errorOut = errStr;
            }
            ringBuffer_.reset();
            paLease_.reset();
            return false;
        }

        if (const PaStreamInfo *sInfo = Pa_GetStreamInfo(stream_);
            sInfo != nullptr && sInfo->sampleRate > 0.0)
        {
            actualSampleRate_.store(sInfo->sampleRate, std::memory_order_release);
        }

        err = Pa_StartStream(stream_);
        if (err != paNoError)
        {
            const std::string errStr = formatPortAudioError(err);
            spdlog::error("DeviceInputEndpoint: failed starting [{}:{}] : {}",
                          resolved.canonicalName,
                          deviceName,
                          errStr);
            if (errorOut != nullptr)
            {
                *errorOut = errStr;
            }
            Pa_CloseStream(stream_);
            stream_ = nullptr;
            ringBuffer_.reset();
            paLease_.reset();
            return false;
        }

        open_.store(true, std::memory_order_release);
        spdlog::info("DeviceInputEndpoint: opened [{}:{}] at {} Hz",
                     resolved.canonicalName,
                     deviceName,
                     actualSampleRate_.load(std::memory_order_relaxed));
        return true;
    }

    void DeviceInputEndpoint::close()
    {
        open_.store(false, std::memory_order_release);
        if (stream_ != nullptr)
        {
            Pa_StopStream(stream_);
            Pa_CloseStream(stream_);
            stream_ = nullptr;
        }
        inputChannels_ = 0;
        outputChannels_ = 0;
        ringBuffer_.reset();
        paLease_.reset();
    }

    int DeviceInputEndpoint::streamCallback(const void *inputBuffer,
                                            void *outputBuffer,
                                            unsigned long framesPerBuffer,
                                            const PaStreamCallbackTimeInfo *,
                                            PaStreamCallbackFlags,
                                            void *userData)
    {
        auto *self = static_cast<DeviceInputEndpoint *>(userData);
        if (self == nullptr)
        {
            return paContinue;
        }

        const int numSamples = static_cast<int>(framesPerBuffer);
        if (self->ringBuffer_ != nullptr && inputBuffer != nullptr && self->inputChannels_ > 0 && numSamples > 0)
        {
            const auto *const *in = static_cast<const float *const *>(inputBuffer);
            const float *left = in[0];
            const float *right = (self->inputChannels_ > 1 && in[1] != nullptr) ? in[1] : nullptr;
            self->ringBuffer_->pushResampled(left,
                                             right,
                                             numSamples,
                                             self->actualSampleRate_.load(std::memory_order_relaxed),
                                             self->targetSampleRate_);
        }

        if (outputBuffer != nullptr && self->outputChannels_ > 0 && numSamples > 0)
        {
            auto *const *out = static_cast<float *const *>(outputBuffer);
            const std::size_t bytes = sizeof(float) * static_cast<std::size_t>(numSamples);
            for (int ch = 0; ch < self->outputChannels_; ++ch)
            {
                if (out[ch] != nullptr)
                {
                    std::memset(out[ch], 0, bytes);
                }
            }
        }

        return paContinue;
    }

    DeviceOutputEndpoint::~DeviceOutputEndpoint()
    {
        close();
    }

    bool DeviceOutputEndpoint::open(std::string_view deviceType,
                                    std::string_view deviceName,
                                    std::shared_ptr<ducks::StereoRingBuffer> ringBuffer,
                                    std::string *errorOut)
    {
        close();
        if (deviceName.empty() || ringBuffer == nullptr)
        {
            if (errorOut != nullptr)
            {
                *errorOut = "Device name and ring buffer are required for output endpoint";
            }
            return false;
        }

        paLease_.emplace();
        if (!paLease_->isInitialized())
        {
            if (errorOut != nullptr)
            {
                *errorOut = "PortAudio initialization failed: " + paLease_->errorMessage();
            }
            paLease_.reset();
            return false;
        }

        const auto resolvedOpt = resolveDeviceType(effectiveDeviceType(deviceType));
        if (!resolvedOpt.has_value())
        {
            if (errorOut != nullptr)
            {
                *errorOut = "Unsupported audio device type: " + std::string(deviceType);
            }
            paLease_.reset();
            return false;
        }
        const ResolvedDeviceType resolved = *resolvedOpt;

        const PaHostApiIndex hostApiIdx = findHostApiIndex(resolved.hostApiType);
        if (hostApiIdx < 0)
        {
            if (errorOut != nullptr)
            {
                *errorOut = "Audio host API unavailable: " + resolved.canonicalName;
            }
            paLease_.reset();
            return false;
        }

        const PaDeviceIndex devIdx = findDeviceByName(hostApiIdx, deviceName, false, true);
        if (devIdx == paNoDevice)
        {
            if (errorOut != nullptr)
            {
                *errorOut = "Output device not found: " + std::string(deviceName);
            }
            paLease_.reset();
            return false;
        }

        const PaDeviceInfo *devInfo = Pa_GetDeviceInfo(devIdx);
        if (devInfo == nullptr || devInfo->maxOutputChannels <= 0)
        {
            if (errorOut != nullptr)
            {
                *errorOut = "Output device has no output channels: " + std::string(deviceName);
            }
            paLease_.reset();
            return false;
        }

        const double openRate = devInfo->defaultSampleRate > 0.0 ? devInfo->defaultSampleRate : 48000.0;
        outputChannels_ = std::min(2, devInfo->maxOutputChannels);
        ringBuffer_ = std::move(ringBuffer);
        leftScratch_.assign(kScratchFrames, 0.0f);
        rightScratch_.assign(kScratchFrames, 0.0f);
        actualSampleRate_.store(openRate, std::memory_order_release);

        PaStreamParameters outParams{};
        outParams.device = devIdx;
        outParams.channelCount = outputChannels_;
        outParams.sampleFormat = paFloat32 | paNonInterleaved;
        outParams.suggestedLatency = devInfo->defaultLowOutputLatency;
        outParams.hostApiSpecificStreamInfo = nullptr;

#ifdef _WIN32
        PaWasapiStreamInfo wasapiOut = makeWasapiStreamInfo(resolved.wasapiExclusive);
        if (resolved.hostApiType == paWASAPI)
        {
            outParams.hostApiSpecificStreamInfo = &wasapiOut;
        }
#endif

        PaError err = Pa_OpenStream(&stream_,
                                    nullptr,
                                    &outParams,
                                    openRate,
                                    paFramesPerBufferUnspecified,
                                    paClipOff,
                                    &DeviceOutputEndpoint::streamCallback,
                                    this);

        // Some ASIO drivers require opening both input and output together.
        if (err != paNoError && !resolved.hasSeparateInputsAndOutputs && devInfo->maxInputChannels > 0)
        {
            PaStreamParameters inParams{};
            inParams.device = devIdx;
            inParams.channelCount = std::min(2, devInfo->maxInputChannels);
            inParams.sampleFormat = paFloat32 | paNonInterleaved;
            inParams.suggestedLatency = devInfo->defaultLowInputLatency;
            inParams.hostApiSpecificStreamInfo = nullptr;

            err = Pa_OpenStream(&stream_,
                                &inParams,
                                &outParams,
                                openRate,
                                paFramesPerBufferUnspecified,
                                paClipOff,
                                &DeviceOutputEndpoint::streamCallback,
                                this);
        }

        if (err != paNoError || stream_ == nullptr)
        {
            const std::string errStr = formatPortAudioError(err);
            spdlog::error("DeviceOutputEndpoint: failed opening [{}:{}] : {}",
                          resolved.canonicalName,
                          deviceName,
                          errStr);
            if (errorOut != nullptr)
            {
                *errorOut = errStr;
            }
            ringBuffer_.reset();
            paLease_.reset();
            return false;
        }

        if (const PaStreamInfo *sInfo = Pa_GetStreamInfo(stream_);
            sInfo != nullptr && sInfo->sampleRate > 0.0)
        {
            actualSampleRate_.store(sInfo->sampleRate, std::memory_order_release);
        }

        err = Pa_StartStream(stream_);
        if (err != paNoError)
        {
            const std::string errStr = formatPortAudioError(err);
            spdlog::error("DeviceOutputEndpoint: failed starting [{}:{}] : {}",
                          resolved.canonicalName,
                          deviceName,
                          errStr);
            if (errorOut != nullptr)
            {
                *errorOut = errStr;
            }
            Pa_CloseStream(stream_);
            stream_ = nullptr;
            ringBuffer_.reset();
            paLease_.reset();
            return false;
        }

        open_.store(true, std::memory_order_release);
        spdlog::info("DeviceOutputEndpoint: opened [{}:{}] at {} Hz",
                     resolved.canonicalName,
                     deviceName,
                     actualSampleRate_.load(std::memory_order_relaxed));
        return true;
    }

    void DeviceOutputEndpoint::close()
    {
        open_.store(false, std::memory_order_release);
        if (stream_ != nullptr)
        {
            Pa_StopStream(stream_);
            Pa_CloseStream(stream_);
            stream_ = nullptr;
        }
        outputChannels_ = 0;
        ringBuffer_.reset();
        paLease_.reset();
    }

    int DeviceOutputEndpoint::streamCallback(const void *,
                                             void *outputBuffer,
                                             unsigned long framesPerBuffer,
                                             const PaStreamCallbackTimeInfo *,
                                             PaStreamCallbackFlags,
                                             void *userData)
    {
        auto *self = static_cast<DeviceOutputEndpoint *>(userData);
        if (self == nullptr || outputBuffer == nullptr || self->outputChannels_ <= 0)
        {
            return paContinue;
        }

        const int numSamples = static_cast<int>(framesPerBuffer);
        if (numSamples <= 0)
        {
            return paContinue;
        }

        auto *const *out = static_cast<float *const *>(outputBuffer);
        const std::size_t bytes = sizeof(float) * static_cast<std::size_t>(numSamples);

        if (self->ringBuffer_ == nullptr || static_cast<std::size_t>(numSamples) > self->leftScratch_.size())
        {
            for (int ch = 0; ch < self->outputChannels_; ++ch)
            {
                if (out[ch] != nullptr)
                {
                    std::memset(out[ch], 0, bytes);
                }
            }
            return paContinue;
        }

        self->ringBuffer_->pop(self->leftScratch_.data(), self->rightScratch_.data(), numSamples);

        if (out[0] != nullptr)
        {
            std::memcpy(out[0], self->leftScratch_.data(), bytes);
        }
        if (self->outputChannels_ > 1 && out[1] != nullptr)
        {
            std::memcpy(out[1], self->rightScratch_.data(), bytes);
        }
        for (int ch = 2; ch < self->outputChannels_; ++ch)
        {
            if (out[ch] != nullptr)
            {
                std::memset(out[ch], 0, bytes);
            }
        }
        return paContinue;
    }

    SharedAsioDuplexEndpoint::~SharedAsioDuplexEndpoint()
    {
        close();
    }

    bool SharedAsioDuplexEndpoint::open(std::string_view deviceName,
                                        double mixerSampleRate,
                                        std::string *errorOut,
                                        int preferredBufferSize)
    {
        close();
        if (deviceName.empty())
        {
            if (errorOut != nullptr)
            {
                *errorOut = "ASIO device name is required";
            }
            return false;
        }

        paLease_.emplace();
        if (!paLease_->isInitialized())
        {
            if (errorOut != nullptr)
            {
                *errorOut = "PortAudio initialization failed: " + paLease_->errorMessage();
            }
            paLease_.reset();
            return false;
        }

        const auto resolvedOpt = resolveDeviceType(kDeviceTypeAsio);
        if (!resolvedOpt.has_value())
        {
            if (errorOut != nullptr)
            {
                *errorOut = "ASIO support is not enabled in this build";
            }
            paLease_.reset();
            return false;
        }

        const PaHostApiIndex hostApiIdx = findHostApiIndex(resolvedOpt->hostApiType);
        if (hostApiIdx < 0)
        {
            if (errorOut != nullptr)
            {
                *errorOut = "ASIO host API unavailable";
            }
            paLease_.reset();
            return false;
        }

        const PaDeviceIndex devIdx = findDeviceByName(hostApiIdx, deviceName, false, false);
        if (devIdx == paNoDevice)
        {
            if (errorOut != nullptr)
            {
                *errorOut = "ASIO device not found: " + std::string(deviceName);
            }
            paLease_.reset();
            return false;
        }

        const PaDeviceInfo *devInfo = Pa_GetDeviceInfo(devIdx);
        if (devInfo == nullptr || (devInfo->maxInputChannels <= 0 && devInfo->maxOutputChannels <= 0))
        {
            if (errorOut != nullptr)
            {
                *errorOut = "ASIO device has no input or output channels: " + std::string(deviceName);
            }
            paLease_.reset();
            return false;
        }

        const double preferredRate = mixerSampleRate > 0.0 ? mixerSampleRate : 48000.0;
        const double defaultRate = devInfo->defaultSampleRate > 0.0 ? devInfo->defaultSampleRate : preferredRate;
        double openRate = preferredRate;
        mixerSampleRate_.store(preferredRate, std::memory_order_release);
        deviceName_ = devInfo->name != nullptr ? std::string(devInfo->name) : std::string(deviceName);
        inputChannels_ = std::min(2, std::max(0, devInfo->maxInputChannels));
        outputChannels_ = std::min(2, std::max(0, devInfo->maxOutputChannels));
        actualSampleRate_.store(openRate, std::memory_order_release);

        leftScratch_.assign(kScratchFrames, 0.0f);
        rightScratch_.assign(kScratchFrames, 0.0f);
        mixLeft_.assign(kScratchFrames, 0.0f);
        mixRight_.assign(kScratchFrames, 0.0f);

        PaStreamParameters inParams{};
        PaStreamParameters outParams{};
        PaStreamParameters *inPtr = nullptr;
        PaStreamParameters *outPtr = nullptr;

        if (inputChannels_ > 0)
        {
            inParams.device = devIdx;
            inParams.channelCount = inputChannels_;
            inParams.sampleFormat = paFloat32 | paNonInterleaved;
            inParams.suggestedLatency = devInfo->defaultLowInputLatency;
            inParams.hostApiSpecificStreamInfo = nullptr;
            inPtr = &inParams;
        }
        if (outputChannels_ > 0)
        {
            outParams.device = devIdx;
            outParams.channelCount = outputChannels_;
            outParams.sampleFormat = paFloat32 | paNonInterleaved;
            outParams.suggestedLatency = devInfo->defaultLowOutputLatency;
            outParams.hostApiSpecificStreamInfo = nullptr;
            outPtr = &outParams;
        }

        const unsigned long framesPerBuf =
            preferredBufferSize > 0 ? static_cast<unsigned long>(preferredBufferSize)
                                    : paFramesPerBufferUnspecified;
        if (preferredBufferSize > 0)
        {
            actualBlockSize_.store(preferredBufferSize, std::memory_order_release);
        }

        // Prefer requested rate (default 48 kHz, matching Mixer / RNNoise native rate) to avoid
        // resampling; fall back to the ASIO driver's default rate if rejected.
        PaError err = Pa_OpenStream(&stream_,
                                    inPtr,
                                    outPtr,
                                    openRate,
                                    framesPerBuf,
                                    paClipOff,
                                    &SharedAsioDuplexEndpoint::streamCallback,
                                    this);
        if (err != paNoError && framesPerBuf != paFramesPerBufferUnspecified)
        {
            err = Pa_OpenStream(&stream_,
                                inPtr,
                                outPtr,
                                openRate,
                                paFramesPerBufferUnspecified,
                                paClipOff,
                                &SharedAsioDuplexEndpoint::streamCallback,
                                this);
        }
        if (err != paNoError && std::abs(defaultRate - preferredRate) > 1.0)
        {
            openRate = defaultRate;
            actualSampleRate_.store(openRate, std::memory_order_release);
            err = Pa_OpenStream(&stream_,
                                inPtr,
                                outPtr,
                                openRate,
                                paFramesPerBufferUnspecified,
                                paClipOff,
                                &SharedAsioDuplexEndpoint::streamCallback,
                                this);
        }
        if (err != paNoError || stream_ == nullptr)
        {
            const std::string errStr = formatPortAudioError(err);
            spdlog::error("SharedAsioDuplexEndpoint: failed opening [ASIO:{}] : {}",
                          deviceName_,
                          errStr);
            if (errorOut != nullptr)
            {
                *errorOut = errStr;
            }
            inputChannels_ = 0;
            outputChannels_ = 0;
            deviceName_.clear();
            paLease_.reset();
            return false;
        }

        if (const PaStreamInfo *sInfo = Pa_GetStreamInfo(stream_);
            sInfo != nullptr && sInfo->sampleRate > 0.0)
        {
            actualSampleRate_.store(sInfo->sampleRate, std::memory_order_release);
        }

        err = Pa_StartStream(stream_);
        if (err != paNoError)
        {
            const std::string errStr = formatPortAudioError(err);
            spdlog::error("SharedAsioDuplexEndpoint: failed starting [ASIO:{}] : {}",
                          deviceName_,
                          errStr);
            if (errorOut != nullptr)
            {
                *errorOut = errStr;
            }
            Pa_CloseStream(stream_);
            stream_ = nullptr;
            inputChannels_ = 0;
            outputChannels_ = 0;
            deviceName_.clear();
            paLease_.reset();
            return false;
        }

        open_.store(true, std::memory_order_release);
        spdlog::info("SharedAsioDuplexEndpoint: opened shared full-duplex [ASIO:{}] (in={} out={} rate={} Hz)",
                     deviceName_,
                     inputChannels_,
                     outputChannels_,
                     actualSampleRate_.load(std::memory_order_relaxed));
        return true;
    }

    void SharedAsioDuplexEndpoint::close()
    {
        open_.store(false, std::memory_order_release);
        // Clear callbacks before Pa_StopStream so any in-flight ASIO callback
        // returns immediately without invoking MixerEngine.
        {
            std::shared_ptr<const AttachmentSnapshot> prevAttach;
            std::shared_ptr<const RenderClockCallback> prevClock;
            attachLock_.lock();
            prevAttach = std::move(attachments_);
            prevClock = std::move(renderClockCallback_);
            attachLock_.unlock();
        }
        if (stream_ != nullptr)
        {
            Pa_StopStream(stream_);
            Pa_CloseStream(stream_);
            stream_ = nullptr;
        }
        inputChannels_ = 0;
        outputChannels_ = 0;
        deviceName_.clear();
        paLease_.reset();
    }

    void SharedAsioDuplexEndpoint::setRenderClockCallback(RenderClockCallback cb)
    {
        auto next = cb
                        ? std::make_shared<const RenderClockCallback>(std::move(cb))
                        : std::shared_ptr<const RenderClockCallback>{};
        std::shared_ptr<const RenderClockCallback> previous;
        attachLock_.lock();
        previous = std::move(renderClockCallback_);
        renderClockCallback_ = std::move(next);
        attachLock_.unlock();
    }

    void SharedAsioDuplexEndpoint::setAttachments(
        std::vector<std::shared_ptr<ducks::StereoRingBuffer>> inputRings,
        std::vector<std::shared_ptr<ducks::StereoRingBuffer>> outputRings)
    {
        if (leftScratch_.size() < kScratchFrames)
        {
            leftScratch_.assign(kScratchFrames, 0.0f);
            rightScratch_.assign(kScratchFrames, 0.0f);
            mixLeft_.assign(kScratchFrames, 0.0f);
            mixRight_.assign(kScratchFrames, 0.0f);
        }
        auto next = std::make_shared<AttachmentSnapshot>();
        next->inputRings = std::move(inputRings);
        next->outputRings = std::move(outputRings);

        // Keep old snapshot alive until after releasing the spinlock so destruction never occurs under lock.
        std::shared_ptr<const AttachmentSnapshot> previous;
        attachLock_.lock();
        previous = std::move(attachments_);
        attachments_ = std::move(next);
        attachLock_.unlock();
    }

    void SharedAsioDuplexEndpoint::processBlock(const float *const *inputs,
                                                int numInputChannels,
                                                float *const *outputs,
                                                int numOutputChannels,
                                                int numFrames)
    {
        if (numFrames <= 0)
        {
            return;
        }
        actualBlockSize_.store(numFrames, std::memory_order_relaxed);

        std::shared_ptr<const AttachmentSnapshot> snap;
        std::shared_ptr<const RenderClockCallback> clockCb;
        attachLock_.lock();
        snap = attachments_;
        clockCb = renderClockCallback_;
        attachLock_.unlock();

        const double rate = actualSampleRate_.load(std::memory_order_relaxed);
        const double targetRate = mixerSampleRate_.load(std::memory_order_relaxed);

        // 1. Fan out hardware ASIO input channels into all attached Mixer input strips.
        if (snap != nullptr && inputs != nullptr && numInputChannels > 0 && !snap->inputRings.empty())
        {
            const float *left = inputs[0];
            const float *right = (numInputChannels > 1 && inputs[1] != nullptr) ? inputs[1] : nullptr;
            for (const auto &ring : snap->inputRings)
            {
                if (ring != nullptr)
                {
                    ring->pushResampled(left, right, numFrames, rate, targetRate);
                }
            }
        }

        // 2. If this ASIO stream is the Mixer's master clock, render the exact matching
        //    block synchronously right here — 1:1 lockstep, zero drift, zero underruns.
        if (clockCb != nullptr && *clockCb)
        {
            (*clockCb)(numFrames, rate);
        }

        // 3. Sum all attached Mixer output buses into the shared ASIO output channels.
        if (outputs != nullptr && numOutputChannels > 0)
        {
            const std::size_t bytes = sizeof(float) * static_cast<std::size_t>(numFrames);
            const bool canRender = snap != nullptr &&
                                   !snap->outputRings.empty() &&
                                   static_cast<std::size_t>(numFrames) <= leftScratch_.size();
            if (!canRender)
            {
                for (int ch = 0; ch < numOutputChannels; ++ch)
                {
                    if (outputs[ch] != nullptr)
                    {
                        std::memset(outputs[ch], 0, bytes);
                    }
                }
                return;
            }

            std::memset(mixLeft_.data(), 0, bytes);
            std::memset(mixRight_.data(), 0, bytes);

            int activeBuses = 0;
            for (const auto &ring : snap->outputRings)
            {
                if (ring == nullptr)
                {
                    continue;
                }
                ring->pop(leftScratch_.data(), rightScratch_.data(), numFrames);
                for (int i = 0; i < numFrames; ++i)
                {
                    mixLeft_[static_cast<std::size_t>(i)] += leftScratch_[static_cast<std::size_t>(i)];
                    mixRight_[static_cast<std::size_t>(i)] += rightScratch_[static_cast<std::size_t>(i)];
                }
                ++activeBuses;
            }

            if (activeBuses > 1)
            {
                for (int i = 0; i < numFrames; ++i)
                {
                    mixLeft_[static_cast<std::size_t>(i)] =
                        std::clamp(mixLeft_[static_cast<std::size_t>(i)], -1.0f, 1.0f);
                    mixRight_[static_cast<std::size_t>(i)] =
                        std::clamp(mixRight_[static_cast<std::size_t>(i)], -1.0f, 1.0f);
                }
            }

            if (outputs[0] != nullptr)
            {
                std::memcpy(outputs[0], mixLeft_.data(), bytes);
            }
            if (numOutputChannels > 1 && outputs[1] != nullptr)
            {
                std::memcpy(outputs[1], mixRight_.data(), bytes);
            }
            for (int ch = 2; ch < numOutputChannels; ++ch)
            {
                if (outputs[ch] != nullptr)
                {
                    std::memset(outputs[ch], 0, bytes);
                }
            }
        }
    }

    int SharedAsioDuplexEndpoint::streamCallback(const void *inputBuffer,
                                                 void *outputBuffer,
                                                 unsigned long framesPerBuffer,
                                                 const PaStreamCallbackTimeInfo *,
                                                 PaStreamCallbackFlags,
                                                 void *userData)
    {
        auto *self = static_cast<SharedAsioDuplexEndpoint *>(userData);
        if (self == nullptr)
        {
            return paContinue;
        }
        const auto *const *in = static_cast<const float *const *>(inputBuffer);
        auto *const *out = static_cast<float *const *>(outputBuffer);
        self->processBlock(in,
                           self->inputChannels_,
                           out,
                           self->outputChannels_,
                           static_cast<int>(framesPerBuffer));
        return paContinue;
    }
} // namespace ducks::native
