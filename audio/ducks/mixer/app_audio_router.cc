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
            "Per-app output routing requires Windows Sound Settings (App volume and device preferences) or the Ducks Virtual Audio Driver.";

        // PKEY_Device_FriendlyName: {a45c254e-df1c-4efd-8020-67d146a850e0}, 14
        constexpr PROPERTYKEY kDeviceFriendlyNameKey = {
            {0xa45c254e, 0xdf1c, 0x4efd, {0x80, 0x20, 0x67, 0xd1, 0x46, 0xa8, 0x50, 0xe0}},
            14};

        template <typename T>
        class ComPtr final
        {
        public:
            ComPtr() = default;
            ~ComPtr() { reset(); }

            ComPtr(const ComPtr &) = delete;
            ComPtr &operator=(const ComPtr &) = delete;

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

        bool findRenderEndpointId(std::string_view deviceName, std::wstring *outEndpointId)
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
            hr = enumerator->EnumAudioEndpoints(eRender, DEVICE_STATE_ACTIVE, collection.put());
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

                ComPtr<IPropertyStore> props;
                if (FAILED(device->OpenPropertyStore(STGM_READ, props.put())) || !props)
                {
                    continue;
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

        // Safely probes for Windows.Media.Internal.AudioPolicyConfig without
        // calling undocumented vtable slots that vary across Windows 10/11 builds.
        bool probeAudioPolicyConfigFactory()
        {
            using PfnRoGetActivationFactory = HRESULT(WINAPI *)(HSTRING, REFIID, void **);
            using PfnWindowsCreateString = HRESULT(WINAPI *)(PCNZWCH, UINT32, HSTRING *);
            using PfnWindowsDeleteString = HRESULT(WINAPI *)(HSTRING);

            HMODULE combase = GetModuleHandleW(L"combase.dll");
            if (combase == nullptr)
            {
                return false;
            }

            auto roGetFactory = reinterpret_cast<PfnRoGetActivationFactory>(
                GetProcAddress(combase, "RoGetActivationFactory"));
            auto winCreateString = reinterpret_cast<PfnWindowsCreateString>(
                GetProcAddress(combase, "WindowsCreateString"));
            auto winDeleteString = reinterpret_cast<PfnWindowsDeleteString>(
                GetProcAddress(combase, "WindowsDeleteString"));
            if (roGetFactory == nullptr || winCreateString == nullptr || winDeleteString == nullptr)
            {
                return false;
            }

            constexpr wchar_t kClassName[] = L"Windows.Media.Internal.AudioPolicyConfig";
            HSTRING hClassName = nullptr;
            if (FAILED(winCreateString(kClassName, static_cast<UINT32>(std::size(kClassName) - 1), &hClassName)))
            {
                return false;
            }

            IUnknown *factory = nullptr;
            const HRESULT hr = roGetFactory(hClassName, __uuidof(IUnknown), reinterpret_cast<void **>(&factory));
            winDeleteString(hClassName);

            if (SUCCEEDED(hr) && factory != nullptr)
            {
                factory->Release();
                return true;
            }
            return false;
        }
    } // namespace

    AppRouteResult routeAppToDevice(uint32_t pid, std::string_view deviceName)
    {
        if (pid == 0 || deviceName.empty())
        {
            return {false, "Valid process ID and output device name are required."};
        }

        ScopedComInit com(COINIT_MULTITHREADED);
        if (!com.usable())
        {
            return {false, kFallbackMessage};
        }

        std::wstring endpointId;
        if (!findRenderEndpointId(deviceName, &endpointId))
        {
            return {false, "Output device not found: " + std::string(deviceName)};
        }

        const bool factoryAvailable = probeAudioPolicyConfigFactory();
        spdlog::debug("AppAudioRouter: matched endpoint for '{}' (pid={}, policyFactory={})",
                      deviceName, pid, factoryAvailable);
        return {false, kFallbackMessage};
    }
} // namespace ducks

#else

namespace ducks
{
    AppRouteResult routeAppToDevice(uint32_t, std::string_view)
    {
        return {false, "Per-app audio routing is only supported on Windows."};
    }
} // namespace ducks

#endif
