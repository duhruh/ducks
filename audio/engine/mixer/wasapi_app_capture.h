#pragma once

#include <atomic>
#include <cstdint>
#include <memory>
#include <string>
#include <thread>
#include <vector>

#include "stereo_ring_buffer.h"

namespace ducks
{
    struct AudioAppInfo
    {
        uint32_t pid = 0;
        std::string processName;
        std::string displayName;
        std::string currentOutputDevice;
        std::string persistedOutputDevice;
    };

    // Lists running Windows applications with active render audio sessions.
    // Returns an empty list on non-Windows platforms.
    [[nodiscard]] std::vector<AudioAppInfo> listRunningAudioApps();

    // Captures audio produced by a single target Windows process tree using
    // WASAPI process loopback (Windows 10 20348+ / Windows 11).
    class WasapiAppCapture final
    {
    public:
        WasapiAppCapture() = default;
        ~WasapiAppCapture();

        WasapiAppCapture(const WasapiAppCapture &) = delete;
        WasapiAppCapture &operator=(const WasapiAppCapture &) = delete;
        WasapiAppCapture(WasapiAppCapture &&) = delete;
        WasapiAppCapture &operator=(WasapiAppCapture &&) = delete;

        bool start(uint32_t targetPid,
                   double targetSampleRate,
                   std::shared_ptr<StereoRingBuffer> ringBuffer,
                   std::string *errorOut = nullptr);
        void stop();

        [[nodiscard]] bool isRunning() const noexcept { return running_.load(std::memory_order_acquire); }
        [[nodiscard]] uint32_t targetPid() const noexcept { return targetPid_; }

    private:
        std::atomic<bool> stopRequested_{false};
        std::atomic<bool> running_{false};
        uint32_t targetPid_ = 0;
        std::thread worker_;
    };
} // namespace ducks
