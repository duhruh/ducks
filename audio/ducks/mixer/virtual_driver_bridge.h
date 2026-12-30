#pragma once

#include <atomic>
#include <cstddef>
#include <cstdint>
#include <string>
#include <string_view>
#include <vector>

namespace ducks
{
    static constexpr uint32_t kDucksVacMagic = 0x4B435544u; // 'DUCK'
    static constexpr uint32_t kDucksVacVersion = 1;
    static constexpr uint32_t kDucksVacSampleRate = 48000;
    static constexpr uint32_t kDucksVacChannels = 2;
    static constexpr uint32_t kDucksVacCapacityFrames = 8192;
    static constexpr const char *kSharedMemoryPrefix = "Global\\DucksVac_";
    static constexpr const char *kVirtualDeviceType = "Ducks Virtual";

    enum class VirtualEndpointDirection
    {
        Capture, // Ducks -> OS Recording Device (e.g. Ducks Microphone, Ducks Stream)
        Render,  // OS Playback Device -> Ducks (e.g. Ducks Game, Ducks Chat, Ducks Media)
    };

    struct VirtualEndpointInfo
    {
        const char *friendlyName;
        const char *shmSuffix;
        VirtualEndpointDirection direction;
    };

    // Binary-compatible header matching driver/ducks_vac/shared_ring.h.
    // Followed immediately by kDucksVacCapacityFrames * kDucksVacChannels float32 samples.
    struct DucksVacSharedHeader
    {
        uint32_t magic;
        uint32_t version;
        uint32_t sampleRate;
        uint32_t channels;
        uint32_t capacityFrames;
        uint32_t reserved;
        std::atomic<uint64_t> writeFrame;
        std::atomic<uint64_t> readFrame;
    };

    static_assert(sizeof(DucksVacSharedHeader) == 40, "DucksVacSharedHeader must be 40 bytes");
    static_assert(std::atomic<uint64_t>::is_always_lock_free, "DucksVacSharedHeader atomics must be lock-free");

    struct VirtualDriverDetection
    {
        bool driverInstalled = false;
        std::vector<std::string> detectedVirtualDevices;
        std::string sharedMemoryPrefix;
    };

    class VirtualDriverBridge final
    {
    public:
        static constexpr std::size_t kSampleCount =
            static_cast<std::size_t>(kDucksVacCapacityFrames) * static_cast<std::size_t>(kDucksVacChannels);
        static constexpr std::size_t kTotalBytes =
            sizeof(DucksVacSharedHeader) + kSampleCount * sizeof(float);

        VirtualDriverBridge() = default;
        ~VirtualDriverBridge();

        VirtualDriverBridge(const VirtualDriverBridge &) = delete;
        VirtualDriverBridge &operator=(const VirtualDriverBridge &) = delete;

        bool openOrCreate(std::string_view endpointName);
        int writeStereo(const float *left, const float *right, int numFrames) noexcept;
        int readStereo(float *left, float *right, int numFrames) noexcept;
        void close();
        [[nodiscard]] bool isOpen() const noexcept { return open_; }
        [[nodiscard]] bool usingSharedMemory() const noexcept { return usingSharedMemory_; }

        [[nodiscard]] static const std::vector<VirtualEndpointInfo> &endpoints();
        [[nodiscard]] static const VirtualEndpointInfo *findEndpointByName(std::string_view name);

        [[nodiscard]] static VirtualDriverDetection detectVirtualDevices(
            const std::vector<std::string> &deviceNames);

    private:
        void initHeader() noexcept;

#ifdef _WIN32
        void *mappingHandle_ = nullptr;
        void *mappedView_ = nullptr;
#endif
        std::vector<uint8_t> fallbackBuffer_;
        DucksVacSharedHeader *header_ = nullptr;
        float *samples_ = nullptr;
        bool open_ = false;
        bool usingSharedMemory_ = false;
    };
} // namespace ducks
