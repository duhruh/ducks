#pragma once

#include <memory>
#include <mutex>
#include <string>
#include <string_view>
#include <unordered_map>
#include <vector>

#include <juce_audio_basics/juce_audio_basics.h>
#include <juce_audio_formats/juce_audio_formats.h>

namespace ducks
{
    // Thread-safe multi-voice audio file player for the mixer's soundboard strip.
    // Decoded stereo buffers are cached by file path and linearly resampled to the
    // mixer's target sample rate on load.
    class SoundboardPlayer final
    {
    public:
        SoundboardPlayer();
        ~SoundboardPlayer() = default;

        SoundboardPlayer(const SoundboardPlayer &) = delete;
        SoundboardPlayer &operator=(const SoundboardPlayer &) = delete;

        bool playClip(std::string_view clipId,
                      std::string_view filePath,
                      float volume,
                      double targetSampleRate = 48000.0,
                      std::string *errorOut = nullptr);

        // Deterministic unit-test helper (bypasses disk decoding).
        void playTestBuffer(std::string_view clipId,
                            const float *left,
                            const float *right,
                            int numFrames,
                            float volume);

        // Stops matching clipId, or all active clips when clipId is empty.
        void stopClip(std::string_view clipId = {});

        // Mixes active voices additively into left/right and removes finished voices.
        void renderBlock(float *left, float *right, int numFrames);

        [[nodiscard]] bool hasActiveClips() const;

        struct ActiveClipStatus
        {
            std::string clipId;
            float progress = 0.0f;
        };

        [[nodiscard]] std::vector<ActiveClipStatus> getActiveClips() const;

    private:
        struct ActiveVoice
        {
            std::string clipId;
            std::shared_ptr<const juce::AudioBuffer<float>> buffer;
            int position = 0;
            float volume = 1.0f;
        };

        std::shared_ptr<const juce::AudioBuffer<float>> decodeAndResample(
            std::string_view filePath,
            double targetSampleRate,
            std::string *errorOut);
        void addOrReplaceVoiceLocked(std::string_view clipId,
                                     std::shared_ptr<const juce::AudioBuffer<float>> buffer,
                                     float volume);

        std::mutex decodeMutex_;
        juce::AudioFormatManager formatManager_;

        mutable std::mutex mutex_;
        std::unordered_map<std::string, std::shared_ptr<const juce::AudioBuffer<float>>> cache_;
        std::vector<ActiveVoice> voices_;
    };
} // namespace ducks
