#include "audio/native/device_controller.h"

#ifdef _WIN32
#ifndef WIN32_LEAN_AND_MEAN
#define WIN32_LEAN_AND_MEAN
#endif
#ifndef NOMINMAX
#define NOMINMAX
#endif
#include <windows.h>
#include <mmsystem.h>
#endif

#include <algorithm>
#include <chrono>
#include <cmath>
#include <cstring>
#include <thread>

#include "spdlog/spdlog.h"

#include "audio/native/mixer/stereo_ring_buffer.h"

namespace ducks::native
{
    namespace
    {
        const std::vector<double> &commonSampleRates()
        {
            static const std::vector<double> kRates = {44100.0, 48000.0, 96000.0};
            return kRates;
        }

        const std::vector<int> &commonBufferSizes()
        {
            static const std::vector<int> kSizes = {64, 128, 256, 512, 1024};
            return kSizes;
        }

        std::vector<double> buildSampleRateList(double defaultRate)
        {
            std::vector<double> rates = commonSampleRates();
            if (defaultRate > 0.0)
            {
                const bool exists = std::any_of(rates.begin(), rates.end(), [defaultRate](double r) {
                    return std::abs(r - defaultRate) < 1.0;
                });
                if (!exists)
                {
                    rates.push_back(defaultRate);
                    std::sort(rates.begin(), rates.end());
                }
            }
            return rates;
        }

        Device buildDeviceInfo(const PaDeviceInfo *info)
        {
            Device dev;
            if (info == nullptr)
            {
                return dev;
            }
            dev.name = info->name != nullptr ? info->name : "";
            dev.defaultBufferSize = AudioDeviceController::kDefaultBufferSize;
            dev.availableSampleRates = buildSampleRateList(info->defaultSampleRate);
            dev.availableBufferSizes = commonBufferSizes();

            const int inCh = std::max(0, info->maxInputChannels);
            dev.inputChannelNames.reserve(static_cast<std::size_t>(inCh));
            for (int c = 0; c < inCh; ++c)
            {
                dev.inputChannelNames.push_back("Input " + std::to_string(c + 1));
            }

            const int outCh = std::max(0, info->maxOutputChannels);
            dev.outputChannelNames.reserve(static_cast<std::size_t>(outCh));
            for (int c = 0; c < outCh; ++c)
            {
                dev.outputChannelNames.push_back("Output " + std::to_string(c + 1));
            }
            return dev;
        }

        DeviceType enumerateHostApiDevices(PaHostApiIndex hostApiIdx,
                                           std::string_view typeName,
                                           bool hasSeparateIO)
        {
            DeviceType dt;
            dt.name = std::string(typeName);
            dt.hasSeparateInputsAndOutputs = hasSeparateIO;

            const PaDeviceIndex count = Pa_GetDeviceCount();
            for (PaDeviceIndex i = 0; i < count; ++i)
            {
                const PaDeviceInfo *info = Pa_GetDeviceInfo(i);
                if (info == nullptr || info->hostApi != hostApiIdx)
                {
                    continue;
                }
                if (info->maxInputChannels > 0)
                {
                    dt.inputs.push_back(buildDeviceInfo(info));
                }
                if (info->maxOutputChannels > 0)
                {
                    dt.outputs.push_back(buildDeviceInfo(info));
                }
            }
            return dt;
        }

#ifdef _WIN32
        std::string wideToUtf8(const wchar_t *wstr)
        {
            if (wstr == nullptr || *wstr == L'\0')
            {
                return {};
            }
            const int needed = WideCharToMultiByte(CP_UTF8, 0, wstr, -1, nullptr, 0, nullptr, nullptr);
            if (needed <= 1)
            {
                return {};
            }
            std::string out(static_cast<std::size_t>(needed - 1), '\0');
            WideCharToMultiByte(CP_UTF8, 0, wstr, -1, out.data(), needed, nullptr, nullptr);
            return out;
        }

        int shortMidiMessageSize(uint8_t status) noexcept
        {
            if (status < 0x80u)
            {
                return 0;
            }
            switch (status & 0xF0u)
            {
            case 0xC0u:
            case 0xD0u:
                return 2;
            case 0x80u:
            case 0x90u:
            case 0xA0u:
            case 0xB0u:
            case 0xE0u:
                return 3;
            default:
                return 0;
            }
        }
#endif

        void zeroOutputs(float *const *outputs, int numOutputChannels, int numFrames) noexcept
        {
            if (outputs == nullptr || numOutputChannels <= 0 || numFrames <= 0)
            {
                return;
            }
            const std::size_t bytes = sizeof(float) * static_cast<std::size_t>(numFrames);
            for (int ch = 0; ch < numOutputChannels; ++ch)
            {
                if (outputs[ch] != nullptr)
                {
                    std::memset(outputs[ch], 0, bytes);
                }
            }
        }
    } // namespace

    struct AudioDeviceController::MidiState
    {
        struct OpenPort
        {
            std::string identifier;
            AudioDeviceController *owner = nullptr;
            std::atomic<bool> enabled{true};
#ifdef _WIN32
            HMIDIIN handle = nullptr;
#endif
            ~OpenPort()
            {
#ifdef _WIN32
                if (handle != nullptr)
                {
                    midiInStop(handle);
                    midiInReset(handle);
                    midiInClose(handle);
                    handle = nullptr;
                }
#endif
            }
        };

#ifdef _WIN32
        static void CALLBACK midiInCallback(HMIDIIN,
                                            UINT wMsg,
                                            DWORD_PTR dwInstance,
                                            DWORD_PTR dwParam1,
                                            DWORD_PTR)
        {
            if (wMsg != MIM_DATA)
            {
                return;
            }
            auto *port = reinterpret_cast<OpenPort *>(dwInstance);
            if (port == nullptr || port->owner == nullptr ||
                !port->enabled.load(std::memory_order_relaxed))
            {
                return;
            }
            const uint8_t status = static_cast<uint8_t>(dwParam1 & 0xFFu);
            const int msgSize = shortMidiMessageSize(status);
            if (msgSize <= 0)
            {
                return;
            }
            MidiEvent ev;
            ev.sampleOffset = 0;
            ev.size = msgSize;
            ev.data[0] = status;
            ev.data[1] = static_cast<uint8_t>((dwParam1 >> 8) & 0xFFu);
            ev.data[2] = static_cast<uint8_t>((dwParam1 >> 16) & 0xFFu);
            port->owner->pushMidiEvent(ev);
        }
#endif

        std::vector<std::unique_ptr<OpenPort>> ports;
    };

    AudioDeviceController::AudioDeviceController()
        : bridgeRingBuffer_(std::make_unique<ducks::StereoRingBuffer>()),
          midiState_(std::make_unique<MidiState>())
    {
        callbackMidiBuffer_.reserve(kMaxMidiDrainPerBlock);
        initialised_.store(paLease_.isInitialized(), std::memory_order_release);
        if (!paLease_.isInitialized())
        {
            spdlog::error("AudioDeviceController: PortAudio initialization failed: {}",
                          paLease_.errorMessage());
        }
    }

    AudioDeviceController::~AudioDeviceController()
    {
        shutdown();
    }

    bool AudioDeviceController::isInitialised() const noexcept
    {
        return initialised_.load(std::memory_order_acquire);
    }

    std::string AudioDeviceController::initialiseDefaultDevices(int inputChannels, int outputChannels)
    {
        std::lock_guard<std::mutex> lock(mutex_);
        if (!paLease_.isInitialized())
        {
            if (!paLease_.acquire())
            {
                return "PortAudio failed to initialize: " + paLease_.errorMessage();
            }
            initialised_.store(true, std::memory_order_release);
        }

        requestedInputChannels_ = std::max(0, inputChannels);
        requestedOutputChannels_ = std::max(0, outputChannels);

        const std::array<PaHostApiTypeId, 3> preferredApis = {paWASAPI, paDirectSound, paMME};
        PaHostApiIndex chosenApiIdx = -1;
        ResolvedDeviceType resolved{};

        for (PaHostApiTypeId apiId : preferredApis)
        {
            const PaHostApiIndex idx = findHostApiIndex(apiId);
            if (idx < 0)
            {
                continue;
            }
            const PaHostApiInfo *apiInfo = Pa_GetHostApiInfo(idx);
            if (apiInfo == nullptr)
            {
                continue;
            }
            const bool hasOut = outputChannels <= 0 || apiInfo->defaultOutputDevice != paNoDevice;
            const bool hasIn = inputChannels <= 0 || apiInfo->defaultInputDevice != paNoDevice;
            if (hasOut || hasIn)
            {
                chosenApiIdx = idx;
                if (apiId == paWASAPI)
                {
                    resolved = *resolveDeviceType(kDeviceTypeWasapiShared);
                }
                else if (apiId == paDirectSound)
                {
                    resolved = *resolveDeviceType(kDeviceTypeDirectSound);
                }
                else
                {
                    resolved = *resolveDeviceType(kDeviceTypeMme);
                }
                break;
            }
        }

        if (chosenApiIdx < 0)
        {
            const PaHostApiIndex fallback = Pa_GetDefaultHostApi();
            if (fallback >= 0)
            {
                chosenApiIdx = fallback;
                const PaHostApiInfo *apiInfo = Pa_GetHostApiInfo(fallback);
                resolved.hostApiType = apiInfo != nullptr ? apiInfo->type : paWASAPI;
                resolved.wasapiExclusive = false;
                resolved.hasSeparateInputsAndOutputs = resolved.hostApiType != paASIO;
                resolved.canonicalName = (apiInfo != nullptr && apiInfo->name != nullptr)
                                             ? std::string(apiInfo->name)
                                             : std::string(kDeviceTypeWasapiShared);
            }
        }

        if (chosenApiIdx < 0)
        {
            spdlog::warn("AudioDeviceController: no audio host APIs available");
            return "No audio devices available";
        }

        const PaHostApiInfo *apiInfo = Pa_GetHostApiInfo(chosenApiIdx);
        PaDeviceIndex inDev = (requestedInputChannels_ > 0 && apiInfo != nullptr)
                                  ? apiInfo->defaultInputDevice
                                  : paNoDevice;
        PaDeviceIndex outDev = (requestedOutputChannels_ > 0 && apiInfo != nullptr)
                                   ? apiInfo->defaultOutputDevice
                                   : paNoDevice;

        if (inDev == paNoDevice && outDev == paNoDevice)
        {
            spdlog::warn("AudioDeviceController: no default input or output device found");
            return "No default audio devices available";
        }

        std::string err = openDevicesLocked(resolved, chosenApiIdx, inDev, outDev);
        if (!err.empty() && inDev != paNoDevice && outDev != paNoDevice)
        {
            spdlog::warn("AudioDeviceController: full-duplex default open failed ({}); retrying output-only", err);
            err = openDevicesLocked(resolved, chosenApiIdx, paNoDevice, outDev);
        }

        const std::string logMsg = err.empty() ? "no errors" : err;
        spdlog::info("Device initializing inputs[{}] outputs[{}]: {}",
                     inputChannels,
                     outputChannels,
                     logMsg);
        return err;
    }

    std::vector<DeviceType> AudioDeviceController::listAudioDevices(std::string_view typeFilter) const
    {
        std::lock_guard<std::mutex> lock(mutex_);
        std::vector<DeviceType> result;
        if (!paLease_.isInitialized())
        {
            return result;
        }

        struct CandidateType
        {
            PaHostApiTypeId apiId;
            std::string_view name;
            bool separateIO;
        };

        std::vector<CandidateType> candidates;
        candidates.push_back({paWASAPI, kDeviceTypeWasapiShared, true});
        candidates.push_back({paWASAPI, kDeviceTypeWasapiExclusive, true});
        candidates.push_back({paDirectSound, kDeviceTypeDirectSound, true});
#if defined(DUCKS_PORTAUDIO_HAS_ASIO) && DUCKS_PORTAUDIO_HAS_ASIO
        candidates.push_back({paASIO, kDeviceTypeAsio, false});
#endif
        candidates.push_back({paMME, kDeviceTypeMme, true});

        for (const auto &cand : candidates)
        {
            if (!typeFilter.empty() && cand.name != typeFilter)
            {
                continue;
            }
            const PaHostApiIndex hostIdx = findHostApiIndex(cand.apiId);
            if (hostIdx < 0)
            {
                continue;
            }
            DeviceType dt = enumerateHostApiDevices(hostIdx, cand.name, cand.separateIO);
            spdlog::debug("Listed DeviceType: {} separateInOut={} inputs={} outputs={}",
                          dt.name,
                          dt.hasSeparateInputsAndOutputs,
                          dt.inputs.size(),
                          dt.outputs.size());
            result.push_back(std::move(dt));
        }

        return result;
    }

    std::string AudioDeviceController::setAudioDevice(std::string_view type,
                                                      std::string_view input,
                                                      std::string_view output,
                                                      double requestedSampleRate,
                                                      int requestedBufferSize)
    {
        std::lock_guard<std::mutex> lock(mutex_);
        if (!paLease_.isInitialized())
        {
            return "Audio device controller is not initialized";
        }

        const std::string_view effectiveType = type.empty()
                                                   ? (currentType_.empty() ? kDeviceTypeWasapiShared : std::string_view(currentType_))
                                                   : type;
        const auto resolvedOpt = resolveDeviceType(effectiveType);
        if (!resolvedOpt.has_value())
        {
            return "Unsupported audio device type: " + std::string(effectiveType);
        }
        const ResolvedDeviceType resolved = *resolvedOpt;

        const PaHostApiIndex hostApiIdx = findHostApiIndex(resolved.hostApiType);
        if (hostApiIdx < 0)
        {
            return "Audio host API not available: " + resolved.canonicalName;
        }
        const PaHostApiInfo *hostInfo = Pa_GetHostApiInfo(hostApiIdx);
        if (hostInfo == nullptr)
        {
            return "Failed to query audio host API: " + resolved.canonicalName;
        }

        PaDeviceIndex inDev = paNoDevice;
        PaDeviceIndex outDev = paNoDevice;

        if (!resolved.hasSeparateInputsAndOutputs)
        {
            const std::string_view unified = !input.empty() ? input : output;
            if (!unified.empty())
            {
                PaDeviceIndex dev = findDeviceByName(hostApiIdx, unified, false, false);
                if (dev == paNoDevice)
                {
                    return "Audio device not found: " + std::string(unified);
                }
                const PaDeviceInfo *info = Pa_GetDeviceInfo(dev);
                if (info != nullptr && info->maxInputChannels > 0)
                {
                    inDev = dev;
                }
                if (info != nullptr && info->maxOutputChannels > 0)
                {
                    outDev = dev;
                }
            }
            else
            {
                inDev = hostInfo->defaultInputDevice;
                outDev = hostInfo->defaultOutputDevice;
            }
        }
        else
        {
            if (!input.empty())
            {
                inDev = findDeviceByName(hostApiIdx, input, true, false);
                if (inDev == paNoDevice)
                {
                    return "Input audio device not found: " + std::string(input);
                }
            }
            else if (resolved.canonicalName == currentType_ && !currentInputName_.empty())
            {
                inDev = findDeviceByName(hostApiIdx, currentInputName_, true, false);
            }
            else if (requestedInputChannels_ > 0)
            {
                inDev = hostInfo->defaultInputDevice;
            }

            if (!output.empty())
            {
                outDev = findDeviceByName(hostApiIdx, output, false, true);
                if (outDev == paNoDevice)
                {
                    return "Output audio device not found: " + std::string(output);
                }
            }
            else if (resolved.canonicalName == currentType_ && !currentOutputName_.empty())
            {
                outDev = findDeviceByName(hostApiIdx, currentOutputName_, false, true);
            }
            else if (requestedOutputChannels_ > 0)
            {
                outDev = hostInfo->defaultOutputDevice;
            }
        }

        if (inDev == paNoDevice && outDev == paNoDevice)
        {
            return "No matching input or output audio devices found for " + resolved.canonicalName;
        }

        const std::string err =
            openDevicesLocked(resolved, hostApiIdx, inDev, outDev, requestedSampleRate, requestedBufferSize);
        if (!err.empty())
        {
            spdlog::error("Problem setting audio device: type[{}] input[{}] output[{}] : {}",
                          type,
                          input,
                          output,
                          err);
        }
        else
        {
            suspended_ = false;
            spdlog::debug("Successfully set audio device: type[{}] input[{}] output[{}]",
                          resolved.canonicalName,
                          currentInputName_,
                          currentOutputName_);
        }
        return err;
    }

    std::optional<CurrentDeviceInfo> AudioDeviceController::currentAudioDeviceInfo() const
    {
        std::lock_guard<std::mutex> lock(mutex_);
        if (!streamOpen_ && !suspended_)
        {
            return std::nullopt;
        }

        CurrentDeviceInfo info;
        info.type = currentType_;
        info.inputDeviceName = currentInputName_;
        info.outputDeviceName = currentOutputName_;
        info.name = !currentOutputName_.empty() ? currentOutputName_ : currentInputName_;
        info.sampleRate = actualSampleRate_;
        info.bufferSize = actualBufferSize_;
        info.sampleRates = currentSampleRates_;
        info.bufferSizes = currentBufferSizes_;
        return info;
    }

    std::pair<double, int> AudioDeviceController::audioSetupOrDefault() const
    {
        std::lock_guard<std::mutex> lock(mutex_);
        const double sr = (streamOpen_ && actualSampleRate_ > 0.0) ? actualSampleRate_ : kDefaultSampleRate;
        const int bs = (streamOpen_ && actualBufferSize_ > 0) ? actualBufferSize_ : kDefaultBufferSize;
        return {sr, bs};
    }

    void AudioDeviceController::setAudioCallback(AudioCallback callback)
    {
        auto shared = callback
                          ? std::make_shared<const AudioCallback>(std::move(callback))
                          : std::shared_ptr<const AudioCallback>{};
        callbackLock_.lock();
        audioCallback_ = std::move(shared);
        callbackLock_.unlock();
    }

    void AudioDeviceController::clearAudioCallback()
    {
        callbackLock_.lock();
        audioCallback_.reset();
        callbackLock_.unlock();
    }

    void AudioDeviceController::setDeviceChangedCallback(DeviceChangedCallback callback)
    {
        std::lock_guard<std::mutex> lock(mutex_);
        deviceChangedCallback_ = std::move(callback);
    }

    void AudioDeviceController::suspendStreams()
    {
        std::lock_guard<std::mutex> lock(mutex_);
        if (streamOpen_)
        {
            spdlog::info("AudioDeviceController: suspending streams [{}: in='{}' out='{}'] for mixer",
                         currentType_,
                         currentInputName_,
                         currentOutputName_);
            closeStreamsLocked();
        }
        suspended_ = true;
    }

    std::string AudioDeviceController::resumeStreams()
    {
        std::string prevType;
        std::string prevIn;
        std::string prevOut;
        int reqIn = 2;
        int reqOut = 2;
        {
            std::lock_guard<std::mutex> lock(mutex_);
            if (!suspended_)
            {
                return {};
            }
            suspended_ = false;
            if (streamOpen_)
            {
                return {};
            }
            prevType = currentType_;
            prevIn = currentInputName_;
            prevOut = currentOutputName_;
            reqIn = requestedInputChannels_;
            reqOut = requestedOutputChannels_;
        }

        if (!prevType.empty())
        {
            std::string err = setAudioDevice(prevType, prevIn, prevOut);
            if (!err.empty())
            {
                // Hardware USB interfaces (e.g., Yamaha Steinberg USB ASIO) can take
                // ~150-250 ms after ASIOExit() before releasing the endpoint back to WASAPI.
                std::this_thread::sleep_for(std::chrono::milliseconds(250));
                err = setAudioDevice(prevType, prevIn, prevOut);
            }
            if (err.empty())
            {
                return {};
            }
            spdlog::warn("AudioDeviceController: failed resuming previous device [{}]: {}; falling back to defaults",
                         prevType,
                         err);
        }
        return initialiseDefaultDevices(reqIn, reqOut);
    }

    bool AudioDeviceController::isSuspended() const noexcept
    {
        std::lock_guard<std::mutex> lock(mutex_);
        return suspended_;
    }

    bool AudioDeviceController::refreshDevices()
    {
        bool wasOpen = false;
        bool wasSuspended = false;
        std::string prevType;
        std::string prevIn;
        std::string prevOut;
        {
            std::lock_guard<std::mutex> lock(mutex_);
            if (!paLease_.isInitialized() || PortAudioLease::activeLeaseCount() != 1)
            {
                return false;
            }
            wasOpen = streamOpen_;
            wasSuspended = suspended_;
            prevType = currentType_;
            prevIn = currentInputName_;
            prevOut = currentOutputName_;

            closeStreamsLocked();
            if (!paLease_.reinitializeIfSoleHolder())
            {
                initialised_.store(false, std::memory_order_release);
                spdlog::warn("AudioDeviceController: PortAudio re-initialization failed: {}",
                             paLease_.errorMessage());
                return false;
            }
            initialised_.store(true, std::memory_order_release);
        }

        spdlog::info("AudioDeviceController: refreshed PortAudio device catalog (WASAPI/ASIO)");

        if (wasOpen && !wasSuspended && !prevType.empty())
        {
            const std::string err = setAudioDevice(prevType, prevIn, prevOut);
            if (!err.empty())
            {
                spdlog::warn("AudioDeviceController: failed reopening [{}] after refresh: {}",
                             prevType,
                             err);
            }
        }
        return true;
    }

    void AudioDeviceController::closeStreamsLocked()
    {
        if (bridgeInputStream_ != nullptr)
        {
            Pa_StopStream(bridgeInputStream_);
            Pa_CloseStream(bridgeInputStream_);
            bridgeInputStream_ = nullptr;
        }
        if (mainStream_ != nullptr)
        {
            Pa_StopStream(mainStream_);
            Pa_CloseStream(mainStream_);
            mainStream_ = nullptr;
        }
        bridgeMode_ = false;
        streamOpen_ = false;
        activeInputChannels_ = 0;
        activeOutputChannels_ = 0;
    }

    bool AudioDeviceController::openSingleStreamLocked(const ResolvedDeviceType &resolved,
                                                       PaDeviceIndex inputDevice,
                                                       int inputChannels,
                                                       PaDeviceIndex outputDevice,
                                                       int outputChannels,
                                                       double sampleRate,
                                                       std::string *errorOut,
                                                       int requestedBufferSize)
    {
        PaStreamParameters inParams{};
        PaStreamParameters outParams{};
        PaStreamParameters *inPtr = nullptr;
        PaStreamParameters *outPtr = nullptr;

#ifdef _WIN32
        PaWasapiStreamInfo wasapiIn = makeWasapiStreamInfo(resolved.wasapiExclusive);
        PaWasapiStreamInfo wasapiOut = makeWasapiStreamInfo(resolved.wasapiExclusive);
#endif

        if (inputDevice != paNoDevice && inputChannels > 0)
        {
            const PaDeviceInfo *inInfo = Pa_GetDeviceInfo(inputDevice);
            inParams.device = inputDevice;
            inParams.channelCount = inputChannels;
            inParams.sampleFormat = paFloat32 | paNonInterleaved;
            inParams.suggestedLatency = inInfo != nullptr ? inInfo->defaultLowInputLatency : 0.01;
            inParams.hostApiSpecificStreamInfo = nullptr;
#ifdef _WIN32
            if (resolved.hostApiType == paWASAPI)
            {
                inParams.hostApiSpecificStreamInfo = &wasapiIn;
            }
#endif
            inPtr = &inParams;
        }

        if (outputDevice != paNoDevice && outputChannels > 0)
        {
            const PaDeviceInfo *outInfo = Pa_GetDeviceInfo(outputDevice);
            outParams.device = outputDevice;
            outParams.channelCount = outputChannels;
            outParams.sampleFormat = paFloat32 | paNonInterleaved;
            outParams.suggestedLatency = outInfo != nullptr ? outInfo->defaultLowOutputLatency : 0.01;
            outParams.hostApiSpecificStreamInfo = nullptr;
#ifdef _WIN32
            if (resolved.hostApiType == paWASAPI)
            {
                outParams.hostApiSpecificStreamInfo = &wasapiOut;
            }
#endif
            outPtr = &outParams;
        }

        const unsigned long preferredFrames =
            requestedBufferSize > 0
                ? static_cast<unsigned long>(requestedBufferSize)
                : ((resolved.hostApiType == paWASAPI && !resolved.wasapiExclusive)
                       ? paFramesPerBufferUnspecified
                       : static_cast<unsigned long>(kDefaultBufferSize));

        activeInputChannels_ = inPtr != nullptr ? inputChannels : 0;
        activeOutputChannels_ = outPtr != nullptr ? outputChannels : 0;

        PaStream *stream = nullptr;
        PaError err = Pa_OpenStream(&stream,
                                    inPtr,
                                    outPtr,
                                    sampleRate,
                                    preferredFrames,
                                    paClipOff,
                                    &AudioDeviceController::duplexStreamCallback,
                                    this);
        if (err != paNoError && preferredFrames != paFramesPerBufferUnspecified)
        {
            err = Pa_OpenStream(&stream,
                                inPtr,
                                outPtr,
                                sampleRate,
                                paFramesPerBufferUnspecified,
                                paClipOff,
                                &AudioDeviceController::duplexStreamCallback,
                                this);
        }

        if (err != paNoError || stream == nullptr)
        {
            if (errorOut != nullptr)
            {
                *errorOut = formatPortAudioError(err);
            }
            activeInputChannels_ = 0;
            activeOutputChannels_ = 0;
            return false;
        }

        mainStream_ = stream;
        bridgeMode_ = false;
        const PaStreamInfo *sInfo = Pa_GetStreamInfo(mainStream_);
        actualSampleRate_ = (sInfo != nullptr && sInfo->sampleRate > 0.0) ? sInfo->sampleRate : sampleRate;
        actualBufferSize_ = requestedBufferSize > 0 ? requestedBufferSize : kDefaultBufferSize;

        notifyDeviceChanged(actualSampleRate_, actualBufferSize_);

        err = Pa_StartStream(mainStream_);
        if (err != paNoError)
        {
            if (errorOut != nullptr)
            {
                *errorOut = formatPortAudioError(err);
            }
            Pa_CloseStream(mainStream_);
            mainStream_ = nullptr;
            activeInputChannels_ = 0;
            activeOutputChannels_ = 0;
            return false;
        }

        return true;
    }

    bool AudioDeviceController::openBridgeStreamsLocked(const ResolvedDeviceType &resolved,
                                                        PaDeviceIndex inputDevice,
                                                        int inputChannels,
                                                        PaDeviceIndex outputDevice,
                                                        int outputChannels,
                                                        std::string *errorOut)
    {
        const PaDeviceInfo *inInfo = Pa_GetDeviceInfo(inputDevice);
        const PaDeviceInfo *outInfo = Pa_GetDeviceInfo(outputDevice);
        if (inInfo == nullptr || outInfo == nullptr)
        {
            if (errorOut != nullptr)
            {
                *errorOut = "Invalid input or output device for dual-stream bridge";
            }
            return false;
        }

        const double inRate = inInfo->defaultSampleRate > 0.0 ? inInfo->defaultSampleRate : kDefaultSampleRate;
        const double outRate = outInfo->defaultSampleRate > 0.0 ? outInfo->defaultSampleRate : kDefaultSampleRate;

        bridgeRingBuffer_->reset();
        bridgeLeft_.assign(kBridgeScratchFrames, 0.0f);
        bridgeRight_.assign(kBridgeScratchFrames, 0.0f);
        bridgeInputSampleRate_ = inRate;
        actualSampleRate_ = outRate;
        actualBufferSize_ = kDefaultBufferSize;

        const int clampedInCh = std::min(inputChannels, 2);
        activeInputChannels_ = clampedInCh;
        activeOutputChannels_ = outputChannels;

        PaStreamParameters inParams{};
        inParams.device = inputDevice;
        inParams.channelCount = clampedInCh;
        inParams.sampleFormat = paFloat32 | paNonInterleaved;
        inParams.suggestedLatency = inInfo->defaultLowInputLatency;
        inParams.hostApiSpecificStreamInfo = nullptr;

        PaStreamParameters outParams{};
        outParams.device = outputDevice;
        outParams.channelCount = outputChannels;
        outParams.sampleFormat = paFloat32 | paNonInterleaved;
        outParams.suggestedLatency = outInfo->defaultLowOutputLatency;
        outParams.hostApiSpecificStreamInfo = nullptr;

#ifdef _WIN32
        PaWasapiStreamInfo wasapiIn = makeWasapiStreamInfo(resolved.wasapiExclusive);
        PaWasapiStreamInfo wasapiOut = makeWasapiStreamInfo(resolved.wasapiExclusive);
        if (resolved.hostApiType == paWASAPI)
        {
            inParams.hostApiSpecificStreamInfo = &wasapiIn;
            outParams.hostApiSpecificStreamInfo = &wasapiOut;
        }
#endif

        PaStream *inStream = nullptr;
        PaError err = Pa_OpenStream(&inStream,
                                    &inParams,
                                    nullptr,
                                    inRate,
                                    paFramesPerBufferUnspecified,
                                    paClipOff,
                                    &AudioDeviceController::bridgeInputCallback,
                                    this);
        if (err != paNoError || inStream == nullptr)
        {
            if (errorOut != nullptr)
            {
                *errorOut = "Dual-stream input open failed: " + formatPortAudioError(err);
            }
            return false;
        }

        PaStream *outStream = nullptr;
        err = Pa_OpenStream(&outStream,
                            nullptr,
                            &outParams,
                            outRate,
                            paFramesPerBufferUnspecified,
                            paClipOff,
                            &AudioDeviceController::bridgeOutputCallback,
                            this);
        if (err != paNoError || outStream == nullptr)
        {
            Pa_CloseStream(inStream);
            if (errorOut != nullptr)
            {
                *errorOut = "Dual-stream output open failed: " + formatPortAudioError(err);
            }
            return false;
        }

        bridgeInputStream_ = inStream;
        mainStream_ = outStream;
        bridgeMode_ = true;

        if (const PaStreamInfo *inSInfo = Pa_GetStreamInfo(bridgeInputStream_);
            inSInfo != nullptr && inSInfo->sampleRate > 0.0)
        {
            bridgeInputSampleRate_ = inSInfo->sampleRate;
        }
        if (const PaStreamInfo *outSInfo = Pa_GetStreamInfo(mainStream_);
            outSInfo != nullptr && outSInfo->sampleRate > 0.0)
        {
            actualSampleRate_ = outSInfo->sampleRate;
        }

        notifyDeviceChanged(actualSampleRate_, actualBufferSize_);

        err = Pa_StartStream(bridgeInputStream_);
        if (err != paNoError)
        {
            if (errorOut != nullptr)
            {
                *errorOut = "Dual-stream input start failed: " + formatPortAudioError(err);
            }
            closeStreamsLocked();
            return false;
        }

        err = Pa_StartStream(mainStream_);
        if (err != paNoError)
        {
            if (errorOut != nullptr)
            {
                *errorOut = "Dual-stream output start failed: " + formatPortAudioError(err);
            }
            closeStreamsLocked();
            return false;
        }

        spdlog::info("AudioDeviceController: opened dual-stream bridge mode (in={}Hz -> out={}Hz)",
                     bridgeInputSampleRate_,
                     actualSampleRate_);
        return true;
    }

    std::string AudioDeviceController::openDevicesLocked(const ResolvedDeviceType &resolved,
                                                         PaHostApiIndex /*hostApiIdx*/,
                                                         PaDeviceIndex inputDevice,
                                                         PaDeviceIndex outputDevice,
                                                         double requestedSampleRate,
                                                         int requestedBufferSize)
    {
        closeStreamsLocked();

        const PaDeviceInfo *inInfo = (inputDevice != paNoDevice) ? Pa_GetDeviceInfo(inputDevice) : nullptr;
        const PaDeviceInfo *outInfo = (outputDevice != paNoDevice) ? Pa_GetDeviceInfo(outputDevice) : nullptr;

        const int desiredIn = requestedInputChannels_ > 0 ? requestedInputChannels_ : 2;
        const int desiredOut = requestedOutputChannels_ > 0 ? requestedOutputChannels_ : 2;
        const int inCh = (inInfo != nullptr) ? std::min(desiredIn, inInfo->maxInputChannels) : 0;
        const int outCh = (outInfo != nullptr) ? std::min(desiredOut, outInfo->maxOutputChannels) : 0;

        if (inCh <= 0 && outCh <= 0)
        {
            return "Selected devices have no usable input or output channels";
        }

        double targetRate = kDefaultSampleRate;
        if (requestedSampleRate > 0.0)
        {
            targetRate = requestedSampleRate;
        }
        else if (outInfo != nullptr && outInfo->defaultSampleRate > 0.0)
        {
            targetRate = outInfo->defaultSampleRate;
        }
        else if (inInfo != nullptr && inInfo->defaultSampleRate > 0.0)
        {
            targetRate = inInfo->defaultSampleRate;
        }

        std::string err;
        bool opened = false;

        // Try single-stream open first when simplex, unified (ASIO), or sample rates match.
        const bool ratesDiffer = (inCh > 0 && outCh > 0 &&
                                  inInfo != nullptr && outInfo != nullptr &&
                                  inInfo->defaultSampleRate > 0.0 && outInfo->defaultSampleRate > 0.0 &&
                                  std::abs(inInfo->defaultSampleRate - outInfo->defaultSampleRate) > 1.0);

        if (!ratesDiffer || !resolved.hasSeparateInputsAndOutputs || requestedSampleRate > 0.0)
        {
            opened = openSingleStreamLocked(
                resolved, inputDevice, inCh, outputDevice, outCh, targetRate, &err, requestedBufferSize);
        }

        if (!opened && inCh > 0 && outCh > 0 && resolved.hasSeparateInputsAndOutputs)
        {
            std::string bridgeErr;
            if (openBridgeStreamsLocked(resolved, inputDevice, inCh, outputDevice, outCh, &bridgeErr))
            {
                opened = true;
                err.clear();
            }
            else if (err.empty())
            {
                err = std::move(bridgeErr);
            }
            else
            {
                err += "; " + bridgeErr;
            }
        }

        if (!opened)
        {
            return err.empty() ? "Failed to open PortAudio stream" : err;
        }

        currentType_ = resolved.canonicalName;
        currentInputName_ = (inInfo != nullptr && inInfo->name != nullptr) ? inInfo->name : "";
        currentOutputName_ = (outInfo != nullptr && outInfo->name != nullptr) ? outInfo->name : "";
        currentSampleRates_ = buildSampleRateList(actualSampleRate_);
        currentBufferSizes_ = commonBufferSizes();
        streamOpen_ = true;
        return {};
    }

    void AudioDeviceController::notifyDeviceChanged(double sampleRate, int bufferSize)
    {
        if (deviceChangedCallback_)
        {
            deviceChangedCallback_(sampleRate, bufferSize);
        }
    }

    void AudioDeviceController::pushMidiEvent(const MidiEvent &event) noexcept
    {
        midiQueueLock_.lock();
        if (midiCount_ >= kMidiQueueCapacity)
        {
            midiReadIdx_ = (midiReadIdx_ + 1) % kMidiQueueCapacity;
            --midiCount_;
        }
        midiQueue_[midiWriteIdx_] = event;
        midiWriteIdx_ = (midiWriteIdx_ + 1) % kMidiQueueCapacity;
        ++midiCount_;
        midiQueueLock_.unlock();
    }

    void AudioDeviceController::drainMidiEvents(MidiBuffer &dst) noexcept
    {
        dst.clear();
        midiQueueLock_.lock();
        const std::size_t toDrain = std::min(midiCount_, kMaxMidiDrainPerBlock);
        for (std::size_t i = 0; i < toDrain; ++i)
        {
            dst.push_back(midiQueue_[midiReadIdx_]);
            midiReadIdx_ = (midiReadIdx_ + 1) % kMidiQueueCapacity;
        }
        midiCount_ -= toDrain;
        midiQueueLock_.unlock();
    }

    int AudioDeviceController::duplexStreamCallback(const void *inputBuffer,
                                                    void *outputBuffer,
                                                    unsigned long framesPerBuffer,
                                                    const PaStreamCallbackTimeInfo *,
                                                    PaStreamCallbackFlags,
                                                    void *userData)
    {
        auto *self = static_cast<AudioDeviceController *>(userData);
        if (self == nullptr)
        {
            return paContinue;
        }

        const int numFrames = static_cast<int>(framesPerBuffer);
        const auto *const *inputs = static_cast<const float *const *>(inputBuffer);
        auto *const *outputs = static_cast<float *const *>(outputBuffer);

        zeroOutputs(outputs, self->activeOutputChannels_, numFrames);
        self->drainMidiEvents(self->callbackMidiBuffer_);

        std::shared_ptr<const AudioCallback> cb;
        self->callbackLock_.lock();
        cb = self->audioCallback_;
        self->callbackLock_.unlock();

        if (cb != nullptr && *cb)
        {
            (*cb)(inputs,
                  inputs != nullptr ? self->activeInputChannels_ : 0,
                  outputs,
                  outputs != nullptr ? self->activeOutputChannels_ : 0,
                  numFrames,
                  self->callbackMidiBuffer_);
        }
        return paContinue;
    }

    int AudioDeviceController::bridgeInputCallback(const void *inputBuffer,
                                                   void *,
                                                   unsigned long framesPerBuffer,
                                                   const PaStreamCallbackTimeInfo *,
                                                   PaStreamCallbackFlags,
                                                   void *userData)
    {
        auto *self = static_cast<AudioDeviceController *>(userData);
        if (self == nullptr || inputBuffer == nullptr || self->bridgeRingBuffer_ == nullptr)
        {
            return paContinue;
        }

        const int numFrames = static_cast<int>(framesPerBuffer);
        if (numFrames <= 0 || self->activeInputChannels_ <= 0)
        {
            return paContinue;
        }

        const auto *const *inputs = static_cast<const float *const *>(inputBuffer);
        const float *left = inputs[0];
        const float *right = (self->activeInputChannels_ > 1) ? inputs[1] : nullptr;
        self->bridgeRingBuffer_->pushResampled(
            left, right, numFrames, self->bridgeInputSampleRate_, self->actualSampleRate_);
        return paContinue;
    }

    int AudioDeviceController::bridgeOutputCallback(const void *,
                                                    void *outputBuffer,
                                                    unsigned long framesPerBuffer,
                                                    const PaStreamCallbackTimeInfo *,
                                                    PaStreamCallbackFlags,
                                                    void *userData)
    {
        auto *self = static_cast<AudioDeviceController *>(userData);
        if (self == nullptr)
        {
            return paContinue;
        }

        const int numFrames = static_cast<int>(framesPerBuffer);
        auto *const *outputs = static_cast<float *const *>(outputBuffer);
        zeroOutputs(outputs, self->activeOutputChannels_, numFrames);
        self->drainMidiEvents(self->callbackMidiBuffer_);

        const float *inPtrs[2] = {nullptr, nullptr};
        int inCh = 0;
        if (self->bridgeRingBuffer_ != nullptr &&
            numFrames > 0 &&
            static_cast<std::size_t>(numFrames) <= self->bridgeLeft_.size())
        {
            self->bridgeRingBuffer_->pop(self->bridgeLeft_.data(), self->bridgeRight_.data(), numFrames);
            inPtrs[0] = self->bridgeLeft_.data();
            inPtrs[1] = self->bridgeRight_.data();
            inCh = std::min(self->activeInputChannels_, 2);
        }

        std::shared_ptr<const AudioCallback> cb;
        self->callbackLock_.lock();
        cb = self->audioCallback_;
        self->callbackLock_.unlock();

        if (cb != nullptr && *cb)
        {
            (*cb)(inCh > 0 ? inPtrs : nullptr,
                  inCh,
                  outputs,
                  outputs != nullptr ? self->activeOutputChannels_ : 0,
                  numFrames,
                  self->callbackMidiBuffer_);
        }
        return paContinue;
    }

    std::vector<MidiDeviceInfo> AudioDeviceController::listMidiDevices()
    {
        std::vector<MidiDeviceInfo> devices;
#ifdef _WIN32
        const UINT count = midiInGetNumDevs();
        devices.reserve(count);
        for (UINT i = 0; i < count; ++i)
        {
            MIDIINCAPSW caps{};
            if (midiInGetDevCapsW(i, &caps, sizeof(caps)) == MMSYSERR_NOERROR)
            {
                MidiDeviceInfo info;
                info.name = wideToUtf8(caps.szPname);
                if (info.name.empty())
                {
                    info.name = "MIDI Input " + std::to_string(i);
                }
                info.identifier = info.name;
                devices.push_back(std::move(info));
            }
        }
#endif
        return devices;
    }

    std::size_t AudioDeviceController::openMidiDeviceCount() const
    {
        std::lock_guard<std::mutex> lock(mutex_);
        return midiState_ != nullptr ? midiState_->ports.size() : 0u;
    }

    void AudioDeviceController::setupDefaultMidiDevices()
    {
        // Do not auto-open WinMM MIDI inputs at startup: on Windows, WinMM MIDI
        // input handles are exclusive per process, so opening a hardware device
        // here (e.g. Korg nanoKONTROL) steals it from Electron's Web MIDI API.
        // MIDI inputs are opened on demand via addMidiDevice() / toggleMidiDevice()
        // when the user explicitly enables one in Settings for VSTi routing.
        const auto available = listMidiDevices();
        spdlog::debug(
            "AudioDeviceController: discovered {} MIDI input device(s); leaving closed until explicitly enabled",
            available.size());
    }

    void AudioDeviceController::addMidiDevice(std::string_view deviceId)
    {
        if (deviceId.empty())
        {
            return;
        }
        std::lock_guard<std::mutex> lock(mutex_);
        if (midiState_ == nullptr)
        {
            return;
        }

        for (auto &existing : midiState_->ports)
        {
            if (existing != nullptr && existing->identifier == deviceId)
            {
                existing->enabled.store(true, std::memory_order_release);
                return;
            }
        }

#ifdef _WIN32
        const UINT count = midiInGetNumDevs();
        UINT matchedIndex = count;
        for (UINT i = 0; i < count; ++i)
        {
            MIDIINCAPSW caps{};
            if (midiInGetDevCapsW(i, &caps, sizeof(caps)) == MMSYSERR_NOERROR)
            {
                const std::string name = wideToUtf8(caps.szPname);
                if (name == deviceId || ("MIDI Input " + std::to_string(i)) == deviceId)
                {
                    matchedIndex = i;
                    break;
                }
            }
        }
        if (matchedIndex >= count)
        {
            spdlog::warn("AudioDeviceController: MIDI input device not found: {}", deviceId);
            return;
        }

        auto port = std::make_unique<MidiState::OpenPort>();
        port->identifier = std::string(deviceId);
        port->owner = this;
        port->enabled.store(true, std::memory_order_release);

        const MMRESULT res = midiInOpen(&port->handle,
                                        matchedIndex,
                                        reinterpret_cast<DWORD_PTR>(&MidiState::midiInCallback),
                                        reinterpret_cast<DWORD_PTR>(port.get()),
                                        CALLBACK_FUNCTION);
        if (res != MMSYSERR_NOERROR || port->handle == nullptr)
        {
            spdlog::warn("AudioDeviceController: midiInOpen failed for '{}' (err={})",
                         deviceId,
                         static_cast<unsigned>(res));
            return;
        }

        const MMRESULT startRes = midiInStart(port->handle);
        if (startRes != MMSYSERR_NOERROR)
        {
            spdlog::warn("AudioDeviceController: midiInStart failed for '{}' (err={})",
                         deviceId,
                         static_cast<unsigned>(startRes));
            return;
        }

        midiState_->ports.push_back(std::move(port));
        spdlog::info("Successfully added midi device {}", deviceId);
#endif
    }

    void AudioDeviceController::toggleMidiDevice(std::string_view deviceId, bool enabled)
    {
        if (deviceId.empty())
        {
            return;
        }
        {
            std::lock_guard<std::mutex> lock(mutex_);
            if (midiState_ != nullptr)
            {
                for (auto &port : midiState_->ports)
                {
                    if (port != nullptr && port->identifier == deviceId)
                    {
                        port->enabled.store(enabled, std::memory_order_release);
                        return;
                    }
                }
            }
        }
        if (enabled)
        {
            addMidiDevice(deviceId);
        }
    }

    void AudioDeviceController::shutdown()
    {
        clearAudioCallback();
        std::lock_guard<std::mutex> lock(mutex_);
        closeStreamsLocked();
        if (midiState_ != nullptr)
        {
            midiState_->ports.clear();
        }
        deviceChangedCallback_ = nullptr;
        initialised_.store(false, std::memory_order_release);
        paLease_.release();
    }

    namespace
    {
#ifdef _WIN32
        std::string formatWinMmMidiError(MMRESULT res)
        {
            switch (res)
            {
            case MMSYSERR_NOERROR:
                return {};
            case MMSYSERR_ALLOCATED:
                return "In use by another app (MMSYSERR_ALLOCATED)";
            case MMSYSERR_BADDEVICEID:
                return "MIDI device disconnected (MMSYSERR_BADDEVICEID)";
            case MMSYSERR_INVALFLAG:
                return "Invalid MIDI driver flag (MMSYSERR_INVALFLAG)";
            case MMSYSERR_INVALPARAM:
                return "Invalid MIDI device parameter (MMSYSERR_INVALPARAM)";
            case MMSYSERR_NOMEM:
                return "Out of memory opening MIDI port (MMSYSERR_NOMEM)";
            case MMSYSERR_NODRIVER:
                return "No MIDI driver installed (MMSYSERR_NODRIVER)";
            default:
                return "WinMM error " + std::to_string(static_cast<unsigned>(res));
            }
        }
#endif
    } // namespace

    struct MidiMonitorSession::Impl
    {
        static constexpr std::size_t kMaxQueuedPackets = 1024;

        struct MonitoredPort
        {
            std::string id;
            std::string name;
            Impl *owner = nullptr;
            bool opened = false;
            std::string error;
#ifdef _WIN32
            HMIDIIN handle = nullptr;
#endif
            ~MonitoredPort()
            {
#ifdef _WIN32
                if (handle != nullptr)
                {
                    midiInStop(handle);
                    midiInReset(handle);
                    midiInClose(handle);
                    handle = nullptr;
                }
#endif
            }
        };

#ifdef _WIN32
        static void CALLBACK midiInCallback(HMIDIIN,
                                            UINT wMsg,
                                            DWORD_PTR dwInstance,
                                            DWORD_PTR dwParam1,
                                            DWORD_PTR)
        {
            if (wMsg != MIM_DATA)
            {
                return;
            }
            auto *port = reinterpret_cast<MonitoredPort *>(dwInstance);
            if (port == nullptr || port->owner == nullptr)
            {
                return;
            }
            const uint8_t status = static_cast<uint8_t>(dwParam1 & 0xFFu);
            const int msgSize = shortMidiMessageSize(status);
            if (msgSize <= 0)
            {
                return;
            }

            RawMidiPacket pkt;
            pkt.deviceName = port->name;
            pkt.size = msgSize;
            pkt.data[0] = status;
            pkt.data[1] = static_cast<uint8_t>((dwParam1 >> 8) & 0xFFu);
            pkt.data[2] = static_cast<uint8_t>((dwParam1 >> 16) & 0xFFu);

            {
                std::lock_guard<std::mutex> lock(port->owner->queueMutex);
                if (port->owner->stopped)
                {
                    return;
                }
                if (port->owner->queue.size() >= kMaxQueuedPackets)
                {
                    port->owner->queue.pop_front();
                }
                port->owner->queue.push_back(std::move(pkt));
            }
            port->owner->queueCv.notify_one();
        }
#endif

        mutable std::mutex portsMutex;
        std::vector<std::unique_ptr<MonitoredPort>> ports;
        std::vector<MidiPortStatus> lastStatuses;

        std::mutex queueMutex;
        std::condition_variable queueCv;
        std::deque<RawMidiPacket> queue;
        bool stopped = false;

        bool refreshPorts()
        {
            std::vector<std::unique_ptr<MonitoredPort>> retired;
            std::vector<MidiPortStatus> nextStatuses;
            bool changed = false;

            {
                std::lock_guard<std::mutex> lock(portsMutex);
#ifdef _WIN32
                const UINT count = midiInGetNumDevs();
                struct Discovered
                {
                    UINT index;
                    std::string id;
                    std::string name;
                };
                std::vector<Discovered> discovered;
                discovered.reserve(count);
                for (UINT i = 0; i < count; ++i)
                {
                    MIDIINCAPSW caps{};
                    if (midiInGetDevCapsW(i, &caps, sizeof(caps)) == MMSYSERR_NOERROR)
                    {
                        std::string name = wideToUtf8(caps.szPname);
                        if (name.empty())
                        {
                            name = "MIDI Input " + std::to_string(i);
                        }
                        std::string id = std::to_string(i) + ":" + name;
                        discovered.push_back(Discovered{i, std::move(id), std::move(name)});
                    }
                }

                // Close ports that disappeared or failed previously so we can cleanly re-probe them.
                std::vector<std::unique_ptr<MonitoredPort>> kept;
                for (auto &existing : ports)
                {
                    bool stillPresent = false;
                    for (const auto &d : discovered)
                    {
                        if (existing != nullptr && existing->id == d.id && existing->opened)
                        {
                            stillPresent = true;
                            break;
                        }
                    }
                    if (stillPresent)
                    {
                        kept.push_back(std::move(existing));
                    }
                    else if (existing != nullptr)
                    {
                        retired.push_back(std::move(existing));
                    }
                }
                ports = std::move(kept);

                // Open any newly discovered or previously unopened ports.
                for (const auto &d : discovered)
                {
                    bool alreadyOpen = false;
                    for (const auto &p : ports)
                    {
                        if (p != nullptr && p->id == d.id && p->opened)
                        {
                            alreadyOpen = true;
                            break;
                        }
                    }
                    if (alreadyOpen)
                    {
                        continue;
                    }

                    auto port = std::make_unique<MonitoredPort>();
                    port->id = d.id;
                    port->name = d.name;
                    port->owner = this;

                    const MMRESULT openRes = midiInOpen(&port->handle,
                                                        d.index,
                                                        reinterpret_cast<DWORD_PTR>(&Impl::midiInCallback),
                                                        reinterpret_cast<DWORD_PTR>(port.get()),
                                                        CALLBACK_FUNCTION);
                    if (openRes != MMSYSERR_NOERROR || port->handle == nullptr)
                    {
                        port->opened = false;
                        port->error = formatWinMmMidiError(openRes);
                        spdlog::warn("MidiMonitorSession: midiInOpen failed for '{}': {}",
                                     port->name,
                                     port->error);
                    }
                    else
                    {
                        const MMRESULT startRes = midiInStart(port->handle);
                        if (startRes != MMSYSERR_NOERROR)
                        {
                            port->opened = false;
                            port->error = formatWinMmMidiError(startRes);
                            spdlog::warn("MidiMonitorSession: midiInStart failed for '{}': {}",
                                         port->name,
                                         port->error);
                            midiInReset(port->handle);
                            midiInClose(port->handle);
                            port->handle = nullptr;
                        }
                        else
                        {
                            port->opened = true;
                            spdlog::info("MidiMonitorSession: monitoring WinMM MIDI input '{}'",
                                         port->name);
                        }
                    }
                    ports.push_back(std::move(port));
                }

                nextStatuses.reserve(ports.size());
                for (const auto &p : ports)
                {
                    if (p != nullptr)
                    {
                        nextStatuses.push_back(MidiPortStatus{p->id, p->name, p->opened, p->error});
                    }
                }
#endif
                if (nextStatuses.size() != lastStatuses.size())
                {
                    changed = true;
                }
                else
                {
                    for (std::size_t i = 0; i < nextStatuses.size(); ++i)
                    {
                        if (nextStatuses[i].id != lastStatuses[i].id ||
                            nextStatuses[i].name != lastStatuses[i].name ||
                            nextStatuses[i].opened != lastStatuses[i].opened ||
                            nextStatuses[i].error != lastStatuses[i].error)
                        {
                            changed = true;
                            break;
                        }
                    }
                }
                lastStatuses = std::move(nextStatuses);
            }

            // Destroy retired ports outside portsMutex.
            retired.clear();
            return changed;
        }
    };

    MidiMonitorSession::MidiMonitorSession()
        : impl_(std::make_unique<Impl>())
    {
        impl_->refreshPorts();
    }

    MidiMonitorSession::~MidiMonitorSession()
    {
        stop();
    }

    bool MidiMonitorSession::refreshPorts()
    {
        return impl_ != nullptr ? impl_->refreshPorts() : false;
    }

    std::vector<MidiPortStatus> MidiMonitorSession::portStatuses() const
    {
        if (impl_ == nullptr)
        {
            return {};
        }
        std::lock_guard<std::mutex> lock(impl_->portsMutex);
        return impl_->lastStatuses;
    }

    bool MidiMonitorSession::waitAndDrain(std::vector<RawMidiPacket> &out,
                                          std::chrono::milliseconds timeout)
    {
        out.clear();
        if (impl_ == nullptr)
        {
            return false;
        }
        std::unique_lock<std::mutex> lock(impl_->queueMutex);
        impl_->queueCv.wait_for(lock, timeout, [&]() {
            return impl_->stopped || !impl_->queue.empty();
        });
        while (!impl_->queue.empty())
        {
            out.push_back(std::move(impl_->queue.front()));
            impl_->queue.pop_front();
        }
        return !out.empty();
    }

    void MidiMonitorSession::stop()
    {
        if (impl_ == nullptr)
        {
            return;
        }
        {
            std::lock_guard<std::mutex> lock(impl_->queueMutex);
            impl_->stopped = true;
        }
        impl_->queueCv.notify_all();

        std::vector<std::unique_ptr<Impl::MonitoredPort>> toClose;
        {
            std::lock_guard<std::mutex> lock(impl_->portsMutex);
            toClose = std::move(impl_->ports);
            impl_->lastStatuses.clear();
        }
        toClose.clear();
    }
} // namespace ducks::native
