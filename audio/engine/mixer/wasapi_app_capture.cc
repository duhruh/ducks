#include "wasapi_app_capture.h"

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
#include <audioclient.h>
#include <audioclientactivationparams.h>
#include <audiopolicy.h>
#include <combaseapi.h>
#include <ksmedia.h>
#include <mmdeviceapi.h>
#include <objbase.h>
#include <propsys.h>

#include <algorithm>
#include <chrono>
#include <cstring>
#include <filesystem>
#include <map>
#include <set>
#include <utility>
#include <vector>

#include "app_audio_router.h"
#include "spdlog/spdlog.h"

namespace ducks
{
    namespace
    {
        template <typename T>
        class ComPtr final
        {
        public:
            ComPtr() = default;
            explicit ComPtr(T *ptr) : ptr_(ptr) {}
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

        struct ScopedHandle
        {
            HANDLE handle = nullptr;
            explicit ScopedHandle(HANDLE h = nullptr) : handle(h) {}
            ~ScopedHandle()
            {
                if (handle != nullptr && handle != INVALID_HANDLE_VALUE)
                {
                    CloseHandle(handle);
                }
            }
            ScopedHandle(const ScopedHandle &) = delete;
            ScopedHandle &operator=(const ScopedHandle &) = delete;
            explicit operator bool() const noexcept { return handle != nullptr && handle != INVALID_HANDLE_VALUE; }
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

        std::string resolveProcessImageName(DWORD pid)
        {
            ScopedHandle proc(OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, FALSE, pid));
            if (!proc)
            {
                return {};
            }
            wchar_t pathBuf[MAX_PATH * 2]{};
            DWORD size = static_cast<DWORD>(std::size(pathBuf));
            if (!QueryFullProcessImageNameW(proc.handle, 0, pathBuf, &size) || size == 0)
            {
                return {};
            }
            return std::filesystem::path(std::wstring(pathBuf, size)).filename().string();
        }

        std::string stripExeExtension(std::string name)
        {
            constexpr std::string_view kExt = ".exe";
            if (name.size() > kExt.size())
            {
                std::string tail = name.substr(name.size() - kExt.size());
                std::transform(tail.begin(), tail.end(), tail.begin(), [](unsigned char c) {
                    return static_cast<char>(std::tolower(c));
                });
                if (tail == kExt)
                {
                    name.resize(name.size() - kExt.size());
                }
            }
            return name;
        }

        class ActivationCompletionHandler final : public IActivateAudioInterfaceCompletionHandler,
                                                  public IAgileObject
        {
        public:
            explicit ActivationCompletionHandler(HANDLE doneEvent) : doneEvent_(doneEvent) {}

            HRESULT STDMETHODCALLTYPE QueryInterface(REFIID riid, void **ppvObject) override
            {
                if (ppvObject == nullptr)
                {
                    return E_POINTER;
                }
                if (riid == __uuidof(IUnknown) || riid == __uuidof(IActivateAudioInterfaceCompletionHandler))
                {
                    *ppvObject = static_cast<IActivateAudioInterfaceCompletionHandler *>(this);
                    AddRef();
                    return S_OK;
                }
                if (riid == __uuidof(IAgileObject))
                {
                    *ppvObject = static_cast<IAgileObject *>(this);
                    AddRef();
                    return S_OK;
                }
                *ppvObject = nullptr;
                return E_NOINTERFACE;
            }

            ULONG STDMETHODCALLTYPE AddRef() override
            {
                return static_cast<ULONG>(refCount_.fetch_add(1, std::memory_order_relaxed) + 1);
            }

            ULONG STDMETHODCALLTYPE Release() override
            {
                const LONG remaining = refCount_.fetch_sub(1, std::memory_order_acq_rel) - 1;
                if (remaining == 0)
                {
                    delete this;
                }
                return static_cast<ULONG>(remaining);
            }

            HRESULT STDMETHODCALLTYPE ActivateCompleted(IActivateAudioInterfaceAsyncOperation *operation) override
            {
                if (operation != nullptr)
                {
                    HRESULT hrActivate = E_FAIL;
                    IUnknown *punk = nullptr;
                    const HRESULT hrResult = operation->GetActivateResult(&hrActivate, &punk);
                    activateResult_ = SUCCEEDED(hrResult) ? hrActivate : hrResult;
                    if (SUCCEEDED(activateResult_) && punk != nullptr)
                    {
                        punk->QueryInterface(__uuidof(IAudioClient), reinterpret_cast<void **>(&audioClient_));
                        punk->Release();
                    }
                }
                if (doneEvent_ != nullptr)
                {
                    SetEvent(doneEvent_);
                }
                return S_OK;
            }

            HRESULT result() const noexcept { return activateResult_; }
            IAudioClient *detachAudioClient() noexcept
            {
                IAudioClient *c = audioClient_;
                audioClient_ = nullptr;
                return c;
            }

        private:
            ~ActivationCompletionHandler()
            {
                if (audioClient_ != nullptr)
                {
                    audioClient_->Release();
                }
            }

            std::atomic<LONG> refCount_{1};
            HANDLE doneEvent_ = nullptr;
            HRESULT activateResult_ = E_FAIL;
            IAudioClient *audioClient_ = nullptr;
        };
        // PKEY_Device_FriendlyName: {a45c254e-df1c-4efd-8020-67d146a850e0}, 14
        constexpr PROPERTYKEY kDeviceFriendlyNameKey = {
            {0xa45c254e, 0xdf1c, 0x4efd, {0x80, 0x20, 0x67, 0xd1, 0x46, 0xa8, 0x50, 0xe0}},
            14};

        std::string readEndpointFriendlyName(IMMDevice *device)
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
            std::string name;
            if (SUCCEEDED(props->GetValue(kDeviceFriendlyNameKey, &varName)) &&
                varName.vt == VT_LPWSTR && varName.pwszVal != nullptr)
            {
                name = wideToUtf8(varName.pwszVal);
            }
            PropVariantClear(&varName);
            return name;
        }

        std::vector<AudioAppInfo> listRunningAudioAppsImpl()
        {
            std::vector<AudioAppInfo> apps;
            ScopedComInit com(COINIT_MULTITHREADED);
            if (!com.usable())
            {
                return apps;
            }

            ComPtr<IMMDeviceEnumerator> enumerator;
            if (FAILED(CoCreateInstance(__uuidof(MMDeviceEnumerator),
                                        nullptr,
                                        CLSCTX_ALL,
                                        __uuidof(IMMDeviceEnumerator),
                                        enumerator.putVoid())))
            {
                return apps;
            }

            ComPtr<IMMDeviceCollection> collection;
            if (FAILED(enumerator->EnumAudioEndpoints(eRender, DEVICE_STATE_ACTIVE, collection.put())) || !collection)
            {
                return apps;
            }

            UINT deviceCount = 0;
            if (FAILED(collection->GetCount(&deviceCount)))
            {
                return apps;
            }

            const DWORD selfPid = GetCurrentProcessId();
            struct FoundApp
            {
                AudioAppInfo info;
                bool active = false;
            };
            std::map<uint32_t, FoundApp> byPid;

            for (UINT d = 0; d < deviceCount; ++d)
            {
                ComPtr<IMMDevice> device;
                if (FAILED(collection->Item(d, device.put())) || !device)
                {
                    continue;
                }

                const std::string endpointName = readEndpointFriendlyName(device.get());

                ComPtr<IAudioSessionManager2> sessionManager;
                if (FAILED(device->Activate(__uuidof(IAudioSessionManager2),
                                            CLSCTX_ALL,
                                            nullptr,
                                            sessionManager.putVoid())))
                {
                    continue;
                }

                ComPtr<IAudioSessionEnumerator> sessionEnumerator;
                if (FAILED(sessionManager->GetSessionEnumerator(sessionEnumerator.put())))
                {
                    continue;
                }

                int count = 0;
                if (FAILED(sessionEnumerator->GetCount(&count)))
                {
                    continue;
                }

                for (int i = 0; i < count; ++i)
                {
                    ComPtr<IAudioSessionControl> control;
                    if (FAILED(sessionEnumerator->GetSession(i, control.put())) || !control)
                    {
                        continue;
                    }

                    AudioSessionState sessionState = AudioSessionStateInactive;
                    control->GetState(&sessionState);
                    if (sessionState == AudioSessionStateExpired)
                    {
                        continue;
                    }
                    const bool isActive = (sessionState == AudioSessionStateActive);

                    ComPtr<IAudioSessionControl2> control2;
                    if (FAILED(control->QueryInterface(__uuidof(IAudioSessionControl2), control2.putVoid())) || !control2)
                    {
                        continue;
                    }

                    DWORD pid = 0;
                    if (FAILED(control2->GetProcessId(&pid)) || pid == 0 || pid == selfPid)
                    {
                        continue;
                    }

                    const uint32_t uid = static_cast<uint32_t>(pid);
                    auto existingIt = byPid.find(uid);
                    if (existingIt != byPid.end())
                    {
                        if (!existingIt->second.active && isActive)
                        {
                            existingIt->second.active = true;
                            existingIt->second.info.currentOutputDevice = endpointName;
                        }
                        continue;
                    }

                    std::string processName = resolveProcessImageName(pid);
                    std::string displayName;

                    LPWSTR rawDisplay = nullptr;
                    if (SUCCEEDED(control->GetDisplayName(&rawDisplay)) && rawDisplay != nullptr)
                    {
                        const std::string candidate = wideToUtf8(rawDisplay);
                        CoTaskMemFree(rawDisplay);
                        // Ignore indirect resource strings like "@%SystemRoot%\\System32\\AudioSrv.Dll,-202"
                        if (!candidate.empty() && candidate.front() != '@')
                        {
                            displayName = candidate;
                        }
                    }

                    if (displayName.empty())
                    {
                        displayName = processName.empty() ? ("PID " + std::to_string(pid)) : stripExeExtension(processName);
                    }
                    if (processName.empty())
                    {
                        processName = displayName;
                    }

                    std::string persistedOutput = getAppPersistedOutputDevice(uid);
                    byPid.emplace(uid,
                                  FoundApp{
                                      AudioAppInfo{
                                          uid,
                                          std::move(processName),
                                          std::move(displayName),
                                          endpointName,
                                          std::move(persistedOutput),
                                      },
                                      isActive,
                                  });
                }
            }

            apps.reserve(byPid.size());
            for (auto &entry : byPid)
            {
                apps.push_back(std::move(entry.second.info));
            }

            std::sort(apps.begin(), apps.end(), [](const AudioAppInfo &a, const AudioAppInfo &b) {
                return a.displayName < b.displayName;
            });

            return apps;
        }
    } // namespace

    std::vector<AudioAppInfo> listRunningAudioApps()
    {
        return listRunningAudioAppsImpl();
    }

    WasapiAppCapture::~WasapiAppCapture()
    {
        stop();
    }

    void WasapiAppCapture::stop()
    {
        stopRequested_.store(true, std::memory_order_release);
        if (worker_.joinable())
        {
            worker_.join();
        }
        running_.store(false, std::memory_order_release);
    }

    bool WasapiAppCapture::start(uint32_t targetPid,
                                 double targetSampleRate,
                                 std::shared_ptr<StereoRingBuffer> ringBuffer,
                                 std::string *errorOut)
    {
        stop();
        if (targetPid == 0 || ringBuffer == nullptr)
        {
            if (errorOut != nullptr)
            {
                *errorOut = "Invalid target PID or ring buffer for WASAPI app capture";
            }
            return false;
        }

        targetPid_ = targetPid;
        stopRequested_.store(false, std::memory_order_release);

        worker_ = std::thread([this, targetPid, targetSampleRate, ringBuffer = std::move(ringBuffer)]() {
            ScopedComInit com(COINIT_MULTITHREADED);
            if (!com.usable())
            {
                spdlog::error("WasapiAppCapture: CoInitializeEx failed for pid={}", targetPid);
                return;
            }

            ScopedHandle activationEvent(CreateEventW(nullptr, TRUE, FALSE, nullptr));
            ScopedHandle sampleEvent(CreateEventW(nullptr, FALSE, FALSE, nullptr));
            if (!activationEvent || !sampleEvent)
            {
                spdlog::error("WasapiAppCapture: failed to create capture events for pid={}", targetPid);
                return;
            }

            AUDIOCLIENT_ACTIVATION_PARAMS params{};
            params.ActivationType = AUDIOCLIENT_ACTIVATION_TYPE_PROCESS_LOOPBACK;
            params.ProcessLoopbackParams.TargetProcessId = targetPid;
            params.ProcessLoopbackParams.ProcessLoopbackMode = PROCESS_LOOPBACK_MODE_INCLUDE_TARGET_PROCESS_TREE;

            PROPVARIANT activateParams{};
            activateParams.vt = VT_BLOB;
            activateParams.blob.cbSize = sizeof(params);
            activateParams.blob.pBlobData = reinterpret_cast<BYTE *>(&params);

            auto *handler = new ActivationCompletionHandler(activationEvent.handle);
            ComPtr<IActivateAudioInterfaceAsyncOperation> asyncOp;
            const HRESULT hrAsync = ActivateAudioInterfaceAsync(VIRTUAL_AUDIO_DEVICE_PROCESS_LOOPBACK,
                                                                __uuidof(IAudioClient),
                                                                &activateParams,
                                                                handler,
                                                                asyncOp.put());
            if (FAILED(hrAsync))
            {
                spdlog::error("WasapiAppCapture: ActivateAudioInterfaceAsync failed hr=0x{:x} pid={}",
                              static_cast<unsigned>(hrAsync),
                              targetPid);
                handler->Release();
                return;
            }

            while (!stopRequested_.load(std::memory_order_acquire))
            {
                const DWORD wait = WaitForSingleObject(activationEvent.handle, 50);
                if (wait == WAIT_OBJECT_0)
                {
                    break;
                }
            }

            if (stopRequested_.load(std::memory_order_acquire))
            {
                handler->Release();
                return;
            }

            const HRESULT activateHr = handler->result();
            ComPtr<IAudioClient> audioClient(handler->detachAudioClient());
            handler->Release();

            if (FAILED(activateHr) || !audioClient)
            {
                spdlog::error("WasapiAppCapture: activation failed hr=0x{:x} pid={}",
                              static_cast<unsigned>(activateHr),
                              targetPid);
                return;
            }

            constexpr WORD kChannels = 2;
            constexpr DWORD kCaptureRate = 48000;
            constexpr WORD kBitsPerSample = 32;

            WAVEFORMATEXTENSIBLE wfex{};
            wfex.Format.wFormatTag = WAVE_FORMAT_EXTENSIBLE;
            wfex.Format.nChannels = kChannels;
            wfex.Format.nSamplesPerSec = kCaptureRate;
            wfex.Format.wBitsPerSample = kBitsPerSample;
            wfex.Format.nBlockAlign = (kChannels * kBitsPerSample) / 8;
            wfex.Format.nAvgBytesPerSec = kCaptureRate * wfex.Format.nBlockAlign;
            wfex.Format.cbSize = sizeof(WAVEFORMATEXTENSIBLE) - sizeof(WAVEFORMATEX);
            wfex.Samples.wValidBitsPerSample = kBitsPerSample;
            wfex.dwChannelMask = SPEAKER_FRONT_LEFT | SPEAKER_FRONT_RIGHT;
            wfex.SubFormat = KSDATAFORMAT_SUBTYPE_IEEE_FLOAT;

            const DWORD streamFlags = AUDCLNT_STREAMFLAGS_LOOPBACK |
                                      AUDCLNT_STREAMFLAGS_EVENTCALLBACK |
                                      AUDCLNT_STREAMFLAGS_AUTOCONVERTPCM |
                                      AUDCLNT_STREAMFLAGS_SRC_DEFAULT_QUALITY;

            const REFERENCE_TIME bufferDuration = 200000; // 20 ms
            HRESULT hr = audioClient->Initialize(AUDCLNT_SHAREMODE_SHARED,
                                                 streamFlags,
                                                 bufferDuration,
                                                 0,
                                                 &wfex.Format,
                                                 nullptr);
            if (FAILED(hr))
            {
                spdlog::error("WasapiAppCapture: IAudioClient::Initialize failed hr=0x{:x} pid={}",
                              static_cast<unsigned>(hr),
                              targetPid);
                return;
            }

            hr = audioClient->SetEventHandle(sampleEvent.handle);
            if (FAILED(hr))
            {
                spdlog::error("WasapiAppCapture: SetEventHandle failed hr=0x{:x}", static_cast<unsigned>(hr));
                return;
            }

            ComPtr<IAudioCaptureClient> captureClient;
            hr = audioClient->GetService(__uuidof(IAudioCaptureClient), captureClient.putVoid());
            if (FAILED(hr) || !captureClient)
            {
                spdlog::error("WasapiAppCapture: GetService(IAudioCaptureClient) failed hr=0x{:x}",
                              static_cast<unsigned>(hr));
                return;
            }

            hr = audioClient->Start();
            if (FAILED(hr))
            {
                spdlog::error("WasapiAppCapture: IAudioClient::Start failed hr=0x{:x}", static_cast<unsigned>(hr));
                return;
            }

            running_.store(true, std::memory_order_release);
            spdlog::info("WasapiAppCapture: started process loopback for pid={}", targetPid);

            std::vector<float> leftScratch;
            std::vector<float> rightScratch;
            leftScratch.reserve(2048);
            rightScratch.reserve(2048);

            while (!stopRequested_.load(std::memory_order_acquire))
            {
                const DWORD wait = WaitForSingleObject(sampleEvent.handle, 25);
                if (wait != WAIT_OBJECT_0)
                {
                    continue;
                }

                UINT32 packetLength = 0;
                while (SUCCEEDED(captureClient->GetNextPacketSize(&packetLength)) && packetLength > 0)
                {
                    BYTE *data = nullptr;
                    UINT32 numFrames = 0;
                    DWORD flags = 0;
                    if (FAILED(captureClient->GetBuffer(&data, &numFrames, &flags, nullptr, nullptr)))
                    {
                        break;
                    }

                    leftScratch.resize(numFrames);
                    rightScratch.resize(numFrames);

                    if ((flags & AUDCLNT_BUFFERFLAGS_SILENT) != 0 || data == nullptr)
                    {
                        std::fill(leftScratch.begin(), leftScratch.end(), 0.0f);
                        std::fill(rightScratch.begin(), rightScratch.end(), 0.0f);
                    }
                    else
                    {
                        const auto *interleaved = reinterpret_cast<const float *>(data);
                        for (UINT32 i = 0; i < numFrames; ++i)
                        {
                            leftScratch[i] = interleaved[i * 2];
                            rightScratch[i] = interleaved[i * 2 + 1];
                        }
                    }

                    captureClient->ReleaseBuffer(numFrames);
                    ringBuffer->pushResampled(leftScratch.data(),
                                              rightScratch.data(),
                                              static_cast<int>(numFrames),
                                              static_cast<double>(kCaptureRate),
                                              targetSampleRate);
                }
            }

            audioClient->Stop();
            running_.store(false, std::memory_order_release);
            spdlog::info("WasapiAppCapture: stopped process loopback for pid={}", targetPid);
        });

        return true;
    }
} // namespace ducks

#else // !_WIN32

namespace ducks
{
    std::vector<AudioAppInfo> listRunningAudioApps()
    {
        return {};
    }

    WasapiAppCapture::~WasapiAppCapture() = default;

    bool WasapiAppCapture::start(uint32_t, double, std::shared_ptr<StereoRingBuffer>, std::string *errorOut)
    {
        if (errorOut != nullptr)
        {
            *errorOut = "WASAPI per-app capture is only available on Windows";
        }
        return false;
    }

    void WasapiAppCapture::stop()
    {
        running_.store(false, std::memory_order_release);
    }
} // namespace ducks

#endif // _WIN32
