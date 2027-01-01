#pragma once

#include <atomic>
#include <cstdint>
#include <functional>
#include <memory>
#include <mutex>
#include <optional>
#include <string>
#include <string_view>
#include <thread>
#include <unordered_map>
#include <vector>

#include "audio/native/mixer/stereo_ring_buffer.h"
#include "audio/native/mixer/wasapi_app_capture.h"
#include "audio/native/mixer/device_endpoint.h"
#include "audio/native/mixer/soundboard_player.h"
#include "audio/native/processor.h"
#include "audio/native/types.h"
#include "audio/proto/v1/audio/audio.pb.h"

namespace ducks::native
{
    class MixerEngine final
    {
    public:
        static constexpr double kMixerSampleRate = 48000.0;
        static constexpr int kMixerBlockSize = 256;
        static constexpr std::size_t kMaxStrips = 8;
        static constexpr std::size_t kMaxBuses = 4;

        using GraphFactory = std::function<std::unique_ptr<AudioProcessor>(
            std::string_view graphId,
            double sampleRate,
            int blockSize)>;
        using SpectrumCallback = std::function<void(const float *left, const float *right, int numFrames)>;

        MixerEngine();
        ~MixerEngine();

        MixerEngine(const MixerEngine &) = delete;
        MixerEngine &operator=(const MixerEngine &) = delete;

        void setGraphFactory(GraphFactory factory);
        void setSpectrumCallback(SpectrumCallback cb);
        // Selects which stream feeds the spectrum analyzer callback:
        // "" / "auto" (primary Mic strip post-FX -> B1 -> A1),
        // "strip:<stripId>", or "bus:<busId>".
        void setSpectrumTapSource(std::string sourceId);
        void setOpenEndpoints(bool openEndpoints) noexcept;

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

        // Lock-free fast path for gain/mute/solo/mono/fxBypass/routes updates.
        // Returns true if updated in-place without touching endpoints or blocking audio.
        bool tryFastUpdate(const audio::proto::v1::audio::MixerState &state);

        bool applyState(const audio::proto::v1::audio::MixerState &state, std::string *errorOut = nullptr);
        [[nodiscard]] audio::proto::v1::audio::MixerState getState() const;
        [[nodiscard]] audio::proto::v1::audio::MixerMetersResponse getMeters() const;
        [[nodiscard]] bool isEnabled() const;
        [[nodiscard]] std::size_t sharedAsioEndpointCount() const;
        [[nodiscard]] std::optional<CurrentDeviceInfo> activeMasterDeviceInfo() const;
        bool setPreferredAudioSetup(double sampleRate, int bufferSize, std::string *errorOut = nullptr);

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
        struct SpinLock
        {
            std::atomic_flag flag = ATOMIC_FLAG_INIT;

            void lock() noexcept
            {
                while (flag.test_and_set(std::memory_order_acquire))
                {
                }
            }

            void unlock() noexcept
            {
                flag.clear(std::memory_order_release);
            }
        };

        struct StripRuntime
        {
            std::string id;
            std::string name;
            audio::proto::v1::audio::MixerSourceKind sourceKind = audio::proto::v1::audio::MIXER_SOURCE_DEVICE;
            std::string deviceType;
            std::string deviceName;
            uint32_t appPid = 0;
            std::string graphId;

            std::shared_ptr<ducks::StereoRingBuffer> inputRing = std::make_shared<ducks::StereoRingBuffer>();
            std::unique_ptr<DeviceInputEndpoint> deviceInput;
            std::shared_ptr<SharedAsioDuplexEndpoint> sharedAsioEp;
            std::unique_ptr<ducks::WasapiAppCapture> appCapture;
            std::shared_ptr<AudioProcessor> fxGraph;

            std::atomic<float> gainLinear{1.0f};
            std::atomic<bool> muted{false};
            std::atomic<bool> solo{false};
            std::atomic<bool> mono{false};
            std::atomic<bool> fxBypass{false};
            std::atomic<uint32_t> routeMask{0}; // bit i corresponds to topology->buses[i]
            std::atomic<float> peakLeftDb{-100.0f};
            std::atomic<float> peakRightDb{-100.0f};
            std::atomic<bool> active{false};

            // Audio-thread-owned per-sample gain smoother (eliminates zipper noise on fader drags).
            float smoothedGain = 1.0f;
            bool smoothedGainInitialized = false;
        };

        struct BusRuntime
        {
            std::string id;
            std::string name;
            std::string deviceType;
            std::string deviceName;

            std::shared_ptr<ducks::StereoRingBuffer> outputRing = std::make_shared<ducks::StereoRingBuffer>();
            std::unique_ptr<DeviceOutputEndpoint> deviceOutput;
            std::shared_ptr<SharedAsioDuplexEndpoint> sharedAsioEp;

            std::atomic<float> gainLinear{1.0f};
            std::atomic<bool> muted{false};
            std::atomic<float> peakLeftDb{-100.0f};
            std::atomic<float> peakRightDb{-100.0f};
            std::atomic<bool> active{false};

            // Audio-thread-owned per-sample gain smoother.
            float smoothedGain = 1.0f;
            bool smoothedGainInitialized = false;
        };

        // Immutable snapshot published atomically from control plane to real-time audio thread.
        // The audio thread NEVER acquires configMutex_; it only copies this shared_ptr under
        // topoLock_ (~10 ns), eliminating all mutex contention from fader drags and 60fps meters.
        struct MixerTopology
        {
            bool enabled = false;
            double sampleRate = kMixerSampleRate;
            std::vector<std::shared_ptr<StripRuntime>> strips;
            std::vector<std::shared_ptr<BusRuntime>> buses;
        };

        static float dbToLinear(float db) noexcept;
        static float linearToDb(float linear) noexcept;
        static float softLimit(float sample) noexcept;
        static uint32_t computeRouteMask(const audio::proto::v1::audio::MixerStripConfig &strip,
                                         const std::vector<std::shared_ptr<BusRuntime>> &buses);
        static void updateStripAtomics(StripRuntime &strip,
                                       const audio::proto::v1::audio::MixerStripConfig &cfg,
                                       const std::vector<std::shared_ptr<BusRuntime>> &buses);
        static void updateBusAtomics(BusRuntime &bus,
                                     const audio::proto::v1::audio::MixerBusConfig &cfg);

        void publishTopology(std::shared_ptr<const MixerTopology> next);
        [[nodiscard]] std::shared_ptr<const MixerTopology> loadTopology() const noexcept;

        void startThreadLocked();
        void stopThread();
        void openStripSourceLocked(StripRuntime &strip, std::string *errorOut);
        void openBusOutputLocked(BusRuntime &bus, std::string *errorOut);
        void syncSharedAsioEndpointsLocked(
            const std::vector<std::shared_ptr<StripRuntime>> &strips,
            const std::vector<std::shared_ptr<BusRuntime>> &buses,
            std::string *errorOut,
            std::vector<std::shared_ptr<SharedAsioDuplexEndpoint>> &endpointsToClose);
        std::shared_ptr<AudioProcessor> createStripGraphLocked(std::string_view graphId, double sampleRate) const;
        bool tryFastUpdateLocked(const audio::proto::v1::audio::MixerState &state);
        void renderBlockFromAsioClock(int numFrames, double sampleRate);
        void renderBlockImpl(int numFrames, double sampleRate);

        // Control-plane mutex: ONLY acquired by applyState/getState/rebuild/shutdown.
        // NEVER acquired by the real-time audio thread or getMeters()!
        mutable std::mutex configMutex_;
        GraphFactory graphFactory_;
        SoundboardPlayer soundboardPlayer_;
        bool openEndpoints_ = true;
        bool enabled_ = false;
        audio::proto::v1::audio::MixerState lastState_;
        std::atomic<double> activeSampleRate_{kMixerSampleRate};
        double preferredSampleRate_ = kMixerSampleRate;
        int preferredBufferSize_ = 0;
        std::string masterAsioClockKey_;
        std::unordered_map<std::string, std::shared_ptr<SharedAsioDuplexEndpoint>> sharedAsioEndpoints_;

        // Lock-free snapshot handoff to real-time audio thread and getMeters().
        mutable SpinLock topoLock_;
        std::shared_ptr<const MixerTopology> activeTopology_;
        std::shared_ptr<const SpectrumCallback> spectrumCallback_;
        std::shared_ptr<const std::string> spectrumTapSource_;

        // Audio-thread-only state (never contended by faders, meters, or gRPC calls).
        std::mutex renderMutex_;
        std::vector<float> stripLeft_;
        std::vector<float> stripRight_;
        std::vector<std::vector<float>> busLeft_;
        std::vector<std::vector<float>> busRight_;
        std::vector<float> spectrumTapLeft_;
        std::vector<float> spectrumTapRight_;
        AudioBuffer fxBuffer_{2, 4096};
        int fxBufferCapacity_ = 4096;
        MidiBuffer emptyMidi_;

        std::atomic<bool> threadStop_{false};
        std::thread mixerThread_;
    };
} // namespace ducks::native
