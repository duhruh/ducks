#include "soundboard_player.h"

#include <algorithm>
#include <cmath>
#include <cstring>

#include <juce_core/juce_core.h>

#include "spdlog/spdlog.h"

namespace ducks
{
    SoundboardPlayer::SoundboardPlayer()
    {
        formatManager_.registerBasicFormats();
    }

    std::shared_ptr<const juce::AudioBuffer<float>> SoundboardPlayer::decodeAndResample(
        std::string_view filePath,
        double targetSampleRate,
        std::string *errorOut)
    {
        const juce::File file(juce::String::fromUTF8(filePath.data(), static_cast<int>(filePath.size())));
        if (!file.existsAsFile())
        {
            if (errorOut != nullptr)
            {
                *errorOut = "Soundboard file not found: " + std::string(filePath);
            }
            spdlog::warn("SoundboardPlayer: file not found: {}", filePath);
            return nullptr;
        }

        std::unique_ptr<juce::AudioFormatReader> reader;
        {
            std::lock_guard<std::mutex> decodeLock(decodeMutex_);
            reader.reset(formatManager_.createReaderFor(file));
        }

        if (reader == nullptr)
        {
            if (errorOut != nullptr)
            {
                *errorOut = "Unsupported audio format: " + std::string(filePath);
            }
            spdlog::warn("SoundboardPlayer: unsupported audio format: {}", filePath);
            return nullptr;
        }

        const int srcChannels = static_cast<int>(reader->numChannels);
        const int srcFrames = static_cast<int>(reader->lengthInSamples);
        const double srcRate = reader->sampleRate > 0.0 ? reader->sampleRate : targetSampleRate;
        if (srcChannels <= 0 || srcFrames <= 0)
        {
            if (errorOut != nullptr)
            {
                *errorOut = "Soundboard file is empty: " + std::string(filePath);
            }
            return nullptr;
        }

        const int readChannels = std::min(srcChannels, 2);
        juce::AudioBuffer<float> raw(readChannels, srcFrames);
        if (!reader->read(&raw, 0, srcFrames, 0, true, readChannels > 1))
        {
            if (errorOut != nullptr)
            {
                *errorOut = "Failed to decode soundboard file: " + std::string(filePath);
            }
            spdlog::warn("SoundboardPlayer: failed to decode: {}", filePath);
            return nullptr;
        }

        const float *srcL = raw.getReadPointer(0);
        const float *srcR = (readChannels > 1) ? raw.getReadPointer(1) : srcL;

        auto stereo = std::make_shared<juce::AudioBuffer<float>>(2, srcFrames);
        const bool needsResample = targetSampleRate > 0.0 && std::abs(srcRate - targetSampleRate) > 0.5;
        if (!needsResample)
        {
            std::memcpy(stereo->getWritePointer(0), srcL, sizeof(float) * static_cast<std::size_t>(srcFrames));
            std::memcpy(stereo->getWritePointer(1), srcR, sizeof(float) * static_cast<std::size_t>(srcFrames));
            return stereo;
        }

        const double ratio = srcRate / targetSampleRate;
        const int dstFrames = std::max(1, static_cast<int>(std::llround(static_cast<double>(srcFrames) / ratio)));
        stereo->setSize(2, dstFrames, false, false, false);
        float *dstL = stereo->getWritePointer(0);
        float *dstR = stereo->getWritePointer(1);

        for (int i = 0; i < dstFrames; ++i)
        {
            const double pos = static_cast<double>(i) * ratio;
            const int idx0 = std::min(static_cast<int>(pos), srcFrames - 1);
            const int idx1 = std::min(idx0 + 1, srcFrames - 1);
            const float frac = static_cast<float>(pos - static_cast<double>(idx0));
            dstL[i] = srcL[idx0] + (srcL[idx1] - srcL[idx0]) * frac;
            dstR[i] = srcR[idx0] + (srcR[idx1] - srcR[idx0]) * frac;
        }

        return stereo;
    }

    void SoundboardPlayer::addOrReplaceVoiceLocked(
        std::string_view clipId,
        std::shared_ptr<const juce::AudioBuffer<float>> buffer,
        float volume)
    {
        const float clampedVol = std::clamp(volume, 0.0f, 4.0f);
        for (auto &voice : voices_)
        {
            if (voice.clipId == clipId)
            {
                voice.buffer = std::move(buffer);
                voice.position = 0;
                voice.volume = clampedVol;
                return;
            }
        }
        voices_.push_back(ActiveVoice{std::string(clipId), std::move(buffer), 0, clampedVol});
    }

    bool SoundboardPlayer::playClip(std::string_view clipId,
                                    std::string_view filePath,
                                    float volume,
                                    double targetSampleRate,
                                    std::string *errorOut)
    {
        if (filePath.empty())
        {
            if (errorOut != nullptr)
            {
                *errorOut = "Soundboard file path is empty";
            }
            return false;
        }

        const std::string key(filePath);
        std::shared_ptr<const juce::AudioBuffer<float>> buffer;
        {
            std::lock_guard<std::mutex> lock(mutex_);
            if (auto it = cache_.find(key); it != cache_.end())
            {
                buffer = it->second;
            }
        }

        if (buffer == nullptr)
        {
            buffer = decodeAndResample(filePath, targetSampleRate, errorOut);
            if (buffer == nullptr)
            {
                return false;
            }
            std::lock_guard<std::mutex> lock(mutex_);
            cache_[key] = buffer;
            addOrReplaceVoiceLocked(clipId, std::move(buffer), volume);
            return true;
        }

        std::lock_guard<std::mutex> lock(mutex_);
        addOrReplaceVoiceLocked(clipId, std::move(buffer), volume);
        return true;
    }

    void SoundboardPlayer::playTestBuffer(std::string_view clipId,
                                          const float *left,
                                          const float *right,
                                          int numFrames,
                                          float volume)
    {
        if (left == nullptr || numFrames <= 0)
        {
            return;
        }
        auto buf = std::make_shared<juce::AudioBuffer<float>>(2, numFrames);
        std::memcpy(buf->getWritePointer(0), left, sizeof(float) * static_cast<std::size_t>(numFrames));
        std::memcpy(buf->getWritePointer(1), right != nullptr ? right : left, sizeof(float) * static_cast<std::size_t>(numFrames));

        std::lock_guard<std::mutex> lock(mutex_);
        addOrReplaceVoiceLocked(clipId, std::move(buf), volume);
    }

    void SoundboardPlayer::stopClip(std::string_view clipId)
    {
        std::lock_guard<std::mutex> lock(mutex_);
        if (clipId.empty())
        {
            voices_.clear();
            return;
        }
        voices_.erase(
            std::remove_if(voices_.begin(), voices_.end(), [&](const ActiveVoice &v) {
                return v.clipId == clipId;
            }),
            voices_.end());
    }

    void SoundboardPlayer::renderBlock(float *left, float *right, int numFrames)
    {
        if (left == nullptr || right == nullptr || numFrames <= 0)
        {
            return;
        }

        std::lock_guard<std::mutex> lock(mutex_);
        for (auto &voice : voices_)
        {
            if (voice.buffer == nullptr)
            {
                continue;
            }
            const int total = voice.buffer->getNumSamples();
            const int remaining = std::max(0, total - voice.position);
            const int count = std::min(numFrames, remaining);
            const float *srcL = voice.buffer->getReadPointer(0) + voice.position;
            const float *srcR = voice.buffer->getReadPointer(1) + voice.position;
            const float vol = voice.volume;
            for (int i = 0; i < count; ++i)
            {
                left[i] += srcL[i] * vol;
                right[i] += srcR[i] * vol;
            }
            voice.position += count;
        }

        voices_.erase(
            std::remove_if(voices_.begin(), voices_.end(), [](const ActiveVoice &v) {
                return v.buffer == nullptr || v.position >= v.buffer->getNumSamples();
            }),
            voices_.end());
    }

    bool SoundboardPlayer::hasActiveClips() const
    {
        std::lock_guard<std::mutex> lock(mutex_);
        return !voices_.empty();
    }

    std::vector<SoundboardPlayer::ActiveClipStatus> SoundboardPlayer::getActiveClips() const
    {
        std::vector<ActiveClipStatus> active;
        std::lock_guard<std::mutex> lock(mutex_);
        active.reserve(voices_.size());
        for (const auto &voice : voices_)
        {
            if (voice.buffer == nullptr)
            {
                continue;
            }
            const int total = voice.buffer->getNumSamples();
            if (total <= 0 || voice.position >= total)
            {
                continue;
            }
            const float progress = std::clamp(
                static_cast<float>(voice.position) / static_cast<float>(total),
                0.0f,
                1.0f);
            active.push_back(ActiveClipStatus{voice.clipId, progress});
        }
        return active;
    }
} // namespace ducks
