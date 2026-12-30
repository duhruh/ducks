#pragma once

#include <atomic>
#include <cstdint>
#include <functional>
#include <memory>
#include <mutex>
#include <string>
#include <string_view>
#include <thread>
#include <vector>

#include <juce_audio_processors/juce_audio_processors.h>

#include "audio/proto/v1/audio/audio.pb.h"
#include "device_endpoint.h"
#include "soundboard_player.h"
#include "stereo_ring_buffer.h"
#include "virtual_driver_bridge.h"
#include "wasapi_app_capture.h"

namespace ducks
{
    class MixerEngine final
    {
    public:
        static constexpr double kMixerSampleRate = 48000.0;
        static constexpr int kMixerBlockSize = 256;
        static constexpr std::size_t kMaxStrips = 8;
        static constexpr std::size_t kMaxBuses = 4;

        using GraphFactory = std::function<std::unique_ptr<juce::AudioProcessorGraph>(
            std::string_view graphId,
            double sampleRate,
            int blockSize)>;
        using SpectrumCallback = std::function<void(const float *left, const float *right, int numFrames)>;

        MixerEngine() = default;
        ~MixerEngine();

        MixerEngine(const MixerEngine &) = delete;
        MixerEngine &operator=(const MixerEngine &) = delete;

        void setGraphFactory(GraphFactory factory);
        void setSpectrumCallback(SpectrumCallback cb);
        void setOpenEndpoints(bool openEndpoints) noexcept;
        void setAllowVirtualBridges(bool allow) noexcept;

        bool playSoundboardClip(std::string_view clipId,
                                std::string_view filePath,
                                float volume,
                                std::string *errorOut = nullptr);
        void playSoundboardTestBuffer(std::string_view clipId,
                                      const float *left,
                                      const float *right,
                                      int numFrames,
                                      float volume);
        void stopSoundboardClips(std::string_view clipId = {});
        [[nodiscard]] SoundboardPlayer &soundboardPlayer() noexcept { return soundboardPlayer_; }
        [[nodiscard]] const SoundboardPlayer &soundboardPlayer() const noexcept { return soundboardPlayer_; }

        bool applyState(const audio::proto::v1::audio::MixerState &state, std::string *errorOut = nullptr);
        [[nodiscard]] audio::proto::v1::audio::MixerState getState() const;
        [[nodiscard]] audio::proto::v1::audio::MixerMetersResponse getMeters() const;

        // Live parameter sync for any strip using `graphId`.
        void syncGraphNodeParam(std::string_view graphId,
                                std::string_view nodeId,
                                std::string_view paramName,
                                float value);

        // Rebuilds strip FX graphs that reference `graphId` (e.g. after CreateGraph updates it).
        void rebuildGraphUsers(std::string_view graphId);

        // Processes one block of audio across all strips and buses.
        void renderBlock(int numFrames = kMixerBlockSize);

        void shutdown();

        // Unit test helpers (work when setOpenEndpoints(false)).
        bool pushTestInput(std::string_view stripId, const float *left, const float *right, int numFrames);
        int popTestBusOutput(std::string_view busId, float *left, float *right, int numFrames);

    private:
        struct StripRuntime
        {
            audio::proto::v1::audio::MixerStripConfig config;
            std::shared_ptr<StereoRingBuffer> inputRing = std::make_shared<StereoRingBuffer>();
            std::unique_ptr<DeviceInputEndpoint> deviceInput;
            std::unique_ptr<WasapiAppCapture> appCapture;
            std::unique_ptr<VirtualDriverBridge> virtualInput;
            std::unique_ptr<juce::AudioProcessorGraph> fxGraph;

            std::atomic<float> gainLinear{1.0f};
            std::atomic<bool> muted{false};
            std::atomic<bool> solo{false};
            std::atomic<bool> mono{false};
            std::atomic<bool> fxBypass{false};
            std::atomic<uint32_t> routeMask{0}; // bit i corresponds to buses_[i]
            std::atomic<float> peakLeftDb{-100.0f};
            std::atomic<float> peakRightDb{-100.0f};
            std::atomic<bool> active{false};
        };

        struct BusRuntime
        {
            audio::proto::v1::audio::MixerBusConfig config;
            std::shared_ptr<StereoRingBuffer> outputRing = std::make_shared<StereoRingBuffer>();
            std::unique_ptr<DeviceOutputEndpoint> deviceOutput;
            std::unique_ptr<VirtualDriverBridge> virtualOutput;

            std::atomic<float> gainLinear{1.0f};
            std::atomic<bool> muted{false};
            std::atomic<float> peakLeftDb{-100.0f};
            std::atomic<float> peakRightDb{-100.0f};
            std::atomic<bool> active{false};
        };

        static float dbToLinear(float db) noexcept;
        static float linearToDb(float linear) noexcept;
        static float softLimit(float sample) noexcept;
        uint32_t computeRouteMaskLocked(const audio::proto::v1::audio::MixerStripConfig &strip) const;
        void updateStripAtomicsLocked(StripRuntime &strip);
        void updateBusAtomics(BusRuntime &bus);
        void startThreadLocked();
        void stopThread();
        void reopenStripSourceLocked(StripRuntime &strip, std::string *errorOut);
        void reopenBusOutputLocked(BusRuntime &bus, std::string *errorOut);
        void rebuildStripGraphLocked(StripRuntime &strip);

        mutable std::mutex mutex_;
        GraphFactory graphFactory_;
        SpectrumCallback spectrumCallback_;
        SoundboardPlayer soundboardPlayer_;
        bool openEndpoints_ = true;
        bool allowVirtualBridges_ = false;
        bool enabled_ = false;

        std::vector<std::unique_ptr<StripRuntime>> strips_;
        std::vector<std::unique_ptr<BusRuntime>> buses_;

        std::vector<float> stripLeft_;
        std::vector<float> stripRight_;
        std::vector<std::vector<float>> busLeft_;
        std::vector<std::vector<float>> busRight_;
        juce::AudioBuffer<float> fxBuffer_{2, kMixerBlockSize};
        juce::MidiBuffer emptyMidi_;

        std::atomic<bool> threadStop_{false};
        std::thread mixerThread_;
    };
} // namespace ducks
