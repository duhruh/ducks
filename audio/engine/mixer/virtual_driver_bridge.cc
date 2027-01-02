#include "virtual_driver_bridge.h"

#ifdef _WIN32
#ifndef WIN32_LEAN_AND_MEAN
#define WIN32_LEAN_AND_MEAN
#endif
#ifndef NOMINMAX
#define NOMINMAX
#endif
#include <windows.h>
#endif

#include <algorithm>
#include <cctype>
#include <cstring>
#include <unordered_set>

#include "spdlog/spdlog.h"

namespace ducks
{
    namespace
    {
        std::string toLowerAscii(std::string_view s)
        {
            std::string out(s);
            std::transform(out.begin(), out.end(), out.begin(), [](unsigned char c) {
                return static_cast<char>(std::tolower(c));
            });
            return out;
        }

#ifdef _WIN32
        std::wstring utf8ToWide(std::string_view s)
        {
            if (s.empty())
            {
                return {};
            }
            const int len = MultiByteToWideChar(
                CP_UTF8, 0, s.data(), static_cast<int>(s.size()), nullptr, 0);
            if (len <= 0)
            {
                return {};
            }
            std::wstring out(static_cast<std::size_t>(len), L'\0');
            MultiByteToWideChar(
                CP_UTF8, 0, s.data(), static_cast<int>(s.size()), out.data(), len);
            return out;
        }
#endif
    } // namespace

    VirtualDriverBridge::~VirtualDriverBridge()
    {
        close();
    }

    void VirtualDriverBridge::initHeader() noexcept
    {
        if (header_ == nullptr || samples_ == nullptr)
        {
            return;
        }
        header_->magic = kDucksVacMagic;
        header_->version = kDucksVacVersion;
        header_->sampleRate = kDucksVacSampleRate;
        header_->channels = kDucksVacChannels;
        header_->capacityFrames = kDucksVacCapacityFrames;
        header_->reserved = 0;
        header_->writeFrame.store(0, std::memory_order_relaxed);
        header_->readFrame.store(0, std::memory_order_relaxed);
        std::memset(samples_, 0, kSampleCount * sizeof(float));
    }

    bool VirtualDriverBridge::openOrCreate(std::string_view endpointName)
    {
        close();
        if (endpointName.empty())
        {
            return false;
        }

#ifdef _WIN32
        const std::string fullName = std::string(kSharedMemoryPrefix) + std::string(endpointName);
        const std::wstring wideName = utf8ToWide(fullName);
        if (!wideName.empty())
        {
            const std::wstring localName = utf8ToWide("Local\\DucksVac_" + std::string(endpointName));
            // 1. Prefer opening an existing kernel-created Global\DucksVac_* section (non-admin friendly).
            HANDLE hMap = OpenFileMappingW(FILE_MAP_READ | FILE_MAP_WRITE, FALSE, wideName.c_str());
            bool alreadyExists = (hMap != nullptr);
            // 2. Otherwise try creating Global\DucksVac_* (works when elevated or in services).
            if (hMap == nullptr)
            {
                hMap = CreateFileMappingW(
                    INVALID_HANDLE_VALUE,
                    nullptr,
                    PAGE_READWRITE,
                    0,
                    static_cast<DWORD>(kTotalBytes),
                    wideName.c_str());
                alreadyExists = (hMap != nullptr && GetLastError() == ERROR_ALREADY_EXISTS);
            }
            // 3. Fall back to Local\DucksVac_* when non-elevated without SeCreateGlobalPrivilege.
            if (hMap == nullptr && !localName.empty())
            {
                hMap = CreateFileMappingW(
                    INVALID_HANDLE_VALUE,
                    nullptr,
                    PAGE_READWRITE,
                    0,
                    static_cast<DWORD>(kTotalBytes),
                    localName.c_str());
                alreadyExists = (hMap != nullptr && GetLastError() == ERROR_ALREADY_EXISTS);
            }
            if (hMap != nullptr)
            {
                void *view = MapViewOfFile(hMap, FILE_MAP_ALL_ACCESS, 0, 0, kTotalBytes);
                if (view != nullptr)
                {
                    mappingHandle_ = hMap;
                    mappedView_ = view;
                    auto *bytes = static_cast<uint8_t *>(view);
                    header_ = reinterpret_cast<DucksVacSharedHeader *>(bytes);
                    samples_ = reinterpret_cast<float *>(bytes + sizeof(DucksVacSharedHeader));
                    if (!alreadyExists ||
                        header_->magic != kDucksVacMagic ||
                        header_->version != kDucksVacVersion ||
                        header_->capacityFrames != kDucksVacCapacityFrames ||
                        header_->channels != kDucksVacChannels)
                    {
                        initHeader();
                    }
                    open_ = true;
                    usingSharedMemory_ = true;
                    return true;
                }
                CloseHandle(hMap);
            }
            spdlog::debug("VirtualDriverBridge: falling back to in-memory ring for '{}' (err={})",
                          fullName, GetLastError());
        }
#endif

        fallbackBuffer_.assign(kTotalBytes, 0);
        header_ = reinterpret_cast<DucksVacSharedHeader *>(fallbackBuffer_.data());
        samples_ = reinterpret_cast<float *>(fallbackBuffer_.data() + sizeof(DucksVacSharedHeader));
        initHeader();
        open_ = true;
        usingSharedMemory_ = false;
        return true;
    }

    int VirtualDriverBridge::writeStereo(const float *left, const float *right, int numFrames) noexcept
    {
        if (!open_ || header_ == nullptr || samples_ == nullptr || left == nullptr || numFrames <= 0)
        {
            return 0;
        }

        const uint64_t cap = header_->capacityFrames;
        if (cap == 0)
        {
            return 0;
        }
        const uint64_t r = header_->readFrame.load(std::memory_order_acquire);
        const uint64_t w = header_->writeFrame.load(std::memory_order_relaxed);
        const uint64_t used = w - r;
        if (used >= cap)
        {
            return 0;
        }

        const uint64_t freeFrames = cap - used;
        const uint64_t toWrite = std::min(static_cast<uint64_t>(numFrames), freeFrames);
        for (uint64_t i = 0; i < toWrite; ++i)
        {
            const std::size_t idx = static_cast<std::size_t>((w + i) % cap) * kDucksVacChannels;
            samples_[idx] = left[i];
            samples_[idx + 1] = right != nullptr ? right[i] : left[i];
        }
        header_->writeFrame.store(w + toWrite, std::memory_order_release);
        return static_cast<int>(toWrite);
    }

    int VirtualDriverBridge::readStereo(float *left, float *right, int numFrames) noexcept
    {
        if (!open_ || header_ == nullptr || samples_ == nullptr || left == nullptr || numFrames <= 0)
        {
            return 0;
        }

        const uint64_t cap = header_->capacityFrames;
        if (cap == 0)
        {
            return 0;
        }
        const uint64_t w = header_->writeFrame.load(std::memory_order_acquire);
        const uint64_t r = header_->readFrame.load(std::memory_order_relaxed);
        const uint64_t avail = w - r;
        const uint64_t toRead = std::min(static_cast<uint64_t>(numFrames), avail);

        for (uint64_t i = 0; i < toRead; ++i)
        {
            const std::size_t idx = static_cast<std::size_t>((r + i) % cap) * kDucksVacChannels;
            left[i] = samples_[idx];
            if (right != nullptr)
            {
                right[i] = samples_[idx + 1];
            }
        }
        header_->readFrame.store(r + toRead, std::memory_order_release);
        return static_cast<int>(toRead);
    }

    void VirtualDriverBridge::close()
    {
#ifdef _WIN32
        if (mappedView_ != nullptr)
        {
            UnmapViewOfFile(mappedView_);
            mappedView_ = nullptr;
        }
        if (mappingHandle_ != nullptr)
        {
            CloseHandle(static_cast<HANDLE>(mappingHandle_));
            mappingHandle_ = nullptr;
        }
#endif
        fallbackBuffer_.clear();
        header_ = nullptr;
        samples_ = nullptr;
        open_ = false;
        usingSharedMemory_ = false;
    }

    const std::vector<VirtualEndpointInfo> &VirtualDriverBridge::endpoints()
    {
        static const std::vector<VirtualEndpointInfo> kEndpoints = {
            {"Ducks Microphone", "Mic", VirtualEndpointDirection::Capture},
            {"Ducks Game", "Game", VirtualEndpointDirection::Render},
            {"Ducks Chat", "Chat", VirtualEndpointDirection::Render},
            {"Ducks Media", "Media", VirtualEndpointDirection::Render},
            {"Ducks Stream", "Stream", VirtualEndpointDirection::Capture},
        };
        return kEndpoints;
    }

    const VirtualEndpointInfo *VirtualDriverBridge::findEndpointByName(std::string_view name)
    {
        const std::string lower = toLowerAscii(name);
        for (const auto &ep : endpoints())
        {
            if (lower == toLowerAscii(ep.friendlyName) || lower == toLowerAscii(ep.shmSuffix))
            {
                return &ep;
            }
        }
        return nullptr;
    }

    VirtualDriverDetection VirtualDriverBridge::detectVirtualDevices(
        const std::vector<std::string> &deviceNames)
    {
        VirtualDriverDetection result;
        result.sharedMemoryPrefix = kSharedMemoryPrefix;

        std::unordered_set<std::string> seen;
        for (const auto &name : deviceNames)
        {
            const std::string lower = toLowerAscii(name);
            if (lower.find("ducks microphone") != std::string::npos ||
                lower.find("ducks stream") != std::string::npos ||
                lower.find("ducks game") != std::string::npos ||
                lower.find("ducks chat") != std::string::npos ||
                lower.find("ducks media") != std::string::npos ||
                lower.find("ducks virtual") != std::string::npos)
            {
                result.driverInstalled = true;
            }

            if (lower.find("ducks") != std::string::npos ||
                lower.find("vb-audio") != std::string::npos ||
                lower.find("cable") != std::string::npos ||
                lower.find("voicemeeter") != std::string::npos)
            {
                if (seen.insert(lower).second)
                {
                    result.detectedVirtualDevices.push_back(name);
                }
            }
        }

        return result;
    }
} // namespace ducks
