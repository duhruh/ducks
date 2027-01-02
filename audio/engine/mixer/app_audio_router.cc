#include "app_audio_router.h"

#ifdef _WIN32

#ifndef WIN32_LEAN_AND_MEAN
#define WIN32_LEAN_AND_MEAN
#endif
#ifndef NOMINMAX
#define NOMINMAX
#endif
#include <sdkddkver.h>
#if !defined(NTDDI_VERSION) || (NTDDI_VERSION < 0x0A00000A)
#undef NTDDI_VERSION
#define NTDDI_VERSION 0x0A00000A
#endif
#if !defined(_WIN32_WINNT) || (_WIN32_WINNT < 0x0A00)
#undef _WIN32_WINNT
#define _WIN32_WINNT 0x0A00
#endif

#include <windows.h>
#include <combaseapi.h>
#include <hstring.h>
#include <inspectable.h>
#include <mmdeviceapi.h>
#include <objbase.h>
#include <propsys.h>

#include <algorithm>
#include <cctype>
#include <string>

#include "spdlog/spdlog.h"

namespace ducks
{
    namespace
    {
        constexpr const char *kFallbackMessage =
            "Per-app output routing is not supported on this Windows build. Use Windows Settings -> System -> Sound -> Volume mixer.";

        constexpr wchar_t kMmdevapiPrefix[] = L"\\\\?\\SWD#MMDEVAPI#";
        constexpr wchar_t kDevInterfaceRenderSuffix[] = L"#{e6327cad-dcec-4949-ae8a-991e976a79d2}";
        constexpr wchar_t kDevInterfaceCaptureSuffix[] = L"#{2eef81be-33fa-4800-9670-1cd474972c3f}";
        constexpr wchar_t kAudioPolicyConfigClassName[] = L"Windows.Media.Internal.AudioPolicyConfig";

        // PKEY_Device_FriendlyName: {a45c254e-df1c-4efd-8020-67d146a850e0}, 14
        constexpr PROPERTYKEY kDeviceFriendlyNameKey = {
            {0xa45c254e, 0xdf1c, 0x4efd, {0x80, 0x20, 0x67, 0xd1, 0x46, 0xa8, 0x50, 0xe0}},
            14};

        // Undocumented Windows.Media.Internal.AudioPolicyConfig factory interfaces.
        // Vtable verified against EarTrumpet: after IInspectable (6 slots), there are
        // exactly 19 methods before SetPersistedDefaultAudioEndpoint (slot 25),
        // GetPersistedDefaultAudioEndpoint (slot 26), and
        // ClearAllPersistedApplicationDefaultEndpoints (slot 27).
        MIDL_INTERFACE("ab3d4648-e242-459f-b02f-541c70306324")
        IAudioPolicyConfigFactory21H2 : public IInspectable
        {
        public:
            virtual HRESULT STDMETHODCALLTYPE add_CtxVolumeChange() = 0;
            virtual HRESULT STDMETHODCALLTYPE remove_CtxVolumeChanged() = 0;
            virtual HRESULT STDMETHODCALLTYPE add_RingerVibrateStateChanged() = 0;
            virtual HRESULT STDMETHODCALLTYPE remove_RingerVibrateStateChange() = 0;
            virtual HRESULT STDMETHODCALLTYPE SetVolumeGroupGainForId() = 0;
            virtual HRESULT STDMETHODCALLTYPE GetVolumeGroupGainForId() = 0;
            virtual HRESULT STDMETHODCALLTYPE GetActiveVolumeGroupForEndpointId() = 0;
            virtual HRESULT STDMETHODCALLTYPE GetVolumeGroupsForEndpoint() = 0;
            virtual HRESULT STDMETHODCALLTYPE GetCurrentVolumeContext() = 0;
            virtual HRESULT STDMETHODCALLTYPE SetVolumeGroupMuteForId() = 0;
            virtual HRESULT STDMETHODCALLTYPE GetVolumeGroupMuteForId() = 0;
            virtual HRESULT STDMETHODCALLTYPE SetRingerVibrateState() = 0;
            virtual HRESULT STDMETHODCALLTYPE GetRingerVibrateState() = 0;
            virtual HRESULT STDMETHODCALLTYPE SetPreferredChatApplication() = 0;
            virtual HRESULT STDMETHODCALLTYPE ResetPreferredChatApplication() = 0;
            virtual HRESULT STDMETHODCALLTYPE GetPreferredChatApplication() = 0;
            virtual HRESULT STDMETHODCALLTYPE GetCurrentChatApplications() = 0;
            virtual HRESULT STDMETHODCALLTYPE add_ChatContextChanged() = 0;
            virtual HRESULT STDMETHODCALLTYPE remove_ChatContextChanged() = 0;
            virtual HRESULT STDMETHODCALLTYPE SetPersistedDefaultAudioEndpoint(
                DWORD processId, EDataFlow flow, ERole role, HSTRING deviceId) = 0;
            virtual HRESULT STDMETHODCALLTYPE GetPersistedDefaultAudioEndpoint(
                DWORD processId, EDataFlow flow, ERole role, HSTRING *deviceId) = 0;
            virtual HRESULT STDMETHODCALLTYPE ClearAllPersistedApplicationDefaultEndpoints() = 0;
        };

        MIDL_INTERFACE("2a59116d-6c4f-45e0-a74f-707e3fef9258")
        IAudioPolicyConfigFactoryDownlevel : public IInspectable
        {
        public:
            virtual HRESULT STDMETHODCALLTYPE add_CtxVolumeChange() = 0;
            virtual HRESULT STDMETHODCALLTYPE remove_CtxVolumeChanged() = 0;
            virtual HRESULT STDMETHODCALLTYPE add_RingerVibrateStateChanged() = 0;
            virtual HRESULT STDMETHODCALLTYPE remove_RingerVibrateStateChange() = 0;
            virtual HRESULT STDMETHODCALLTYPE SetVolumeGroupGainForId() = 0;
            virtual HRESULT STDMETHODCALLTYPE GetVolumeGroupGainForId() = 0;
            virtual HRESULT STDMETHODCALLTYPE GetActiveVolumeGroupForEndpointId() = 0;
            virtual HRESULT STDMETHODCALLTYPE GetVolumeGroupsForEndpoint() = 0;
            virtual HRESULT STDMETHODCALLTYPE GetCurrentVolumeContext() = 0;
            virtual HRESULT STDMETHODCALLTYPE SetVolumeGroupMuteForId() = 0;
            virtual HRESULT STDMETHODCALLTYPE GetVolumeGroupMuteForId() = 0;
            virtual HRESULT STDMETHODCALLTYPE SetRingerVibrateState() = 0;
            virtual HRESULT STDMETHODCALLTYPE GetRingerVibrateState() = 0;
            virtual HRESULT STDMETHODCALLTYPE SetPreferredChatApplication() = 0;
            virtual HRESULT STDMETHODCALLTYPE ResetPreferredChatApplication() = 0;
            virtual HRESULT STDMETHODCALLTYPE GetPreferredChatApplication() = 0;
            virtual HRESULT STDMETHODCALLTYPE GetCurrentChatApplications() = 0;
            virtual HRESULT STDMETHODCALLTYPE add_ChatContextChanged() = 0;
            virtual HRESULT STDMETHODCALLTYPE remove_ChatContextChanged() = 0;
            virtual HRESULT STDMETHODCALLTYPE SetPersistedDefaultAudioEndpoint(
                DWORD processId, EDataFlow flow, ERole role, HSTRING deviceId) = 0;
            virtual HRESULT STDMETHODCALLTYPE GetPersistedDefaultAudioEndpoint(
                DWORD processId, EDataFlow flow, ERole role, HSTRING *deviceId) = 0;
            virtual HRESULT STDMETHODCALLTYPE ClearAllPersistedApplicationDefaultEndpoints() = 0;
        };

        // Undocumented IPolicyConfig for setting system default playback/recording/comms endpoints.
        class __declspec(uuid("870af99c-171d-4f9e-af0d-e63df40c2bc9")) CPolicyConfigClient;

        MIDL_INTERFACE("f8679f50-850a-41cf-9c72-430f290290c8")
        IPolicyConfig : public IUnknown
        {
        public:
            virtual HRESULT STDMETHODCALLTYPE GetMixFormat(PCWSTR, void **) = 0;
            virtual HRESULT STDMETHODCALLTYPE GetDeviceFormat(PCWSTR, INT, void **) = 0;
            virtual HRESULT STDMETHODCALLTYPE ResetDeviceFormat(PCWSTR) = 0;
            virtual HRESULT STDMETHODCALLTYPE SetDeviceFormat(PCWSTR, void *, void *) = 0;
            virtual HRESULT STDMETHODCALLTYPE GetProcessingPeriod(PCWSTR, INT, PINT64, PINT64) = 0;
            virtual HRESULT STDMETHODCALLTYPE SetProcessingPeriod(PCWSTR, PINT64) = 0;
            virtual HRESULT STDMETHODCALLTYPE GetShareMode(PCWSTR, void *) = 0;
            virtual HRESULT STDMETHODCALLTYPE SetShareMode(PCWSTR, void *) = 0;
            virtual HRESULT STDMETHODCALLTYPE GetPropertyValue(PCWSTR, const PROPERTYKEY &, PROPVARIANT *) = 0;
            virtual HRESULT STDMETHODCALLTYPE SetPropertyValue(PCWSTR, const PROPERTYKEY &, PROPVARIANT *) = 0;
            virtual HRESULT STDMETHODCALLTYPE SetDefaultEndpoint(PCWSTR wszDeviceId, ERole eRole) = 0;
            virtual HRESULT STDMETHODCALLTYPE SetEndpointVisibility(PCWSTR, INT) = 0;
        };

        template <typename T>
        class ComPtr final
        {
        public:
            ComPtr() = default;
            ~ComPtr() { reset(); }

            ComPtr(const ComPtr &) = delete;
            ComPtr &operator=(const ComPtr &) = delete;
            ComPtr(ComPtr &&other) noexcept : ptr_(other.ptr_) { other.ptr_ = nullptr; }
            ComPtr &operator=(ComPtr &&other) noexcept
            {
                if (this != &other)
                {
                    reset();
                    ptr_ = other.ptr_;
                    other.ptr_ = nullptr;
                }
                return *this;
            }

            T *get() const noexcept { return ptr_; }
            T *operator->() const noexcept { return ptr_; }
            T **put() noexcept
            {
                reset();
                return &ptr_;
            }
            void **putVoid() noexcept
            {
                reset();
                return reinterpret_cast<void **>(&ptr_);
            }
            explicit operator bool() const noexcept { return ptr_ != nullptr; }

            void reset() noexcept
            {
                if (ptr_ != nullptr)
                {
                    ptr_->Release();
                    ptr_ = nullptr;
                }
            }

        private:
            T *ptr_ = nullptr;
        };

        struct ScopedComInit
        {
            HRESULT hr = E_FAIL;
            explicit ScopedComInit(DWORD coInit) : hr(CoInitializeEx(nullptr, coInit)) {}
            ~ScopedComInit()
            {
                if (SUCCEEDED(hr))
                {
                    CoUninitialize();
                }
            }
            bool usable() const noexcept { return SUCCEEDED(hr) || hr == RPC_E_CHANGED_MODE; }
        };

        struct CombaseApi
        {
            using PfnRoGetActivationFactory = HRESULT(WINAPI *)(HSTRING, REFIID, void **);
            using PfnWindowsCreateString = HRESULT(WINAPI *)(PCNZWCH, UINT32, HSTRING *);
            using PfnWindowsDeleteString = HRESULT(WINAPI *)(HSTRING);
            using PfnWindowsGetStringRawBuffer = PCWSTR(WINAPI *)(HSTRING, UINT32 *);

            PfnRoGetActivationFactory roGetActivationFactory = nullptr;
            PfnWindowsCreateString windowsCreateString = nullptr;
            PfnWindowsDeleteString windowsDeleteString = nullptr;
            PfnWindowsGetStringRawBuffer windowsGetStringRawBuffer = nullptr;

            static const CombaseApi &get()
            {
                static CombaseApi api = []() {
                    CombaseApi a;
                    HMODULE combase = GetModuleHandleW(L"combase.dll");
                    if (combase == nullptr)
                    {
                        combase = LoadLibraryW(L"combase.dll");
                    }
                    if (combase != nullptr)
                    {
                        a.roGetActivationFactory = reinterpret_cast<PfnRoGetActivationFactory>(
                            GetProcAddress(combase, "RoGetActivationFactory"));
                        a.windowsCreateString = reinterpret_cast<PfnWindowsCreateString>(
                            GetProcAddress(combase, "WindowsCreateString"));
                        a.windowsDeleteString = reinterpret_cast<PfnWindowsDeleteString>(
                            GetProcAddress(combase, "WindowsDeleteString"));
                        a.windowsGetStringRawBuffer = reinterpret_cast<PfnWindowsGetStringRawBuffer>(
                            GetProcAddress(combase, "WindowsGetStringRawBuffer"));
                    }
                    return a;
                }();
                return api;
            }

            bool ready() const noexcept
            {
                return roGetActivationFactory != nullptr &&
                       windowsCreateString != nullptr &&
                       windowsDeleteString != nullptr &&
                       windowsGetStringRawBuffer != nullptr;
            }
        };

        struct AudioPolicyHandle
        {
            ComPtr<IAudioPolicyConfigFactory21H2> v21H2;
            ComPtr<IAudioPolicyConfigFactoryDownlevel> downlevel;

            bool valid() const noexcept { return static_cast<bool>(v21H2) || static_cast<bool>(downlevel); }

            HRESULT setPersisted(DWORD pid, EDataFlow flow, ERole role, HSTRING deviceId) const
            {
                if (v21H2)
                {
                    return v21H2->SetPersistedDefaultAudioEndpoint(pid, flow, role, deviceId);
                }
                if (downlevel)
                {
                    return downlevel->SetPersistedDefaultAudioEndpoint(pid, flow, role, deviceId);
                }
                return E_NOINTERFACE;
            }

            HRESULT getPersisted(DWORD pid, EDataFlow flow, ERole role, HSTRING *deviceId) const
            {
                if (v21H2)
                {
                    return v21H2->GetPersistedDefaultAudioEndpoint(pid, flow, role, deviceId);
                }
                if (downlevel)
                {
                    return downlevel->GetPersistedDefaultAudioEndpoint(pid, flow, role, deviceId);
                }
                return E_NOINTERFACE;
            }
        };

        AudioPolicyHandle activateAudioPolicyConfig()
        {
            AudioPolicyHandle handle;
            const auto &api = CombaseApi::get();
            if (!api.ready())
            {
                return handle;
            }

            HSTRING hClassName = nullptr;
            if (FAILED(api.windowsCreateString(
                    kAudioPolicyConfigClassName,
                    static_cast<UINT32>(std::size(kAudioPolicyConfigClassName) - 1),
                    &hClassName)))
            {
                return handle;
            }

            HRESULT hr = api.roGetActivationFactory(
                hClassName,
                __uuidof(IAudioPolicyConfigFactory21H2),
                handle.v21H2.putVoid());
            if (FAILED(hr) || !handle.v21H2)
            {
                handle.v21H2.reset();
                hr = api.roGetActivationFactory(
                    hClassName,
                    __uuidof(IAudioPolicyConfigFactoryDownlevel),
                    handle.downlevel.putVoid());
                if (FAILED(hr) || !handle.downlevel)
                {
                    handle.downlevel.reset();
                }
            }

            api.windowsDeleteString(hClassName);
            return handle;
        }

        std::string wideToUtf8(const wchar_t *ws)
        {
            if (ws == nullptr || ws[0] == L'\0')
            {
                return {};
            }
            const int len = WideCharToMultiByte(CP_UTF8, 0, ws, -1, nullptr, 0, nullptr, nullptr);
            if (len <= 1)
            {
                return {};
            }
            std::string out(static_cast<std::size_t>(len - 1), '\0');
            WideCharToMultiByte(CP_UTF8, 0, ws, -1, out.data(), len, nullptr, nullptr);
            return out;
        }

        std::string toLowerAscii(std::string_view s)
        {
            std::string out(s);
            std::transform(out.begin(), out.end(), out.begin(), [](unsigned char c) {
                return static_cast<char>(std::tolower(c));
            });
            return out;
        }

        std::string readDeviceFriendlyName(IMMDevice *device)
        {
            if (device == nullptr)
            {
                return {};
            }
            ComPtr<IPropertyStore> props;
            if (FAILED(device->OpenPropertyStore(STGM_READ, props.put())) || !props)
            {
                return {};
            }
            PROPVARIANT varName;
            PropVariantInit(&varName);
            std::string friendlyName;
            if (SUCCEEDED(props->GetValue(kDeviceFriendlyNameKey, &varName)) &&
                varName.vt == VT_LPWSTR && varName.pwszVal != nullptr)
            {
                friendlyName = wideToUtf8(varName.pwszVal);
            }
            PropVariantClear(&varName);
            return friendlyName;
        }

        std::wstring packSwdDeviceId(const std::wstring &endpointId, EDataFlow flow)
        {
            return std::wstring(kMmdevapiPrefix) +
                   endpointId +
                   (flow == eRender ? kDevInterfaceRenderSuffix : kDevInterfaceCaptureSuffix);
        }

        std::wstring unpackSwdDeviceId(std::wstring raw)
        {
            const std::wstring prefix(kMmdevapiPrefix);
            if (raw.rfind(prefix, 0) == 0)
            {
                raw.erase(0, prefix.size());
            }
            const std::wstring renderSuffix(kDevInterfaceRenderSuffix);
            if (raw.size() >= renderSuffix.size() &&
                raw.compare(raw.size() - renderSuffix.size(), renderSuffix.size(), renderSuffix) == 0)
            {
                raw.erase(raw.size() - renderSuffix.size());
            }
            const std::wstring captureSuffix(kDevInterfaceCaptureSuffix);
            if (raw.size() >= captureSuffix.size() &&
                raw.compare(raw.size() - captureSuffix.size(), captureSuffix.size(), captureSuffix) == 0)
            {
                raw.erase(raw.size() - captureSuffix.size());
            }
            return raw;
        }

        bool findEndpointId(EDataFlow flow, std::string_view deviceName, std::wstring *outEndpointId)
        {
            ComPtr<IMMDeviceEnumerator> enumerator;
            HRESULT hr = CoCreateInstance(
                __uuidof(MMDeviceEnumerator),
                nullptr,
                CLSCTX_ALL,
                __uuidof(IMMDeviceEnumerator),
                enumerator.putVoid());
            if (FAILED(hr) || !enumerator)
            {
                return false;
            }

            ComPtr<IMMDeviceCollection> collection;
            hr = enumerator->EnumAudioEndpoints(flow, DEVICE_STATE_ACTIVE, collection.put());
            if (FAILED(hr) || !collection)
            {
                return false;
            }

            UINT count = 0;
            if (FAILED(collection->GetCount(&count)))
            {
                return false;
            }

            const std::string targetLower = toLowerAscii(deviceName);
            std::wstring substringMatchId;

            for (UINT i = 0; i < count; ++i)
            {
                ComPtr<IMMDevice> device;
                if (FAILED(collection->Item(i, device.put())) || !device)
                {
                    continue;
                }

                const std::string friendlyName = readDeviceFriendlyName(device.get());
                if (friendlyName.empty())
                {
                    continue;
                }

                const std::string friendlyLower = toLowerAscii(friendlyName);
                const bool exactMatch = (friendlyLower == targetLower);
                const bool subMatch = !exactMatch && (friendlyLower.find(targetLower) != std::string::npos);
                if (!exactMatch && !subMatch)
                {
                    continue;
                }

                LPWSTR idStr = nullptr;
                if (SUCCEEDED(device->GetId(&idStr)) && idStr != nullptr)
                {
                    std::wstring id(idStr);
                    CoTaskMemFree(idStr);
                    if (exactMatch)
                    {
                        *outEndpointId = std::move(id);
                        return true;
                    }
                    if (substringMatchId.empty())
                    {
                        substringMatchId = std::move(id);
                    }
                }
            }

            if (!substringMatchId.empty())
            {
                *outEndpointId = std::move(substringMatchId);
                return true;
            }
            return false;
        }

        std::string resolveEndpointFriendlyNameById(const std::wstring &endpointId)
        {
            if (endpointId.empty())
            {
                return {};
            }
            ComPtr<IMMDeviceEnumerator> enumerator;
            if (FAILED(CoCreateInstance(
                    __uuidof(MMDeviceEnumerator),
                    nullptr,
                    CLSCTX_ALL,
                    __uuidof(IMMDeviceEnumerator),
                    enumerator.putVoid())) ||
                !enumerator)
            {
                return {};
            }
            ComPtr<IMMDevice> device;
            if (FAILED(enumerator->GetDevice(endpointId.c_str(), device.put())) || !device)
            {
                return {};
            }
            return readDeviceFriendlyName(device.get());
        }

        std::string readDefaultEndpointName(IMMDeviceEnumerator *enumerator, EDataFlow flow, ERole role)
        {
            if (enumerator == nullptr)
            {
                return {};
            }
            ComPtr<IMMDevice> device;
            if (FAILED(enumerator->GetDefaultAudioEndpoint(flow, role, device.put())) || !device)
            {
                return {};
            }
            return readDeviceFriendlyName(device.get());
        }
    } // namespace

    AppRouteResult routeAppToDevice(uint32_t pid, std::string_view deviceName)
    {
        if (pid == 0)
        {
            return {false, "Valid process ID is required."};
        }

        ScopedComInit com(COINIT_MULTITHREADED);
        if (!com.usable())
        {
            return {false, kFallbackMessage};
        }

        const auto &api = CombaseApi::get();
        if (!api.ready())
        {
            return {false, kFallbackMessage};
        }

        const auto policy = activateAudioPolicyConfig();
        if (!policy.valid())
        {
            spdlog::warn("AppAudioRouter: AudioPolicyConfig IID not available on this Windows build");
            return {false, kFallbackMessage};
        }

        HSTRING hDeviceId = nullptr;
        std::wstring packed;
        if (!deviceName.empty())
        {
            std::wstring endpointId;
            if (!findEndpointId(eRender, deviceName, &endpointId))
            {
                return {false, "Output device not found: " + std::string(deviceName)};
            }
            packed = packSwdDeviceId(endpointId, eRender);
            if (FAILED(api.windowsCreateString(
                    packed.c_str(),
                    static_cast<UINT32>(packed.size()),
                    &hDeviceId)))
            {
                return {false, "Failed to allocate Windows device identifier string."};
            }
        }

        const HRESULT hrMulti = policy.setPersisted(pid, eRender, eMultimedia, hDeviceId);
        const HRESULT hrConsole = policy.setPersisted(pid, eRender, eConsole, hDeviceId);

        if (hDeviceId != nullptr)
        {
            api.windowsDeleteString(hDeviceId);
        }

        if (FAILED(hrMulti) && FAILED(hrConsole))
        {
            spdlog::warn("AppAudioRouter: SetPersistedDefaultAudioEndpoint failed for pid={} (hrMulti=0x{:x}, hrConsole=0x{:x})",
                         pid,
                         static_cast<unsigned>(hrMulti),
                         static_cast<unsigned>(hrConsole));
            return {false, kFallbackMessage};
        }

        if (deviceName.empty())
        {
            return {true, "Reset app output to Windows System Default."};
        }
        return {true, "Routed app output to " + std::string(deviceName) + "."};
    }

    std::string getAppPersistedOutputDevice(uint32_t pid)
    {
        if (pid == 0)
        {
            return {};
        }

        ScopedComInit com(COINIT_MULTITHREADED);
        if (!com.usable())
        {
            return {};
        }

        const auto &api = CombaseApi::get();
        if (!api.ready())
        {
            return {};
        }

        const auto policy = activateAudioPolicyConfig();
        if (!policy.valid())
        {
            return {};
        }

        HSTRING hDeviceId = nullptr;
        const HRESULT hr = policy.getPersisted(pid, eRender, eMultimedia, &hDeviceId);
        if (FAILED(hr) || hDeviceId == nullptr)
        {
            return {};
        }

        UINT32 length = 0;
        const PCWSTR rawPtr = api.windowsGetStringRawBuffer(hDeviceId, &length);
        std::wstring raw = (rawPtr != nullptr && length > 0) ? std::wstring(rawPtr, length) : std::wstring();
        api.windowsDeleteString(hDeviceId);

        if (raw.empty())
        {
            return {};
        }
        const std::wstring unpacked = unpackSwdDeviceId(std::move(raw));
        return resolveEndpointFriendlyNameById(unpacked);
    }

    SystemDefaultAudioDevices getSystemDefaultAudioDevices()
    {
        SystemDefaultAudioDevices out;
        ScopedComInit com(COINIT_MULTITHREADED);
        if (!com.usable())
        {
            return out;
        }

        ComPtr<IMMDeviceEnumerator> enumerator;
        if (FAILED(CoCreateInstance(
                __uuidof(MMDeviceEnumerator),
                nullptr,
                CLSCTX_ALL,
                __uuidof(IMMDeviceEnumerator),
                enumerator.putVoid())) ||
            !enumerator)
        {
            return out;
        }

        out.defaultPlayback = readDefaultEndpointName(enumerator.get(), eRender, eConsole);
        out.defaultCommsPlayback = readDefaultEndpointName(enumerator.get(), eRender, eCommunications);
        out.defaultRecording = readDefaultEndpointName(enumerator.get(), eCapture, eConsole);
        out.defaultCommsRecording = readDefaultEndpointName(enumerator.get(), eCapture, eCommunications);
        out.supported = true;
        return out;
    }

    AppRouteResult setSystemDefaultAudioDevice(SystemDefaultRole role, std::string_view deviceName)
    {
        if (deviceName.empty())
        {
            return {false, "Device name is required."};
        }

        ScopedComInit com(COINIT_MULTITHREADED);
        if (!com.usable())
        {
            return {false, "Failed to initialize Windows COM audio subsystem."};
        }

        const bool isCapture = (role == SystemDefaultRole::Recording || role == SystemDefaultRole::CommsRecording);
        const EDataFlow flow = isCapture ? eCapture : eRender;

        std::wstring endpointId;
        if (!findEndpointId(flow, deviceName, &endpointId))
        {
            return {false, "Audio device not found: " + std::string(deviceName)};
        }

        ComPtr<IPolicyConfig> policyConfig;
        const HRESULT hrCreate = CoCreateInstance(
            __uuidof(CPolicyConfigClient),
            nullptr,
            CLSCTX_INPROC_SERVER,
            __uuidof(IPolicyConfig),
            policyConfig.putVoid());
        if (FAILED(hrCreate) || !policyConfig)
        {
            spdlog::warn("AppAudioRouter: CoCreateInstance(CPolicyConfigClient) failed hr=0x{:x}",
                         static_cast<unsigned>(hrCreate));
            return {false, "Could not change Windows default device automatically. Use Windows Sound Settings."};
        }

        HRESULT hr = S_OK;
        if (role == SystemDefaultRole::Playback || role == SystemDefaultRole::Recording)
        {
            const HRESULT hrConsole = policyConfig->SetDefaultEndpoint(endpointId.c_str(), eConsole);
            const HRESULT hrMulti = policyConfig->SetDefaultEndpoint(endpointId.c_str(), eMultimedia);
            hr = FAILED(hrConsole) ? hrConsole : hrMulti;
        }
        else
        {
            hr = policyConfig->SetDefaultEndpoint(endpointId.c_str(), eCommunications);
        }

        if (FAILED(hr))
        {
            spdlog::warn("AppAudioRouter: IPolicyConfig::SetDefaultEndpoint failed hr=0x{:x}",
                         static_cast<unsigned>(hr));
            return {false, "Windows rejected the default audio device change."};
        }

        return {true, "Updated Windows default device to " + std::string(deviceName) + "."};
    }
} // namespace ducks

#else

namespace ducks
{
    AppRouteResult routeAppToDevice(uint32_t, std::string_view)
    {
        return {false, "Per-app audio routing is only supported on Windows."};
    }

    std::string getAppPersistedOutputDevice(uint32_t)
    {
        return {};
    }

    SystemDefaultAudioDevices getSystemDefaultAudioDevices()
    {
        return {};
    }

    AppRouteResult setSystemDefaultAudioDevice(SystemDefaultRole, std::string_view)
    {
        return {false, "Changing system default audio devices is only supported on Windows."};
    }
} // namespace ducks

#endif
