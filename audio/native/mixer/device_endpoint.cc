#include "audio/native/mixer/device_endpoint.h"

#include <algorithm>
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
} // namespace ducks::native
