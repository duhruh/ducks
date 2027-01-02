#include <algorithm>
#include <chrono>
#include <cmath>
#include <fstream>
#include <iostream>
#include <sstream>
#include <string>
#include <thread>
#include <vector>

#ifndef _WIN32

int main(int, char **)
{
    std::cout << R"({"ok":false,"message":"ducks_vac_e2e_probe is Windows-only."})" << std::endl;
    return 1;
}

#else

#ifndef WIN32_LEAN_AND_MEAN
#define WIN32_LEAN_AND_MEAN
#endif
#ifndef NOMINMAX
#define NOMINMAX
#endif

#include <windows.h>
#include <audioclient.h>
#include <endpointvolume.h>
#include <initguid.h>
#include <mmdeviceapi.h>
#include <propsys.h>
#include <functiondiscoverykeys_devpkey.h>

#include "audio/engine/mixer/virtual_driver_bridge.h"

namespace
{
    constexpr double kPi = 3.14159265358979323846;
    constexpr float kMinRmsThreshold = 0.05f;

    std::string escapeJson(const std::string &s)
    {
        std::string out;
        out.reserve(s.size() + 8);
        for (char c : s)
        {
            switch (c)
            {
            case '\\': out += "\\\\"; break;
            case '"': out += "\\\""; break;
            case '\n': out += "\\n"; break;
            case '\r': out += "\\r"; break;
            case '\t': out += "\\t"; break;
            default: out += c; break;
            }
        }
        return out;
    }

    std::string wideToUtf8(const std::wstring &w)
    {
        if (w.empty()) return {};
        const int len = WideCharToMultiByte(
            CP_UTF8, 0, w.data(), static_cast<int>(w.size()), nullptr, 0, nullptr, nullptr);
        if (len <= 0) return {};
        std::string out(static_cast<std::size_t>(len), '\0');
        WideCharToMultiByte(
            CP_UTF8, 0, w.data(), static_cast<int>(w.size()), out.data(), len, nullptr, nullptr);
        return out;
    }

    struct EndpointEntry
    {
        std::string name;
        std::string direction; // "capture" or "render"
        DWORD state = 0;
        IMMDevice *device = nullptr;
    };

    std::string getFriendlyName(IMMDevice *dev)
    {
        IPropertyStore *store = nullptr;
        if (FAILED(dev->OpenPropertyStore(STGM_READ, &store)) || !store)
        {
            return {};
        }
        PROPVARIANT var;
        PropVariantInit(&var);
        std::string name;
        if (SUCCEEDED(store->GetValue(PKEY_Device_FriendlyName, &var)) && var.vt == VT_LPWSTR && var.pwszVal)
        {
            name = wideToUtf8(var.pwszVal);
        }
        PropVariantClear(&var);
        store->Release();
        return name;
    }

    std::vector<EndpointEntry> enumerateEndpoints(
        IMMDeviceEnumerator *enumerator,
        EDataFlow flow,
        const char *dirLabel,
        DWORD stateMask = DEVICE_STATE_ACTIVE)
    {
        std::vector<EndpointEntry> out;
        IMMDeviceCollection *coll = nullptr;
        if (FAILED(enumerator->EnumAudioEndpoints(flow, stateMask, &coll)) || !coll)
        {
            return out;
        }
        UINT count = 0;
        coll->GetCount(&count);
        for (UINT i = 0; i < count; ++i)
        {
            IMMDevice *dev = nullptr;
            if (SUCCEEDED(coll->Item(i, &dev)) && dev)
            {
                DWORD state = 0;
                dev->GetState(&state);
                out.push_back(EndpointEntry{getFriendlyName(dev), dirLabel, state, dev});
            }
        }
        coll->Release();
        return out;
    }

    void releaseEndpoints(std::vector<EndpointEntry> &eps)
    {
        for (auto &ep : eps)
        {
            if (ep.device)
            {
                ep.device->Release();
                ep.device = nullptr;
            }
        }
    }

    IMMDevice *findEndpoint(const std::vector<EndpointEntry> &eps, const char *needle)
    {
        for (const auto &ep : eps)
        {
            if (ep.name.find(needle) != std::string::npos)
            {
                return ep.device;
            }
        }
        return nullptr;
    }

    struct SignalStats
    {
        bool ok = false;
        bool finite = true;
        double rms = 0.0;
        double peak = 0.0;
        uint64_t frames = 0;
        int mixRate = 0;
        int mixBits = 0;
        int mixCh = 0;
        uint64_t silentFrames = 0;
        uint64_t writtenFrames = 0;
        bool usingShm = false;
        bool wasMuted = false;
        float volBefore = -1.0f;
        std::string error;
    };

    void ensureEndpointUnmuted(IMMDevice *dev, bool &wasMuted, float &volBefore)
    {
        wasMuted = false;
        volBefore = -1.0f;
        if (!dev) return;
        IAudioEndpointVolume *epVol = nullptr;
        if (FAILED(dev->Activate(__uuidof(IAudioEndpointVolume), CLSCTX_ALL, nullptr, reinterpret_cast<void **>(&epVol))) || !epVol)
        {
            return;
        }
        BOOL muted = FALSE;
        if (SUCCEEDED(epVol->GetMute(&muted)))
        {
            wasMuted = (muted != FALSE);
            if (wasMuted)
            {
                epVol->SetMute(FALSE, nullptr);
            }
        }
        float vol = 0.0f;
        if (SUCCEEDED(epVol->GetMasterVolumeLevelScalar(&vol)))
        {
            volBefore = vol;
            if (vol < 0.99f)
            {
                epVol->SetMasterVolumeLevelScalar(1.0f, nullptr);
            }
        }
        epVol->Release();
    }

    enum class SampleFmt
    {
        Unknown,
        Float32,
        Pcm16,
        Pcm32,
    };

    SampleFmt detectFormat(const WAVEFORMATEX *fmt)
    {
        if (!fmt) return SampleFmt::Unknown;
        static const GUID kIeeeFloat = {
            0x00000003, 0x0000, 0x0010, {0x80, 0x00, 0x00, 0xaa, 0x00, 0x38, 0x9b, 0x71}};
        static const GUID kPcm = {
            0x00000001, 0x0000, 0x0010, {0x80, 0x00, 0x00, 0xaa, 0x00, 0x38, 0x9b, 0x71}};

        if (fmt->wFormatTag == WAVE_FORMAT_IEEE_FLOAT && fmt->wBitsPerSample == 32)
        {
            return SampleFmt::Float32;
        }
        if (fmt->wFormatTag == WAVE_FORMAT_PCM)
        {
            if (fmt->wBitsPerSample == 16) return SampleFmt::Pcm16;
            if (fmt->wBitsPerSample == 32) return SampleFmt::Pcm32;
        }
        if (fmt->wFormatTag == WAVE_FORMAT_EXTENSIBLE &&
            fmt->cbSize >= (sizeof(WAVEFORMATEXTENSIBLE) - sizeof(WAVEFORMATEX)))
        {
            const auto *ext = reinterpret_cast<const WAVEFORMATEXTENSIBLE *>(fmt);
            if (IsEqualGUID(ext->SubFormat, kIeeeFloat) && fmt->wBitsPerSample == 32)
            {
                return SampleFmt::Float32;
            }
            if (IsEqualGUID(ext->SubFormat, kPcm))
            {
                if (fmt->wBitsPerSample == 16) return SampleFmt::Pcm16;
                if (fmt->wBitsPerSample == 32) return SampleFmt::Pcm32;
            }
        }
        return SampleFmt::Unknown;
    }

    std::string formatHr(HRESULT hr)
    {
        char buf[16];
        snprintf(buf, sizeof(buf), "0x%08lX", static_cast<unsigned long>(hr));
        return buf;
    }

    WAVEFORMATEXTENSIBLE makeWaveFormatExt(bool isFloat, WORD bits)
    {
        static const GUID kIeeeFloat = {
            0x00000003, 0x0000, 0x0010, {0x80, 0x00, 0x00, 0xaa, 0x00, 0x38, 0x9b, 0x71}};
        static const GUID kPcm = {
            0x00000001, 0x0000, 0x0010, {0x80, 0x00, 0x00, 0xaa, 0x00, 0x38, 0x9b, 0x71}};

        WAVEFORMATEXTENSIBLE wfxe{};
        wfxe.Format.wFormatTag = WAVE_FORMAT_EXTENSIBLE;
        wfxe.Format.nChannels = 2;
        wfxe.Format.nSamplesPerSec = 48000;
        wfxe.Format.wBitsPerSample = bits;
        wfxe.Format.nBlockAlign = static_cast<WORD>(2 * (bits / 8));
        wfxe.Format.nAvgBytesPerSec = 48000 * wfxe.Format.nBlockAlign;
        wfxe.Format.cbSize = sizeof(WAVEFORMATEXTENSIBLE) - sizeof(WAVEFORMATEX);
        wfxe.Samples.wValidBitsPerSample = bits;
        wfxe.dwChannelMask = SPEAKER_FRONT_LEFT | SPEAKER_FRONT_RIGHT;
        wfxe.SubFormat = isFloat ? kIeeeFloat : kPcm;
        return wfxe;
    }

    bool initAudioClient(
        IMMDevice *dev,
        bool exclusive,
        IAudioClient **outClient,
        WAVEFORMATEXTENSIBLE &chosenFmt,
        bool &allocatedMixFmt,
        WAVEFORMATEX **outMixFmt,
        HANDLE &outEvent,
        UINT32 &outBufFrames,
        std::string &err)
    {
        *outClient = nullptr;
        *outMixFmt = nullptr;
        allocatedMixFmt = false;
        outEvent = nullptr;
        outBufFrames = 0;

        IAudioClient *client = nullptr;
        HRESULT hr = dev->Activate(__uuidof(IAudioClient), CLSCTX_ALL, nullptr, reinterpret_cast<void **>(&client));
        if (FAILED(hr) || !client)
        {
            err = "Activate(IAudioClient) failed (hr=" + formatHr(hr) + ").";
            return false;
        }

        if (!exclusive)
        {
            WAVEFORMATEX *mixFmt = nullptr;
            hr = client->GetMixFormat(&mixFmt);
            if (FAILED(hr) || !mixFmt)
            {
                client->Release();
                err = "GetMixFormat failed (hr=" + formatHr(hr) + ").";
                return false;
            }
            const REFERENCE_TIME bufferDuration = 1000000; // 100 ms
            hr = client->Initialize(AUDCLNT_SHAREMODE_SHARED, 0, bufferDuration, 0, mixFmt, nullptr);
            if (FAILED(hr))
            {
                CoTaskMemFree(mixFmt);
                client->Release();
                err = "IAudioClient::Initialize(shared) failed (hr=" + formatHr(hr) + ").";
                return false;
            }
            client->GetBufferSize(&outBufFrames);
            *outClient = client;
            *outMixFmt = mixFmt;
            allocatedMixFmt = true;
            return true;
        }

        struct Candidate { bool isFloat; WORD bits; };
        const Candidate candidates[] = { {true, 32}, {false, 32}, {false, 16} };
        bool foundFmt = false;
        for (const auto &c : candidates)
        {
            WAVEFORMATEXTENSIBLE wfxe = makeWaveFormatExt(c.isFloat, c.bits);
            if (client->IsFormatSupported(AUDCLNT_SHAREMODE_EXCLUSIVE, &wfxe.Format, nullptr) == S_OK)
            {
                chosenFmt = wfxe;
                foundFmt = true;
                break;
            }
        }
        if (!foundFmt)
        {
            client->Release();
            err = "No exclusive format supported (checked 32f, 32i, 16i @ 48kHz stereo).";
            return false;
        }

        REFERENCE_TIME defPeriod = 0;
        REFERENCE_TIME minPeriod = 0;
        client->GetDevicePeriod(&defPeriod, &minPeriod);
        REFERENCE_TIME period = (defPeriod > 0) ? defPeriod : 100000;

        hr = client->Initialize(
            AUDCLNT_SHAREMODE_EXCLUSIVE,
            AUDCLNT_STREAMFLAGS_EVENTCALLBACK,
            period,
            period,
            &chosenFmt.Format,
            nullptr);
        if (hr == AUDCLNT_E_BUFFER_SIZE_NOT_ALIGNED)
        {
            UINT32 alignedFrames = 0;
            client->GetBufferSize(&alignedFrames);
            client->Release();
            client = nullptr;
            if (alignedFrames == 0)
            {
                err = "AUDCLNT_E_BUFFER_SIZE_NOT_ALIGNED returned alignedFrames=0.";
                return false;
            }
            period = static_cast<REFERENCE_TIME>((10000.0 * 1000.0 / 48000.0 * alignedFrames) + 0.5);
            hr = dev->Activate(__uuidof(IAudioClient), CLSCTX_ALL, nullptr, reinterpret_cast<void **>(&client));
            if (FAILED(hr) || !client)
            {
                err = "Re-Activate(IAudioClient) failed (hr=" + formatHr(hr) + ").";
                return false;
            }
            hr = client->Initialize(
                AUDCLNT_SHAREMODE_EXCLUSIVE,
                AUDCLNT_STREAMFLAGS_EVENTCALLBACK,
                period,
                period,
                &chosenFmt.Format,
                nullptr);
        }
        if (FAILED(hr))
        {
            client->Release();
            err = "IAudioClient::Initialize(exclusive) failed (hr=" + formatHr(hr) + ").";
            return false;
        }

        HANDLE hEvent = CreateEventW(nullptr, FALSE, FALSE, nullptr);
        if (!hEvent)
        {
            client->Release();
            err = "CreateEventW failed.";
            return false;
        }
        hr = client->SetEventHandle(hEvent);
        if (FAILED(hr))
        {
            CloseHandle(hEvent);
            client->Release();
            err = "SetEventHandle failed (hr=" + formatHr(hr) + ").";
            return false;
        }

        client->GetBufferSize(&outBufFrames);
        *outClient = client;
        *outMixFmt = &chosenFmt.Format;
        outEvent = hEvent;
        return true;
    }

    SignalStats testCaptureRoundTrip(IMMDevice *micDevice, bool exclusive)
    {
        SignalStats stats;
        ensureEndpointUnmuted(micDevice, stats.wasMuted, stats.volBefore);
        ducks::VirtualDriverBridge bridge;
        if (!bridge.openOrCreate("Mic"))
        {
            stats.error = "Failed to open VirtualDriverBridge('Mic').";
            return stats;
        }
        stats.usingShm = bridge.usingSharedMemory();

        IAudioClient *client = nullptr;
        WAVEFORMATEXTENSIBLE chosenFmt{};
        WAVEFORMATEX *activeFmt = nullptr;
        bool allocatedMixFmt = false;
        HANDLE hEvent = nullptr;
        UINT32 bufferFrames = 0;
        if (!initAudioClient(micDevice, exclusive, &client, chosenFmt, allocatedMixFmt, &activeFmt, hEvent, bufferFrames, stats.error))
        {
            return stats;
        }
        stats.mixRate = static_cast<int>(activeFmt->nSamplesPerSec);
        stats.mixBits = static_cast<int>(activeFmt->wBitsPerSample);
        stats.mixCh = static_cast<int>(activeFmt->nChannels);

        IAudioCaptureClient *capture = nullptr;
        HRESULT hr = client->GetService(__uuidof(IAudioCaptureClient), reinterpret_cast<void **>(&capture));
        if (FAILED(hr) || !capture)
        {
            if (hEvent) CloseHandle(hEvent);
            if (allocatedMixFmt) CoTaskMemFree(activeFmt);
            client->Release();
            stats.error = "GetService(IAudioCaptureClient) failed (hr=" + formatHr(hr) + ").";
            return stats;
        }

        const int channels = activeFmt->nChannels;
        const SampleFmt sampleFmt = detectFormat(activeFmt);

        double phase = 0.0;
        const double phaseInc = 2.0 * kPi * 440.0 / 48000.0;
        auto fillSine = [&](std::vector<float> &l, std::vector<float> &r, int count) {
            l.resize(static_cast<std::size_t>(count));
            r.resize(static_cast<std::size_t>(count));
            for (int i = 0; i < count; ++i)
            {
                const float s = static_cast<float>(0.5 * std::sin(phase));
                l[static_cast<std::size_t>(i)] = s;
                r[static_cast<std::size_t>(i)] = s;
                phase += phaseInc;
            }
        };

        std::vector<float> left, right;
        fillSine(left, right, 1920);
        stats.writtenFrames += static_cast<uint64_t>(bridge.writeStereo(left.data(), right.data(), 1920));

        hr = client->Start();
        if (FAILED(hr))
        {
            capture->Release();
            if (hEvent) CloseHandle(hEvent);
            if (allocatedMixFmt) CoTaskMemFree(activeFmt);
            client->Release();
            stats.error = "IAudioClient::Start failed on Ducks Microphone (hr=" + formatHr(hr) + ").";
            return stats;
        }

        double sumSq = 0.0;
        uint64_t measuredSamples = 0;
        uint64_t totalFrames = 0;
        const uint64_t warmupFrames = 7200; // 150 ms

        auto processPacket = [&](BYTE *data, UINT32 framesAvail, DWORD flags) {
            if ((flags & AUDCLNT_BUFFERFLAGS_SILENT) != 0)
            {
                stats.silentFrames += framesAvail;
            }
            else if (data != nullptr && sampleFmt != SampleFmt::Unknown && channels > 0)
            {
                for (UINT32 f = 0; f < framesAvail; ++f)
                {
                    if (totalFrames + f >= warmupFrames)
                    {
                        float val = 0.0f;
                        const std::size_t idx = static_cast<std::size_t>(f) * static_cast<std::size_t>(channels);
                        if (sampleFmt == SampleFmt::Float32)
                        {
                            val = reinterpret_cast<const float *>(data)[idx];
                        }
                        else if (sampleFmt == SampleFmt::Pcm16)
                        {
                            val = static_cast<float>(reinterpret_cast<const int16_t *>(data)[idx]) * (1.0f / 32768.0f);
                        }
                        else if (sampleFmt == SampleFmt::Pcm32)
                        {
                            val = static_cast<float>(reinterpret_cast<const int32_t *>(data)[idx]) * (1.0f / 2147483648.0f);
                        }
                        if (!std::isfinite(val))
                        {
                            stats.finite = false;
                        }
                        else
                        {
                            sumSq += static_cast<double>(val) * static_cast<double>(val);
                            stats.peak = std::max(stats.peak, std::fabs(static_cast<double>(val)));
                            ++measuredSamples;
                        }
                    }
                }
            }
            totalFrames += framesAvail;
        };

        for (int tick = 0; tick < 60; ++tick)
        {
            fillSine(left, right, 960);
            stats.writtenFrames += static_cast<uint64_t>(bridge.writeStereo(left.data(), right.data(), 960));
            if (exclusive && hEvent)
            {
                WaitForSingleObject(hEvent, 50);
                for (int drain = 0; drain < 4; ++drain)
                {
                    BYTE *data = nullptr;
                    UINT32 framesAvail = 0;
                    DWORD flags = 0;
                    HRESULT ghr = capture->GetBuffer(&data, &framesAvail, &flags, nullptr, nullptr);
                    if (ghr == S_OK && framesAvail > 0)
                    {
                        processPacket(data, framesAvail, flags);
                        capture->ReleaseBuffer(framesAvail);
                    }
                    else
                    {
                        break;
                    }
                }
            }
            else
            {
                std::this_thread::sleep_for(std::chrono::milliseconds(10));
                UINT32 packetLength = 0;
                while (SUCCEEDED(capture->GetNextPacketSize(&packetLength)) && packetLength > 0)
                {
                    BYTE *data = nullptr;
                    UINT32 framesAvail = 0;
                    DWORD flags = 0;
                    if (SUCCEEDED(capture->GetBuffer(&data, &framesAvail, &flags, nullptr, nullptr)))
                    {
                        processPacket(data, framesAvail, flags);
                        capture->ReleaseBuffer(framesAvail);
                    }
                    else
                    {
                        break;
                    }
                }
            }
        }

        client->Stop();
        capture->Release();
        if (hEvent) CloseHandle(hEvent);
        if (allocatedMixFmt) CoTaskMemFree(activeFmt);
        client->Release();

        stats.frames = totalFrames;
        stats.rms = measuredSamples > 0 ? std::sqrt(sumSq / static_cast<double>(measuredSamples)) : 0.0;
        stats.ok = stats.finite && stats.rms > kMinRmsThreshold;
        if (!stats.ok && stats.error.empty())
        {
            stats.error = "Capture RMS too low or non-finite (rms=" + std::to_string(stats.rms) + ").";
        }
        return stats;
    }

    void writeSineToBuffer(BYTE *data, UINT32 frames, int channels, SampleFmt sampleFmt, double &phase, double phaseInc)
    {
        if (!data || frames == 0 || channels <= 0) return;
        if (sampleFmt == SampleFmt::Float32)
        {
            auto *out = reinterpret_cast<float *>(data);
            for (UINT32 f = 0; f < frames; ++f)
            {
                const float s = static_cast<float>(0.5 * std::sin(phase));
                for (int c = 0; c < channels; ++c)
                {
                    out[f * static_cast<UINT32>(channels) + static_cast<UINT32>(c)] = s;
                }
                phase += phaseInc;
            }
        }
        else if (sampleFmt == SampleFmt::Pcm16)
        {
            auto *out = reinterpret_cast<int16_t *>(data);
            for (UINT32 f = 0; f < frames; ++f)
            {
                const auto s = static_cast<int16_t>(0.5 * 32767.0 * std::sin(phase));
                for (int c = 0; c < channels; ++c)
                {
                    out[f * static_cast<UINT32>(channels) + static_cast<UINT32>(c)] = s;
                }
                phase += phaseInc;
            }
        }
        else if (sampleFmt == SampleFmt::Pcm32)
        {
            auto *out = reinterpret_cast<int32_t *>(data);
            for (UINT32 f = 0; f < frames; ++f)
            {
                const auto s = static_cast<int32_t>(0.5 * 2147483647.0 * std::sin(phase));
                for (int c = 0; c < channels; ++c)
                {
                    out[f * static_cast<UINT32>(channels) + static_cast<UINT32>(c)] = s;
                }
                phase += phaseInc;
            }
        }
    }

    SignalStats testRenderRoundTrip(IMMDevice *mediaDevice, bool exclusive)
    {
        SignalStats stats;
        ensureEndpointUnmuted(mediaDevice, stats.wasMuted, stats.volBefore);
        ducks::VirtualDriverBridge bridge;
        if (!bridge.openOrCreate("Media"))
        {
            stats.error = "Failed to open VirtualDriverBridge('Media').";
            return stats;
        }
        stats.usingShm = bridge.usingSharedMemory();

        IAudioClient *client = nullptr;
        WAVEFORMATEXTENSIBLE chosenFmt{};
        WAVEFORMATEX *activeFmt = nullptr;
        bool allocatedMixFmt = false;
        HANDLE hEvent = nullptr;
        UINT32 bufferFrames = 0;
        if (!initAudioClient(mediaDevice, exclusive, &client, chosenFmt, allocatedMixFmt, &activeFmt, hEvent, bufferFrames, stats.error))
        {
            return stats;
        }
        stats.mixRate = static_cast<int>(activeFmt->nSamplesPerSec);
        stats.mixBits = static_cast<int>(activeFmt->wBitsPerSample);
        stats.mixCh = static_cast<int>(activeFmt->nChannels);

        IAudioRenderClient *render = nullptr;
        HRESULT hr = client->GetService(__uuidof(IAudioRenderClient), reinterpret_cast<void **>(&render));
        if (FAILED(hr) || !render)
        {
            if (hEvent) CloseHandle(hEvent);
            if (allocatedMixFmt) CoTaskMemFree(activeFmt);
            client->Release();
            stats.error = "GetService(IAudioRenderClient) failed (hr=" + formatHr(hr) + ").";
            return stats;
        }

        const int channels = activeFmt->nChannels;
        const SampleFmt sampleFmt = detectFormat(activeFmt);
        double phase = 0.0;
        const double phaseInc = 2.0 * kPi * 880.0 / 48000.0;

        if (exclusive && bufferFrames > 0)
        {
            BYTE *data = nullptr;
            if (SUCCEEDED(render->GetBuffer(bufferFrames, &data)) && data != nullptr)
            {
                writeSineToBuffer(data, bufferFrames, channels, sampleFmt, phase, phaseInc);
                stats.writtenFrames += bufferFrames;
                render->ReleaseBuffer(bufferFrames, 0);
            }
        }

        hr = client->Start();
        if (FAILED(hr))
        {
            render->Release();
            if (hEvent) CloseHandle(hEvent);
            if (allocatedMixFmt) CoTaskMemFree(activeFmt);
            client->Release();
            stats.error = "IAudioClient::Start failed on Ducks Media (hr=" + formatHr(hr) + ").";
            return stats;
        }

        std::vector<float> readL(2048), readR(2048);

        double sumSq = 0.0;
        uint64_t measuredSamples = 0;
        uint64_t totalFrames = 0;
        const uint64_t warmupFrames = 7200; // 150 ms

        for (int tick = 0; tick < 60; ++tick)
        {
            if (exclusive && hEvent)
            {
                WaitForSingleObject(hEvent, 50);
                BYTE *data = nullptr;
                if (SUCCEEDED(render->GetBuffer(bufferFrames, &data)) && data != nullptr)
                {
                    writeSineToBuffer(data, bufferFrames, channels, sampleFmt, phase, phaseInc);
                    stats.writtenFrames += bufferFrames;
                    render->ReleaseBuffer(bufferFrames, 0);
                }
            }
            else
            {
                UINT32 padding = 0;
                if (SUCCEEDED(client->GetCurrentPadding(&padding)) && bufferFrames > padding)
                {
                    const UINT32 toWrite = bufferFrames - padding;
                    BYTE *data = nullptr;
                    if (SUCCEEDED(render->GetBuffer(toWrite, &data)) && data != nullptr)
                    {
                        writeSineToBuffer(data, toWrite, channels, sampleFmt, phase, phaseInc);
                        stats.writtenFrames += toWrite;
                        render->ReleaseBuffer(toWrite, 0);
                    }
                }
                std::this_thread::sleep_for(std::chrono::milliseconds(10));
            }

            int got = 0;
            while ((got = bridge.readStereo(readL.data(), readR.data(), 512)) > 0)
            {
                for (int i = 0; i < got; ++i)
                {
                    if (totalFrames + static_cast<uint64_t>(i) >= warmupFrames)
                    {
                        const float val = readL[static_cast<std::size_t>(i)];
                        if (!std::isfinite(val))
                        {
                            stats.finite = false;
                        }
                        else
                        {
                            sumSq += static_cast<double>(val) * static_cast<double>(val);
                            stats.peak = std::max(stats.peak, std::fabs(static_cast<double>(val)));
                            ++measuredSamples;
                        }
                    }
                }
                totalFrames += static_cast<uint64_t>(got);
            }
        }

        client->Stop();
        render->Release();
        if (hEvent) CloseHandle(hEvent);
        if (allocatedMixFmt) CoTaskMemFree(activeFmt);
        client->Release();

        stats.frames = totalFrames;
        stats.rms = measuredSamples > 0 ? std::sqrt(sumSq / static_cast<double>(measuredSamples)) : 0.0;
        stats.ok = stats.finite && stats.rms > kMinRmsThreshold;
        if (!stats.ok && stats.error.empty())
        {
            stats.error = "Render RMS too low or non-finite (rms=" + std::to_string(stats.rms) + ").";
        }
        return stats;
    }
} // namespace

int main(int argc, char **argv)
{
    bool listOnly = false;
    bool exclusive = false;
    std::string outputFile;
    for (int i = 1; i < argc; ++i)
    {
        const std::string arg = argv[i];
        if (arg == "--list-only")
        {
            listOnly = true;
        }
        else if (arg == "--exclusive")
        {
            exclusive = true;
        }
        else if (arg == "--output-file" && i + 1 < argc)
        {
            outputFile = argv[++i];
        }
    }

    auto emitJson = [&](const std::string &json) {
        if (!outputFile.empty())
        {
            std::ofstream ofs(outputFile, std::ios::binary | std::ios::trunc);
            if (ofs)
            {
                ofs << json << "\n";
            }
        }
        std::cout << json << std::endl;
    };

    DWORD sessionId = 0;
    ProcessIdToSessionId(GetCurrentProcessId(), &sessionId);

    HRESULT hr = CoInitializeEx(nullptr, COINIT_MULTITHREADED);
    if (FAILED(hr))
    {
        std::cout << R"({"ok":false,"error":"CoInitializeEx failed"})" << std::endl;
        return 1;
    }

    IMMDeviceEnumerator *enumerator = nullptr;
    hr = CoCreateInstance(
        __uuidof(MMDeviceEnumerator),
        nullptr,
        CLSCTX_ALL,
        __uuidof(IMMDeviceEnumerator),
        reinterpret_cast<void **>(&enumerator));
    if (FAILED(hr) || !enumerator)
    {
        CoUninitialize();
        std::cout << R"({"ok":false,"error":"Failed to create MMDeviceEnumerator"})" << std::endl;
        return 1;
    }

    if (listOnly)
    {
        auto allCaptures = enumerateEndpoints(enumerator, eCapture, "capture", DEVICE_STATEMASK_ALL);
        auto allRenders = enumerateEndpoints(enumerator, eRender, "render", DEVICE_STATEMASK_ALL);
        std::ostringstream oss;
        oss << R"({"ok":true,"capture":[)";
        for (std::size_t i = 0; i < allCaptures.size(); ++i)
        {
            if (i > 0) oss << ",";
            oss << R"({"name":")" << escapeJson(allCaptures[i].name)
                << R"(","state":)" << allCaptures[i].state << "}";
        }
        oss << R"(],"render":[)";
        for (std::size_t i = 0; i < allRenders.size(); ++i)
        {
            if (i > 0) oss << ",";
            oss << R"({"name":")" << escapeJson(allRenders[i].name)
                << R"(","state":)" << allRenders[i].state << "}";
        }
        oss << "]}";
        std::cout << oss.str() << std::endl;
        releaseEndpoints(allCaptures);
        releaseEndpoints(allRenders);
        enumerator->Release();
        CoUninitialize();
        return 0;
    }

    auto captures = enumerateEndpoints(enumerator, eCapture, "capture");
    auto renders = enumerateEndpoints(enumerator, eRender, "render");

    const char *requiredCapture[] = {"Ducks Microphone", "Ducks Stream"};
    const char *requiredRender[] = {"Ducks Game", "Ducks Chat", "Ducks Media"};
    std::vector<std::string> found;
    std::vector<std::string> missing;

    for (const char *name : requiredCapture)
    {
        if (findEndpoint(captures, name)) found.push_back(name);
        else missing.push_back(name);
    }
    for (const char *name : requiredRender)
    {
        if (findEndpoint(renders, name)) found.push_back(name);
        else missing.push_back(name);
    }

    SignalStats capStats;
    SignalStats renStats;
    bool allOk = missing.empty();
    if (allOk)
    {
        capStats = testCaptureRoundTrip(findEndpoint(captures, "Ducks Microphone"), exclusive);
        renStats = testRenderRoundTrip(findEndpoint(renders, "Ducks Media"), exclusive);
        allOk = capStats.ok && renStats.ok;
    }

    std::ostringstream oss;
    oss << "{"
        << "\"ok\":" << (allOk ? "true" : "false") << ","
        << "\"mode\":\"" << (exclusive ? "exclusive" : "shared") << "\","
        << "\"sessionId\":" << sessionId << ","
        << "\"endpointsFound\":[";
    for (std::size_t i = 0; i < found.size(); ++i)
    {
        if (i > 0) oss << ",";
        oss << "\"" << escapeJson(found[i]) << "\"";
    }
    oss << "],\"missingEndpoints\":[";
    for (std::size_t i = 0; i < missing.size(); ++i)
    {
        if (i > 0) oss << ",";
        oss << "\"" << escapeJson(missing[i]) << "\"";
    }
    oss << "],"
        << "\"captureRms\":" << capStats.rms << ","
        << "\"capturePeak\":" << capStats.peak << ","
        << "\"captureFrames\":" << capStats.frames << ","
        << "\"captureSilentFrames\":" << capStats.silentFrames << ","
        << "\"captureWrittenFrames\":" << capStats.writtenFrames << ","
        << "\"captureUsingShm\":" << (capStats.usingShm ? "true" : "false") << ","
        << "\"captureMixRate\":" << capStats.mixRate << ","
        << "\"captureMixBits\":" << capStats.mixBits << ","
        << "\"captureMixCh\":" << capStats.mixCh << ","
        << "\"capWasMuted\":" << (capStats.wasMuted ? "true" : "false") << ","
        << "\"capVol\":" << capStats.volBefore << ","
        << "\"renderRms\":" << renStats.rms << ","
        << "\"renderPeak\":" << renStats.peak << ","
        << "\"renderFrames\":" << renStats.frames << ","
        << "\"renderWrittenFrames\":" << renStats.writtenFrames << ","
        << "\"renderUsingShm\":" << (renStats.usingShm ? "true" : "false") << ","
        << "\"renderMixRate\":" << renStats.mixRate << ","
        << "\"renderMixBits\":" << renStats.mixBits << ","
        << "\"renderMixCh\":" << renStats.mixCh << ","
        << "\"renWasMuted\":" << (renStats.wasMuted ? "true" : "false") << ","
        << "\"renVol\":" << renStats.volBefore;
    if (!capStats.error.empty() || !renStats.error.empty())
    {
        oss << ",\"error\":\"" << escapeJson(capStats.error.empty() ? renStats.error : capStats.error) << "\"";
    }
    oss << "}";
    emitJson(oss.str());

    releaseEndpoints(captures);
    releaseEndpoints(renders);
    enumerator->Release();
    CoUninitialize();
    return allOk ? 0 : 1;
}

#endif
