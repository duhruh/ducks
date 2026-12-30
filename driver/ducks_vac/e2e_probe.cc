#include <algorithm>
#include <chrono>
#include <cmath>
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
#include <initguid.h>
#include <mmdeviceapi.h>
#include <propsys.h>
#include <functiondiscoverykeys_devpkey.h>

#include "audio/ducks/mixer/virtual_driver_bridge.h"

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

    std::vector<EndpointEntry> enumerateEndpoints(IMMDeviceEnumerator *enumerator, EDataFlow flow, const char *dirLabel)
    {
        std::vector<EndpointEntry> out;
        IMMDeviceCollection *coll = nullptr;
        if (FAILED(enumerator->EnumAudioEndpoints(flow, DEVICE_STATE_ACTIVE, &coll)) || !coll)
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
                out.push_back(EndpointEntry{getFriendlyName(dev), dirLabel, dev});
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
        std::string error;
    };

    SignalStats testCaptureRoundTrip(IMMDevice *micDevice)
    {
        SignalStats stats;
        ducks::VirtualDriverBridge bridge;
        if (!bridge.openOrCreate("Mic"))
        {
            stats.error = "Failed to open VirtualDriverBridge('Mic').";
            return stats;
        }

        IAudioClient *client = nullptr;
        HRESULT hr = micDevice->Activate(__uuidof(IAudioClient), CLSCTX_ALL, nullptr, reinterpret_cast<void **>(&client));
        if (FAILED(hr) || !client)
        {
            stats.error = "Activate(IAudioClient) failed on Ducks Microphone.";
            return stats;
        }

        WAVEFORMATEX *mixFmt = nullptr;
        hr = client->GetMixFormat(&mixFmt);
        if (FAILED(hr) || !mixFmt)
        {
            client->Release();
            stats.error = "GetMixFormat failed on Ducks Microphone.";
            return stats;
        }

        const REFERENCE_TIME bufferDuration = 1000000; // 100 ms
        hr = client->Initialize(AUDCLNT_SHAREMODE_SHARED, 0, bufferDuration, 0, mixFmt, nullptr);
        if (FAILED(hr))
        {
            CoTaskMemFree(mixFmt);
            client->Release();
            stats.error = "IAudioClient::Initialize failed on Ducks Microphone (hr=" + std::to_string(hr) + ").";
            return stats;
        }

        IAudioCaptureClient *capture = nullptr;
        hr = client->GetService(__uuidof(IAudioCaptureClient), reinterpret_cast<void **>(&capture));
        if (FAILED(hr) || !capture)
        {
            CoTaskMemFree(mixFmt);
            client->Release();
            stats.error = "GetService(IAudioCaptureClient) failed.";
            return stats;
        }

        const int channels = mixFmt->nChannels;
        const bool isFloat = (mixFmt->wFormatTag == WAVE_FORMAT_IEEE_FLOAT) ||
                             (mixFmt->wFormatTag == WAVE_FORMAT_EXTENSIBLE && mixFmt->wBitsPerSample == 32);

        hr = client->Start();
        if (FAILED(hr))
        {
            capture->Release();
            CoTaskMemFree(mixFmt);
            client->Release();
            stats.error = "IAudioClient::Start failed on Ducks Microphone.";
            return stats;
        }

        double phase = 0.0;
        const double phaseInc = 2.0 * kPi * 440.0 / 48000.0;
        std::vector<float> left(480), right(480);

        double sumSq = 0.0;
        uint64_t measuredSamples = 0;
        uint64_t totalFrames = 0;
        const uint64_t warmupFrames = 7200; // 150 ms

        for (int tick = 0; tick < 60; ++tick)
        {
            for (int i = 0; i < 480; ++i)
            {
                const float s = static_cast<float>(0.5 * std::sin(phase));
                left[static_cast<std::size_t>(i)] = s;
                right[static_cast<std::size_t>(i)] = s;
                phase += phaseInc;
            }
            bridge.writeStereo(left.data(), right.data(), 480);
            std::this_thread::sleep_for(std::chrono::milliseconds(10));

            UINT32 packetLength = 0;
            while (SUCCEEDED(capture->GetNextPacketSize(&packetLength)) && packetLength > 0)
            {
                BYTE *data = nullptr;
                UINT32 framesAvail = 0;
                DWORD flags = 0;
                if (SUCCEEDED(capture->GetBuffer(&data, &framesAvail, &flags, nullptr, nullptr)))
                {
                    if ((flags & AUDCLNT_BUFFERFLAGS_SILENT) == 0 && data != nullptr && isFloat && channels > 0)
                    {
                        const auto *samples = reinterpret_cast<const float *>(data);
                        for (UINT32 f = 0; f < framesAvail; ++f)
                        {
                            if (totalFrames + f >= warmupFrames)
                            {
                                const float val = samples[f * static_cast<UINT32>(channels)];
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
                    capture->ReleaseBuffer(framesAvail);
                }
                else
                {
                    break;
                }
            }
        }

        client->Stop();
        capture->Release();
        CoTaskMemFree(mixFmt);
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

    SignalStats testRenderRoundTrip(IMMDevice *mediaDevice)
    {
        SignalStats stats;
        ducks::VirtualDriverBridge bridge;
        if (!bridge.openOrCreate("Media"))
        {
            stats.error = "Failed to open VirtualDriverBridge('Media').";
            return stats;
        }

        IAudioClient *client = nullptr;
        HRESULT hr = mediaDevice->Activate(__uuidof(IAudioClient), CLSCTX_ALL, nullptr, reinterpret_cast<void **>(&client));
        if (FAILED(hr) || !client)
        {
            stats.error = "Activate(IAudioClient) failed on Ducks Media.";
            return stats;
        }

        WAVEFORMATEX *mixFmt = nullptr;
        hr = client->GetMixFormat(&mixFmt);
        if (FAILED(hr) || !mixFmt)
        {
            client->Release();
            stats.error = "GetMixFormat failed on Ducks Media.";
            return stats;
        }

        const REFERENCE_TIME bufferDuration = 1000000; // 100 ms
        hr = client->Initialize(AUDCLNT_SHAREMODE_SHARED, 0, bufferDuration, 0, mixFmt, nullptr);
        if (FAILED(hr))
        {
            CoTaskMemFree(mixFmt);
            client->Release();
            stats.error = "IAudioClient::Initialize failed on Ducks Media (hr=" + std::to_string(hr) + ").";
            return stats;
        }

        UINT32 bufferFrames = 0;
        client->GetBufferSize(&bufferFrames);

        IAudioRenderClient *render = nullptr;
        hr = client->GetService(__uuidof(IAudioRenderClient), reinterpret_cast<void **>(&render));
        if (FAILED(hr) || !render)
        {
            CoTaskMemFree(mixFmt);
            client->Release();
            stats.error = "GetService(IAudioRenderClient) failed.";
            return stats;
        }

        const int channels = mixFmt->nChannels;
        const bool isFloat = (mixFmt->wFormatTag == WAVE_FORMAT_IEEE_FLOAT) ||
                             (mixFmt->wFormatTag == WAVE_FORMAT_EXTENSIBLE && mixFmt->wBitsPerSample == 32);

        hr = client->Start();
        if (FAILED(hr))
        {
            render->Release();
            CoTaskMemFree(mixFmt);
            client->Release();
            stats.error = "IAudioClient::Start failed on Ducks Media.";
            return stats;
        }

        double phase = 0.0;
        const double phaseInc = 2.0 * kPi * 880.0 / 48000.0;
        std::vector<float> readL(2048), readR(2048);

        double sumSq = 0.0;
        uint64_t measuredSamples = 0;
        uint64_t totalFrames = 0;
        const uint64_t warmupFrames = 7200; // 150 ms

        for (int tick = 0; tick < 60; ++tick)
        {
            UINT32 padding = 0;
            if (SUCCEEDED(client->GetCurrentPadding(&padding)) && bufferFrames > padding)
            {
                const UINT32 toWrite = bufferFrames - padding;
                BYTE *data = nullptr;
                if (SUCCEEDED(render->GetBuffer(toWrite, &data)) && data != nullptr)
                {
                    if (isFloat)
                    {
                        auto *out = reinterpret_cast<float *>(data);
                        for (UINT32 f = 0; f < toWrite; ++f)
                        {
                            const float s = static_cast<float>(0.5 * std::sin(phase));
                            for (int c = 0; c < channels; ++c)
                            {
                                out[f * static_cast<UINT32>(channels) + static_cast<UINT32>(c)] = s;
                            }
                            phase += phaseInc;
                        }
                    }
                    render->ReleaseBuffer(toWrite, 0);
                }
            }

            std::this_thread::sleep_for(std::chrono::milliseconds(10));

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
        CoTaskMemFree(mixFmt);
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
    for (int i = 1; i < argc; ++i)
    {
        if (std::string(argv[i]) == "--list-only")
        {
            listOnly = true;
        }
    }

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

    auto captures = enumerateEndpoints(enumerator, eCapture, "capture");
    auto renders = enumerateEndpoints(enumerator, eRender, "render");

    if (listOnly)
    {
        std::ostringstream oss;
        oss << R"({"ok":true,"capture":[)";
        for (std::size_t i = 0; i < captures.size(); ++i)
        {
            if (i > 0) oss << ",";
            oss << "\"" << escapeJson(captures[i].name) << "\"";
        }
        oss << R"(],"render":[)";
        for (std::size_t i = 0; i < renders.size(); ++i)
        {
            if (i > 0) oss << ",";
            oss << "\"" << escapeJson(renders[i].name) << "\"";
        }
        oss << "]}";
        std::cout << oss.str() << std::endl;
        releaseEndpoints(captures);
        releaseEndpoints(renders);
        enumerator->Release();
        CoUninitialize();
        return 0;
    }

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
        capStats = testCaptureRoundTrip(findEndpoint(captures, "Ducks Microphone"));
        renStats = testRenderRoundTrip(findEndpoint(renders, "Ducks Media"));
        allOk = capStats.ok && renStats.ok;
    }

    std::ostringstream oss;
    oss << "{"
        << "\"ok\":" << (allOk ? "true" : "false") << ","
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
        << "\"renderRms\":" << renStats.rms << ","
        << "\"renderPeak\":" << renStats.peak << ","
        << "\"renderFrames\":" << renStats.frames;
    if (!capStats.error.empty() || !renStats.error.empty())
    {
        oss << ",\"error\":\"" << escapeJson(capStats.error.empty() ? renStats.error : capStats.error) << "\"";
    }
    oss << "}";
    std::cout << oss.str() << std::endl;

    releaseEndpoints(captures);
    releaseEndpoints(renders);
    enumerator->Release();
    CoUninitialize();
    return allOk ? 0 : 1;
}

#endif
