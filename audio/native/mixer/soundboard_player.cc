#include "audio/native/mixer/soundboard_player.h"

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
#include <cmath>
#include <cstdint>
#include <cstring>
#include <filesystem>
#include <fstream>
#include <limits>
#include <vector>

#include "spdlog/spdlog.h"

#ifdef _MSC_VER
#pragma warning(push)
#pragma warning(disable : 4244 4267 4456 4457 4701 4702 4706 4996)
#endif

#define DR_WAV_IMPLEMENTATION
#include "dr_wav.h"

#define DR_MP3_IMPLEMENTATION
#include "dr_mp3.h"

#define DR_FLAC_IMPLEMENTATION
#include "dr_flac.h"

#define STB_VORBIS_NO_PUSHDATA_API
#define STB_VORBIS_NO_INTEGER_CONVERSION
#include "stb_vorbis.c"

#ifdef _MSC_VER
#pragma warning(pop)
#endif

namespace ducks::native
{
    namespace
    {
        constexpr std::uint64_t kMaxDecodedFrames = 100'000'000ULL;

        std::filesystem::path utf8ToPath(std::string_view utf8)
        {
#ifdef _WIN32
            if (utf8.empty())
            {
                return {};
            }
            const int needed = MultiByteToWideChar(
                CP_UTF8, 0, utf8.data(), static_cast<int>(utf8.size()), nullptr, 0);
            if (needed > 0)
            {
                std::wstring wide(static_cast<std::size_t>(needed), L'\0');
                MultiByteToWideChar(
                    CP_UTF8, 0, utf8.data(), static_cast<int>(utf8.size()), wide.data(), needed);
                return std::filesystem::path(std::move(wide));
            }
#endif
            return std::filesystem::path(std::string(utf8));
        }

        std::string lowercaseExtension(const std::filesystem::path &path)
        {
            std::string ext = path.extension().string();
            for (char &ch : ext)
            {
                ch = static_cast<char>(std::tolower(static_cast<unsigned char>(ch)));
            }
            return ext;
        }

        bool readEntireFile(const std::filesystem::path &path, std::vector<uint8_t> &out)
        {
            std::ifstream file(path, std::ios::binary | std::ios::ate);
            if (!file.is_open())
            {
                return false;
            }
            const std::streampos endPos = file.tellg();
            if (endPos <= 0)
            {
                return false;
            }
            out.resize(static_cast<std::size_t>(endPos));
            file.seekg(0, std::ios::beg);
            return static_cast<bool>(file.read(reinterpret_cast<char *>(out.data()), endPos));
        }

        struct DecodedPlanarStereo
        {
            std::vector<float> left;
            std::vector<float> right;
            double sampleRate = 48000.0;
        };

        bool deinterleaveToStereo(const float *interleaved,
                                  unsigned int channels,
                                  std::uint64_t frameCount,
                                  unsigned int sampleRate,
                                  DecodedPlanarStereo &out)
        {
            if (interleaved == nullptr || channels == 0 || frameCount == 0 || frameCount > kMaxDecodedFrames)
            {
                return false;
            }
            const std::size_t frames = static_cast<std::size_t>(frameCount);
            out.left.resize(frames);
            out.right.resize(frames);
            out.sampleRate = sampleRate > 0 ? static_cast<double>(sampleRate) : 48000.0;

            if (channels == 1)
            {
                std::memcpy(out.left.data(), interleaved, frames * sizeof(float));
                std::memcpy(out.right.data(), interleaved, frames * sizeof(float));
            }
            else
            {
                for (std::size_t i = 0; i < frames; ++i)
                {
                    const std::size_t base = i * static_cast<std::size_t>(channels);
                    out.left[i] = interleaved[base];
                    out.right[i] = interleaved[base + 1];
                }
            }
            return true;
        }

        bool tryDecodeWav(const std::vector<uint8_t> &bytes, DecodedPlanarStereo &out)
        {
            unsigned int channels = 0;
            unsigned int sampleRate = 0;
            drwav_uint64 totalFrames = 0;
            float *pcm = drwav_open_memory_and_read_pcm_frames_f32(
                bytes.data(), bytes.size(), &channels, &sampleRate, &totalFrames, nullptr);
            if (pcm == nullptr)
            {
                return false;
            }
            const bool ok = deinterleaveToStereo(pcm, channels, totalFrames, sampleRate, out);
            drwav_free(pcm, nullptr);
            return ok;
        }

        bool tryDecodeFlac(const std::vector<uint8_t> &bytes, DecodedPlanarStereo &out)
        {
            unsigned int channels = 0;
            unsigned int sampleRate = 0;
            drflac_uint64 totalFrames = 0;
            float *pcm = drflac_open_memory_and_read_pcm_frames_f32(
                bytes.data(), bytes.size(), &channels, &sampleRate, &totalFrames, nullptr);
            if (pcm == nullptr)
            {
                return false;
            }
            const bool ok = deinterleaveToStereo(pcm, channels, totalFrames, sampleRate, out);
            drflac_free(pcm, nullptr);
            return ok;
        }

        bool tryDecodeMp3(const std::vector<uint8_t> &bytes, DecodedPlanarStereo &out)
        {
            drmp3_config cfg{};
            drmp3_uint64 totalFrames = 0;
            float *pcm = drmp3_open_memory_and_read_pcm_frames_f32(
                bytes.data(), bytes.size(), &cfg, &totalFrames, nullptr);
            if (pcm == nullptr)
            {
                return false;
            }
            const bool ok = deinterleaveToStereo(pcm, cfg.channels, totalFrames, cfg.sampleRate, out);
            drmp3_free(pcm, nullptr);
            return ok;
        }

        bool tryDecodeOgg(const std::vector<uint8_t> &bytes, DecodedPlanarStereo &out)
        {
            if (bytes.size() > static_cast<std::size_t>(std::numeric_limits<int>::max()))
            {
                return false;
            }
            int err = 0;
            stb_vorbis *v = stb_vorbis_open_memory(
                bytes.data(), static_cast<int>(bytes.size()), &err, nullptr);
            if (v == nullptr)
            {
                return false;
            }

            const stb_vorbis_info info = stb_vorbis_get_info(v);
            if (info.channels <= 0 || info.sample_rate == 0)
            {
                stb_vorbis_close(v);
                return false;
            }

            out.left.clear();
            out.right.clear();
            out.sampleRate = static_cast<double>(info.sample_rate);

            int chCount = 0;
            float **outputs = nullptr;
            for (;;)
            {
                const int frames = stb_vorbis_get_frame_float(v, &chCount, &outputs);
                if (frames <= 0)
                {
                    break;
                }
                if (out.left.size() + static_cast<std::size_t>(frames) > kMaxDecodedFrames)
                {
                    break;
                }
                const int effectiveCh = chCount > 0 ? chCount : info.channels;
                const std::size_t prev = out.left.size();
                out.left.resize(prev + static_cast<std::size_t>(frames));
                out.right.resize(prev + static_cast<std::size_t>(frames));
                std::memcpy(out.left.data() + prev, outputs[0], sizeof(float) * static_cast<std::size_t>(frames));
                const float *srcR = (effectiveCh > 1 && outputs[1] != nullptr) ? outputs[1] : outputs[0];
                std::memcpy(out.right.data() + prev, srcR, sizeof(float) * static_cast<std::size_t>(frames));
            }

            stb_vorbis_close(v);
            return !out.left.empty();
        }

        bool decodeByExtensionOrMagic(const std::string &ext,
                                      const std::vector<uint8_t> &bytes,
                                      DecodedPlanarStereo &out)
        {
            if (ext == ".wav" || ext == ".wave" || ext == ".aif" || ext == ".aiff")
            {
                if (tryDecodeWav(bytes, out))
                {
                    return true;
                }
            }
            else if (ext == ".flac")
            {
                if (tryDecodeFlac(bytes, out))
                {
                    return true;
                }
            }
            else if (ext == ".ogg" || ext == ".oga")
            {
                if (tryDecodeOgg(bytes, out))
                {
                    return true;
                }
            }
            else if (ext == ".mp3")
            {
                if (tryDecodeMp3(bytes, out))
                {
                    return true;
                }
            }

            // Fallback by magic bytes / container probing.
            if (bytes.size() >= 4)
            {
                if ((std::memcmp(bytes.data(), "RIFF", 4) == 0 ||
                     std::memcmp(bytes.data(), "RIFX", 4) == 0 ||
                     std::memcmp(bytes.data(), "RF64", 4) == 0 ||
                     std::memcmp(bytes.data(), "FORM", 4) == 0) &&
                    tryDecodeWav(bytes, out))
                {
                    return true;
                }
                if (std::memcmp(bytes.data(), "fLaC", 4) == 0 && tryDecodeFlac(bytes, out))
                {
                    return true;
                }
                if (std::memcmp(bytes.data(), "OggS", 4) == 0 && tryDecodeOgg(bytes, out))
                {
                    return true;
                }
                if (std::memcmp(bytes.data(), "ID3", 3) == 0 && tryDecodeMp3(bytes, out))
                {
                    return true;
                }
            }

            return false;
        }
    } // namespace

    std::shared_ptr<const AudioBuffer> SoundboardPlayer::decodeAndResample(
        std::string_view filePath,
        double targetSampleRate,
        std::string *errorOut)
    {
        const std::filesystem::path fsPath = utf8ToPath(filePath);
        std::error_code ec;
        if (!std::filesystem::is_regular_file(fsPath, ec))
        {
            if (errorOut != nullptr)
            {
                *errorOut = "Soundboard file not found: " + std::string(filePath);
            }
            spdlog::warn("SoundboardPlayer: file not found: {}", filePath);
            return nullptr;
        }

        std::vector<uint8_t> rawBytes;
        if (!readEntireFile(fsPath, rawBytes))
        {
            if (errorOut != nullptr)
            {
                *errorOut = "Failed to read soundboard file: " + std::string(filePath);
            }
            spdlog::warn("SoundboardPlayer: failed to read file: {}", filePath);
            return nullptr;
        }

        DecodedPlanarStereo decoded;
        {
            std::lock_guard<std::mutex> decodeLock(decodeMutex_);
            if (!decodeByExtensionOrMagic(lowercaseExtension(fsPath), rawBytes, decoded))
            {
                if (errorOut != nullptr)
                {
                    *errorOut = "Unsupported audio format: " + std::string(filePath);
                }
                spdlog::warn("SoundboardPlayer: unsupported audio format: {}", filePath);
                return nullptr;
            }
        }

        const int srcFrames = static_cast<int>(decoded.left.size());
        const double srcRate = decoded.sampleRate > 0.0 ? decoded.sampleRate : targetSampleRate;
        if (srcFrames <= 0)
        {
            if (errorOut != nullptr)
            {
                *errorOut = "Soundboard file is empty: " + std::string(filePath);
            }
            return nullptr;
        }

        const float *srcL = decoded.left.data();
        const float *srcR = decoded.right.data();

        const bool needsResample = targetSampleRate > 0.0 && std::abs(srcRate - targetSampleRate) > 0.5;
        if (!needsResample)
        {
            auto stereo = std::make_shared<AudioBuffer>(2, srcFrames);
            stereo->copyFrom(0, srcL, srcFrames);
            stereo->copyFrom(1, srcR, srcFrames);
            return stereo;
        }

        const double ratio = srcRate / targetSampleRate;
        const int dstFrames = std::max(1, static_cast<int>(std::llround(static_cast<double>(srcFrames) / ratio)));
        auto stereo = std::make_shared<AudioBuffer>(2, dstFrames);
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
        std::shared_ptr<const AudioBuffer> buffer,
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

        const double effectiveRate = targetSampleRate > 0.0 ? targetSampleRate : 48000.0;
        const std::string key = std::string(filePath) + "@" +
                                std::to_string(static_cast<long long>(std::llround(effectiveRate)));

        std::shared_ptr<const AudioBuffer> buffer;
        {
            std::lock_guard<std::mutex> lock(mutex_);
            if (auto it = cache_.find(key); it != cache_.end())
            {
                buffer = it->second;
            }
        }

        if (buffer == nullptr)
        {
            buffer = decodeAndResample(filePath, effectiveRate, errorOut);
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
        auto buf = std::make_shared<AudioBuffer>(2, numFrames);
        buf->copyFrom(0, left, numFrames);
        buf->copyFrom(1, right != nullptr ? right : left, numFrames);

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
} // namespace ducks::native
