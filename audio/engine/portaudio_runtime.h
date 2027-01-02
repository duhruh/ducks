#pragma once

#include <algorithm>
#include <cctype>
#include <cstring>
#include <mutex>
#include <optional>
#include <string>
#include <string_view>

#include <portaudio.h>
#ifdef _WIN32
#include <pa_win_wasapi.h>
#endif
#if defined(DUCKS_PORTAUDIO_HAS_ASIO) && DUCKS_PORTAUDIO_HAS_ASIO
#include <pa_asio.h>
#endif

namespace ducks::native
{
    inline constexpr std::string_view kDeviceTypeWasapiShared = "Windows Audio";
    inline constexpr std::string_view kDeviceTypeWasapiExclusive = "Windows Audio (Exclusive Mode)";
    inline constexpr std::string_view kDeviceTypeDirectSound = "DirectSound";
    inline constexpr std::string_view kDeviceTypeAsio = "ASIO";
    inline constexpr std::string_view kDeviceTypeMme = "Windows MME";

    namespace detail
    {
        struct PortAudioRuntimeState
        {
            std::mutex mutex;
            int refCount = 0;
        };

        inline PortAudioRuntimeState &portAudioState()
        {
            static PortAudioRuntimeState state;
            return state;
        }

        inline bool equalsIgnoreCaseAscii(std::string_view a, std::string_view b) noexcept
        {
            if (a.size() != b.size())
            {
                return false;
            }
            for (std::size_t i = 0; i < a.size(); ++i)
            {
                const auto ca = static_cast<unsigned char>(a[i]);
                const auto cb = static_cast<unsigned char>(b[i]);
                if (std::tolower(ca) != std::tolower(cb))
                {
                    return false;
                }
            }
            return true;
        }
    } // namespace detail

    // Thread-safe ref-counted RAII guard around Pa_Initialize() / Pa_Terminate().
    // Allows AudioDeviceController, DeviceInputEndpoint, and DeviceOutputEndpoint
    // to safely coexist without double-initializing or prematurely terminating PortAudio.
    class PortAudioLease final
    {
    public:
        PortAudioLease()
        {
            acquire();
        }

        ~PortAudioLease()
        {
            release();
        }

        PortAudioLease(const PortAudioLease &) = delete;
        PortAudioLease &operator=(const PortAudioLease &) = delete;

        PortAudioLease(PortAudioLease &&other) noexcept
            : acquired_(other.acquired_),
              lastError_(other.lastError_)
        {
            other.acquired_ = false;
            other.lastError_ = paNoError;
        }

        PortAudioLease &operator=(PortAudioLease &&other) noexcept
        {
            if (this != &other)
            {
                release();
                acquired_ = other.acquired_;
                lastError_ = other.lastError_;
                other.acquired_ = false;
                other.lastError_ = paNoError;
            }
            return *this;
        }

        bool acquire()
        {
            if (acquired_)
            {
                return true;
            }
            auto &st = detail::portAudioState();
            std::lock_guard<std::mutex> lock(st.mutex);
            if (st.refCount == 0)
            {
                const PaError err = Pa_Initialize();
                lastError_ = err;
                if (err != paNoError)
                {
                    acquired_ = false;
                    return false;
                }
            }
            ++st.refCount;
            acquired_ = true;
            lastError_ = paNoError;
            return true;
        }

        void release()
        {
            if (!acquired_)
            {
                return;
            }
            auto &st = detail::portAudioState();
            std::lock_guard<std::mutex> lock(st.mutex);
            acquired_ = false;
            if (st.refCount > 0)
            {
                --st.refCount;
                if (st.refCount == 0)
                {
                    Pa_Terminate();
                }
            }
        }

        // Cycles Pa_Terminate() + Pa_Initialize() when this lease is the sole active
        // holder so PortAudio re-probes newly available WASAPI / ASIO drivers (e.g.
        // after another app releases an exclusive ASIO lock). Returns false if other
        // leases exist or re-initialization fails.
        bool reinitializeIfSoleHolder()
        {
            if (!acquired_)
            {
                return acquire();
            }
            auto &st = detail::portAudioState();
            std::lock_guard<std::mutex> lock(st.mutex);
            if (st.refCount != 1)
            {
                return false;
            }
            Pa_Terminate();
            const PaError err = Pa_Initialize();
            lastError_ = err;
            if (err != paNoError)
            {
                st.refCount = 0;
                acquired_ = false;
                return false;
            }
            return true;
        }

        [[nodiscard]] bool isInitialized() const noexcept { return acquired_; }
        [[nodiscard]] explicit operator bool() const noexcept { return acquired_; }
        [[nodiscard]] PaError lastError() const noexcept { return lastError_; }

        [[nodiscard]] std::string errorMessage() const
        {
            if (lastError_ == paNoError)
            {
                return {};
            }
            const char *msg = Pa_GetErrorText(lastError_);
            return msg != nullptr ? std::string(msg) : "Unknown PortAudio error";
        }

        [[nodiscard]] static int activeLeaseCount()
        {
            auto &st = detail::portAudioState();
            std::lock_guard<std::mutex> lock(st.mutex);
            return st.refCount;
        }

    private:
        bool acquired_ = false;
        PaError lastError_ = paNoError;
    };

    struct ResolvedDeviceType
    {
        PaHostApiTypeId hostApiType = paWASAPI;
        bool wasapiExclusive = false;
        bool hasSeparateInputsAndOutputs = true;
        std::string canonicalName;
    };

    [[nodiscard]] inline std::optional<ResolvedDeviceType> resolveDeviceType(std::string_view typeName)
    {
        if (typeName.empty() ||
            typeName == kDeviceTypeWasapiShared ||
            typeName == "Windows Audio (Low Latency Mode)" ||
            detail::equalsIgnoreCaseAscii(typeName, "wasapi"))
        {
            return ResolvedDeviceType{
                paWASAPI,
                false,
                true,
                std::string(kDeviceTypeWasapiShared),
            };
        }
        if (typeName == kDeviceTypeWasapiExclusive ||
            detail::equalsIgnoreCaseAscii(typeName, "wasapi exclusive"))
        {
            return ResolvedDeviceType{
                paWASAPI,
                true,
                true,
                std::string(kDeviceTypeWasapiExclusive),
            };
        }
        if (typeName == kDeviceTypeDirectSound ||
            detail::equalsIgnoreCaseAscii(typeName, "directsound"))
        {
            return ResolvedDeviceType{
                paDirectSound,
                false,
                true,
                std::string(kDeviceTypeDirectSound),
            };
        }
#if defined(DUCKS_PORTAUDIO_HAS_ASIO) && DUCKS_PORTAUDIO_HAS_ASIO
        if (typeName == kDeviceTypeAsio ||
            detail::equalsIgnoreCaseAscii(typeName, "asio"))
        {
            return ResolvedDeviceType{
                paASIO,
                false,
                false,
                std::string(kDeviceTypeAsio),
            };
        }
#endif
        if (typeName == kDeviceTypeMme ||
            detail::equalsIgnoreCaseAscii(typeName, "mme") ||
            detail::equalsIgnoreCaseAscii(typeName, "windows mme"))
        {
            return ResolvedDeviceType{
                paMME,
                false,
                true,
                std::string(kDeviceTypeMme),
            };
        }
        return std::nullopt;
    }

    [[nodiscard]] inline bool isAsioDeviceType(std::string_view typeName)
    {
        const auto resolved = resolveDeviceType(typeName);
        return resolved.has_value() && resolved->hostApiType == paASIO;
    }

    [[nodiscard]] inline PaHostApiIndex findHostApiIndex(PaHostApiTypeId typeId)
    {
        const PaHostApiIndex idx = Pa_HostApiTypeIdToHostApiIndex(typeId);
        return idx >= 0 ? idx : static_cast<PaHostApiIndex>(paHostApiNotFound);
    }

    [[nodiscard]] inline PaDeviceIndex findDeviceByName(PaHostApiIndex hostApiIdx,
                                                        std::string_view name,
                                                        bool wantInput,
                                                        bool wantOutput)
    {
        if (hostApiIdx < 0 || name.empty())
        {
            return paNoDevice;
        }
        const PaDeviceIndex count = Pa_GetDeviceCount();
        if (count <= 0)
        {
            return paNoDevice;
        }

        PaDeviceIndex caseInsensitiveMatch = paNoDevice;
        for (PaDeviceIndex i = 0; i < count; ++i)
        {
            const PaDeviceInfo *info = Pa_GetDeviceInfo(i);
            if (info == nullptr || info->hostApi != hostApiIdx || info->name == nullptr)
            {
                continue;
            }
            if (wantInput && info->maxInputChannels <= 0)
            {
                continue;
            }
            if (wantOutput && info->maxOutputChannels <= 0)
            {
                continue;
            }
            const std::string_view devName(info->name);
            if (devName == name)
            {
                return i;
            }
            if (caseInsensitiveMatch == paNoDevice && detail::equalsIgnoreCaseAscii(devName, name))
            {
                caseInsensitiveMatch = i;
            }
        }
        return caseInsensitiveMatch;
    }

    [[nodiscard]] inline std::string formatPortAudioError(PaError err)
    {
        const char *text = Pa_GetErrorText(err);
        if (text == nullptr)
        {
            return "PortAudio error " + std::to_string(err);
        }
        if (err == paUnanticipatedHostError)
        {
            const PaHostErrorInfo *hostErr = Pa_GetLastHostErrorInfo();
            if (hostErr != nullptr && hostErr->errorText != nullptr && hostErr->errorText[0] != '\0')
            {
                return std::string(text) + " (" + hostErr->errorText + ")";
            }
        }
        return std::string(text);
    }

#ifdef _WIN32
    [[nodiscard]] inline PaWasapiStreamInfo makeWasapiStreamInfo(bool exclusive) noexcept
    {
        PaWasapiStreamInfo info{};
        info.size = sizeof(PaWasapiStreamInfo);
        info.hostApiType = paWASAPI;
        info.version = 1;
        info.flags = exclusive ? paWinWasapiExclusive : 0;
        return info;
    }
#endif
} // namespace ducks::native
