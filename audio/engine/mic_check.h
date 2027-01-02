#pragma once

#include <cstdint>
#include <mutex>
#include <string>

#include "audio/engine/processor.h"

namespace ducks::native
{
    enum class MicCheckPhase
    {
        Idle,
        Recording,
        Ready,
        Looping,
        Calibrating,
        Calibrated,
    };

    struct MicCheckStatus
    {
        std::string phase = "idle";
        float progress = 0.0f;
        float durationSec = 5.0f;
        float noiseFloorDb = -100.0f;
        float speechRmsDb = -100.0f;
        float speechPeakDb = -100.0f;
        float suggestedGateThresholdDb = -42.0f;
        float suggestedCompThresholdDb = -20.0f;
        float suggestedCompMakeupDb = 6.0f;
        float suggestedDenoiseStrength = 72.0f;
        bool hasRecording = false;
    };

    // Stereo 5-second dry voice recorder, looper, and auto-calibration analyzer.
    // Insert ahead of Ducks DSP nodes so looping replays the dry voice hands-free.
    class MicCheckProcessor final : public AudioProcessor
    {
    public:
        static constexpr const char *kName = "Ducks Mic Check";
        static constexpr int kDurationSeconds = 5;
        static constexpr int kNoiseWindowSeconds = 2;
        static constexpr double kDefaultSampleRate = 48000.0;

        MicCheckProcessor();
        ~MicCheckProcessor() override = default;

        MicCheckProcessor(const MicCheckProcessor &) = delete;
        MicCheckProcessor &operator=(const MicCheckProcessor &) = delete;

        void startRecord();
        bool startLoop();
        void startCalibrate();
        void stop();

        [[nodiscard]] MicCheckStatus getStatus() const;
        [[nodiscard]] MicCheckPhase getPhase() const;

        [[nodiscard]] std::string getName() const override { return kName; }
        void prepare(double sampleRate, int maxBlockSize) override;
        void release() override;
        void process(AudioBuffer &buffer, MidiBuffer &midi) override;

        [[nodiscard]] int getNumInputChannels() const override { return 2; }
        [[nodiscard]] int getNumOutputChannels() const override { return 2; }
        [[nodiscard]] bool acceptsMidi() const override { return false; }
        [[nodiscard]] bool producesMidi() const override { return false; }

    private:
        static const char *phaseToString(MicCheckPhase phase) noexcept;
        static float linearToDb(float linear) noexcept;
        void finalizeCalibrationLocked();

        mutable std::mutex mutex_;
        double sampleRate_ = kDefaultSampleRate;
        int maxFrames_ = static_cast<int>(kDefaultSampleRate) * kDurationSeconds;
        int noiseFrames_ = static_cast<int>(kDefaultSampleRate) * kNoiseWindowSeconds;

        AudioBuffer dryBuffer_{2, static_cast<int>(kDefaultSampleRate) * kDurationSeconds};
        MicCheckPhase phase_ = MicCheckPhase::Idle;
        int recordPos_ = 0;
        int playPos_ = 0;
        int recordedFrames_ = 0;
        bool hasRecording_ = false;

        // Calibration accumulators
        double noiseSumSq_ = 0.0;
        int64_t noiseSamples_ = 0;
        double speechSumSq_ = 0.0;
        int64_t speechSamples_ = 0;
        float speechPeak_ = 0.0f;

        // Last calibration results
        float noiseFloorDb_ = -100.0f;
        float speechRmsDb_ = -100.0f;
        float speechPeakDb_ = -100.0f;
        float suggestedGateThresholdDb_ = -42.0f;
        float suggestedCompThresholdDb_ = -20.0f;
        float suggestedCompMakeupDb_ = 6.0f;
        float suggestedDenoiseStrength_ = 72.0f;
    };
} // namespace ducks::native
