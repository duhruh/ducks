#pragma once

#include <array>
#include <complex>
#include <cstdint>
#include <memory>
#include <mutex>
#include <vector>

#include "audio/native/grpc_audio_streamable.h"
#include "audio/native/grpc_audio_streamer.h"
#include "audio/native/spsc_ring_buffer.h"

namespace ducks::native
{
    class SpectrumAnalyserSlicer final : public ducks::GrpcAudioStreamable
    {
    public:
        enum
        {
            fftOrder = 11,
            fftSize = 1 << fftOrder,    // 2048
            hopSize = fftSize / 2,      // 1024
            scopeSize = fftSize / 2,    // 1024 (matches v0.7.0 GrpcSpectrumAnalyserStreamer)
            fifoCapacity = fftSize * 4  // 8192 (power of 2)
        };

        static constexpr float kMinDb = -72.0f;
        static constexpr float kMaxDb = 0.0f;

        SpectrumAnalyserSlicer();
        ~SpectrumAnalyserSlicer() override;

        SpectrumAnalyserSlicer(const SpectrumAnalyserSlicer &) = delete;
        SpectrumAnalyserSlicer &operator=(const SpectrumAnalyserSlicer &) = delete;

        void pushNextSampleIntoFifo(float sample) noexcept;

        // Processes one available FFT frame if enough samples are queued and streams to active streamer.
        // Returns true if a frame was processed.
        bool processAvailableFrames();

        // Compatibility shim matching v0.7.0 TimeSliceClient::useTimeSlice() (returns 5 ms poll interval).
        int useTimeSlice();

        void drawNextFrameOfSpectrum();

        void addStreamer(std::unique_ptr<ducks::GrpcAudioStreamer> s) override;
        uint64_t addStreamerWithToken(std::unique_ptr<ducks::GrpcAudioStreamer> s);
        void removeStreamer(uint64_t token);
        void removeAllStreamers() override;

        [[nodiscard]] std::array<float, scopeSize> getScopeData() const;

    private:
        std::array<float, fftSize> hannWindow_{};
        SpscRingBuffer<float, fifoCapacity> fifo_{};
        std::array<float, fftSize> analysisWindow_{};
        bool hasInitialFrame_ = false;
        std::array<float, fftSize> fftInput_{};
        std::array<std::complex<float>, fftSize / 2 + 1> fftOutput_{};
        std::array<float, scopeSize> scopeData_{};

        struct StreamerEntry
        {
            uint64_t token = 0;
            std::unique_ptr<ducks::GrpcAudioStreamer> streamer;
        };

        mutable std::mutex scopeMutex_;
        std::mutex streamerMutex_;
        uint64_t nextStreamerToken_ = 1;
        std::vector<StreamerEntry> streamers_;
    };
} // namespace ducks::native
