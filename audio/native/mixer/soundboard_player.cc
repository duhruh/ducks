#include "audio/native/mixer/soundboard_player.h"

#ifdef _WIN32
#ifndef WIN32_LEAN_AND_MEAN
#define WIN32_LEAN_AND_MEAN
#endif
#ifndef NOMINMAX
#define NOMINMAX
#endif
#include <windows.h>
#include <objbase.h>
#include <mfapi.h>
#include <mfidl.h>
#include <mfreadwrite.h>
#include <mferror.h>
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

        int hexDigitValue(char ch) noexcept
        {
            if (ch >= '0' && ch <= '9')
            {
                return ch - '0';
            }
            if (ch >= 'a' && ch <= 'f')
            {
                return 10 + (ch - 'a');
            }
            if (ch >= 'A' && ch <= 'F')
            {
                return 10 + (ch - 'A');
            }
            return -1;
        }

        std::string urlDecode(std::string_view input)
        {
            std::string out;
            out.reserve(input.size());
            for (std::size_t i = 0; i < input.size(); ++i)
            {
                if (input[i] == '%' && i + 2 < input.size())
                {
                    const int hi = hexDigitValue(input[i + 1]);
                    const int lo = hexDigitValue(input[i + 2]);
                    if (hi >= 0 && lo >= 0)
                    {
                        out.push_back(static_cast<char>((hi << 4) | lo));
                        i += 2;
                        continue;
                    }
                }
                out.push_back(input[i]);
            }
            return out;
        }

        bool startsWithCaseInsensitive(std::string_view str, std::string_view prefix) noexcept
        {
            if (str.size() < prefix.size())
            {
                return false;
            }
            for (std::size_t i = 0; i < prefix.size(); ++i)
            {
                if (std::tolower(static_cast<unsigned char>(str[i])) !=
                    std::tolower(static_cast<unsigned char>(prefix[i])))
                {
                    return false;
                }
            }
            return true;
        }

        std::string normalizeFilePath(std::string_view rawPath)
        {
            if (rawPath.empty())
            {
                return {};
            }

            if (startsWithCaseInsensitive(rawPath, "file://"))
            {
                std::string_view rest = rawPath.substr(7); // after "file://"
                bool hadTripleSlash = !rest.empty() && rest[0] == '/';
                if (startsWithCaseInsensitive(rest, "localhost/"))
                {
                    rest.remove_prefix(9); // keep leading '/'
                    hadTripleSlash = true;
                }

                std::string decoded = urlDecode(rest);

                // Strip leading '/' before a Windows drive letter: "/C:/..." -> "C:/..."
                if (decoded.size() >= 3 &&
                    decoded[0] == '/' &&
                    std::isalpha(static_cast<unsigned char>(decoded[1])) &&
                    decoded[2] == ':')
                {
                    decoded.erase(decoded.begin());
                }
#ifdef _WIN32
                else if (!hadTripleSlash &&
                         !decoded.empty() &&
                         decoded[0] != '/' &&
                         !(decoded.size() >= 2 &&
                           std::isalpha(static_cast<unsigned char>(decoded[0])) &&
                           decoded[1] == ':'))
                {
                    // UNC URI: file://server/share/file -> //server/share/file
                    decoded.insert(0, "//");
                }
#else
                (void)hadTripleSlash;
#endif
                return decoded;
            }

            // Non-URI path: preserve verbatim if it already exists; otherwise decode %XX sequences.
            std::string pathStr(rawPath);
            if (pathStr.find('%') != std::string::npos)
            {
                std::error_code ec;
                if (!std::filesystem::is_regular_file(utf8ToPath(pathStr), ec))
                {
                    std::string decoded = urlDecode(pathStr);
                    if (decoded != pathStr)
                    {
                        return decoded;
                    }
                }
            }
            return pathStr;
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

#ifdef _WIN32
        template <typename T>
        class ScopedComPtr
        {
        public:
            ScopedComPtr() = default;
            ~ScopedComPtr() { reset(); }

            ScopedComPtr(const ScopedComPtr &) = delete;
            ScopedComPtr &operator=(const ScopedComPtr &) = delete;

            void reset(T *p = nullptr) noexcept
            {
                if (ptr_ != nullptr)
                {
                    ptr_->Release();
                }
                ptr_ = p;
            }

            T **put() noexcept
            {
                reset();
                return &ptr_;
            }

            T *get() const noexcept { return ptr_; }
            T *operator->() const noexcept { return ptr_; }
            explicit operator bool() const noexcept { return ptr_ != nullptr; }

        private:
            T *ptr_ = nullptr;
        };

        struct ScopedCoInit
        {
            bool shouldUninit = false;
            bool ok = false;

            ScopedCoInit()
            {
                const HRESULT hr = CoInitializeEx(nullptr, COINIT_MULTITHREADED);
                if (hr == S_OK || hr == S_FALSE)
                {
                    shouldUninit = true;
                    ok = true;
                }
                else if (hr == RPC_E_CHANGED_MODE)
                {
                    ok = true;
                }
            }

            ~ScopedCoInit()
            {
                if (shouldUninit)
                {
                    CoUninitialize();
                }
            }
        };

        struct ScopedMfInit
        {
            bool started = false;

            ScopedMfInit()
            {
                started = SUCCEEDED(MFStartup(MF_VERSION));
            }

            ~ScopedMfInit()
            {
                if (started)
                {
                    MFShutdown();
                }
            }
        };

        bool tryDecodeWithMediaFoundation(const std::filesystem::path &path, DecodedPlanarStereo &out)
        {
            ScopedCoInit coInit;
            if (!coInit.ok)
            {
                return false;
            }

            ScopedMfInit mfInit;
            if (!mfInit.started)
            {
                return false;
            }

            ScopedComPtr<IMFSourceReader> reader;
            HRESULT hr = MFCreateSourceReaderFromURL(path.c_str(), nullptr, reader.put());
            if (FAILED(hr) || !reader)
            {
                return false;
            }

            reader->SetStreamSelection(MF_SOURCE_READER_ALL_STREAMS, FALSE);
            hr = reader->SetStreamSelection(MF_SOURCE_READER_FIRST_AUDIO_STREAM, TRUE);
            if (FAILED(hr))
            {
                return false;
            }

            auto configureOutputFormat = [&](const GUID &subType, bool requestPcm16) -> HRESULT {
                ScopedComPtr<IMFMediaType> partialType;
                HRESULT typeHr = MFCreateMediaType(partialType.put());
                if (FAILED(typeHr) || !partialType)
                {
                    return typeHr;
                }
                typeHr = partialType->SetGUID(MF_MT_MAJOR_TYPE, MFMediaType_Audio);
                if (SUCCEEDED(typeHr))
                {
                    typeHr = partialType->SetGUID(MF_MT_SUBTYPE, subType);
                }
                if (SUCCEEDED(typeHr) && requestPcm16)
                {
                    typeHr = partialType->SetUINT32(MF_MT_AUDIO_BITS_PER_SAMPLE, 16);
                }
                if (FAILED(typeHr))
                {
                    return typeHr;
                }
                return reader->SetCurrentMediaType(
                    MF_SOURCE_READER_FIRST_AUDIO_STREAM, nullptr, partialType.get());
            };

            bool outputIsFloat = true;
            hr = configureOutputFormat(MFAudioFormat_Float, false);
            if (FAILED(hr))
            {
                outputIsFloat = false;
                hr = configureOutputFormat(MFAudioFormat_PCM, true);
                if (FAILED(hr))
                {
                    return false;
                }
            }

            UINT32 channels = 0;
            UINT32 sampleRate = 0;
            UINT32 bitsPerSample = 0;

            auto refreshCurrentFormat = [&]() -> bool {
                ScopedComPtr<IMFMediaType> actualType;
                if (FAILED(reader->GetCurrentMediaType(
                        MF_SOURCE_READER_FIRST_AUDIO_STREAM, actualType.put())) ||
                    !actualType)
                {
                    return false;
                }

                UINT32 ch = 0;
                UINT32 sr = 0;
                UINT32 bps = 0;
                GUID subType{};
                actualType->GetUINT32(MF_MT_AUDIO_NUM_CHANNELS, &ch);
                actualType->GetUINT32(MF_MT_AUDIO_SAMPLES_PER_SECOND, &sr);
                actualType->GetUINT32(MF_MT_AUDIO_BITS_PER_SAMPLE, &bps);
                actualType->GetGUID(MF_MT_SUBTYPE, &subType);

                if (ch == 0 || sr == 0)
                {
                    return false;
                }

                channels = ch;
                sampleRate = sr;
                if (IsEqualGUID(subType, MFAudioFormat_Float) != FALSE)
                {
                    outputIsFloat = true;
                    bitsPerSample = bps != 0 ? bps : 32;
                }
                else if (IsEqualGUID(subType, MFAudioFormat_PCM) != FALSE)
                {
                    outputIsFloat = false;
                    bitsPerSample = bps != 0 ? bps : 16;
                }
                else
                {
                    return false;
                }
                return true;
            };

            if (!refreshCurrentFormat())
            {
                return false;
            }

            out.left.clear();
            out.right.clear();
            out.sampleRate = static_cast<double>(sampleRate);

            for (;;)
            {
                DWORD flags = 0;
                ScopedComPtr<IMFSample> sample;
                hr = reader->ReadSample(
                    MF_SOURCE_READER_FIRST_AUDIO_STREAM, 0, nullptr, &flags, nullptr, sample.put());
                if (FAILED(hr))
                {
                    break;
                }
                if ((flags & MF_SOURCE_READERF_CURRENTMEDIATYPECHANGED) != 0)
                {
                    if (!refreshCurrentFormat())
                    {
                        break;
                    }
                    out.sampleRate = static_cast<double>(sampleRate);
                }
                if ((flags & MF_SOURCE_READERF_ENDOFSTREAM) != 0)
                {
                    break;
                }
                if (!sample)
                {
                    continue;
                }

                ScopedComPtr<IMFMediaBuffer> mediaBuffer;
                if (FAILED(sample->ConvertToContiguousBuffer(mediaBuffer.put())) || !mediaBuffer)
                {
                    continue;
                }

                BYTE *rawData = nullptr;
                DWORD byteLen = 0;
                if (FAILED(mediaBuffer->Lock(&rawData, nullptr, &byteLen)) || rawData == nullptr)
                {
                    continue;
                }

                const std::size_t bytesPerSample = static_cast<std::size_t>(bitsPerSample / 8);
                const std::size_t bytesPerFrame = bytesPerSample * static_cast<std::size_t>(channels);
                if (bytesPerFrame > 0 && byteLen >= bytesPerFrame)
                {
                    std::size_t frames = static_cast<std::size_t>(byteLen) / bytesPerFrame;
                    if (out.left.size() + frames > kMaxDecodedFrames)
                    {
                        frames = static_cast<std::size_t>(kMaxDecodedFrames) - out.left.size();
                    }

                    const std::size_t prev = out.left.size();
                    out.left.resize(prev + frames);
                    out.right.resize(prev + frames);

                    auto readSampleFloat = [&](std::size_t frameIdx, std::size_t chIdx) -> float {
                        const BYTE *ptr = rawData + frameIdx * bytesPerFrame + chIdx * bytesPerSample;
                        if (outputIsFloat && bitsPerSample == 32)
                        {
                            float val = 0.0f;
                            std::memcpy(&val, ptr, sizeof(float));
                            return val;
                        }
                        if (!outputIsFloat && bitsPerSample == 16)
                        {
                            int16_t val = 0;
                            std::memcpy(&val, ptr, sizeof(int16_t));
                            return static_cast<float>(val) / 32768.0f;
                        }
                        if (!outputIsFloat && bitsPerSample == 24)
                        {
                            const uint32_t u = static_cast<uint32_t>(ptr[0]) |
                                               (static_cast<uint32_t>(ptr[1]) << 8) |
                                               (static_cast<uint32_t>(ptr[2]) << 16);
                            const int32_t val = (u & 0x800000u) != 0
                                                    ? static_cast<int32_t>(u | 0xFF000000u)
                                                    : static_cast<int32_t>(u);
                            return static_cast<float>(val) / 8388608.0f;
                        }
                        if (!outputIsFloat && bitsPerSample == 32)
                        {
                            int32_t val = 0;
                            std::memcpy(&val, ptr, sizeof(int32_t));
                            return static_cast<float>(static_cast<double>(val) / 2147483648.0);
                        }
                        if (!outputIsFloat && bitsPerSample == 8)
                        {
                            return (static_cast<float>(ptr[0]) - 128.0f) / 128.0f;
                        }
                        return 0.0f;
                    };

                    for (std::size_t f = 0; f < frames; ++f)
                    {
                        const float sampleL = readSampleFloat(f, 0);
                        const float sampleR = channels > 1 ? readSampleFloat(f, 1) : sampleL;
                        out.left[prev + f] = sampleL;
                        out.right[prev + f] = sampleR;
                    }
                }

                mediaBuffer->Unlock();

                if (out.left.size() >= kMaxDecodedFrames)
                {
                    break;
                }
            }

            return !out.left.empty();
        }
#endif
    } // namespace

    std::shared_ptr<const AudioBuffer> SoundboardPlayer::decodeAndResample(
        std::string_view filePath,
        double targetSampleRate,
        std::string *errorOut)
    {
        const std::string normalizedPath = normalizeFilePath(filePath);
        const std::filesystem::path fsPath = utf8ToPath(normalizedPath);
        std::error_code ec;
        if (!std::filesystem::is_regular_file(fsPath, ec))
        {
            if (errorOut != nullptr)
            {
                *errorOut = "Soundboard file not found: " + normalizedPath;
            }
            spdlog::warn("SoundboardPlayer: file not found: {} (raw: {})", normalizedPath, filePath);
            return nullptr;
        }

        std::vector<uint8_t> rawBytes;
        if (!readEntireFile(fsPath, rawBytes))
        {
            if (errorOut != nullptr)
            {
                *errorOut = "Failed to read soundboard file: " + normalizedPath;
            }
            spdlog::warn("SoundboardPlayer: failed to read file: {}", normalizedPath);
            return nullptr;
        }

        DecodedPlanarStereo decoded;
        {
            std::lock_guard<std::mutex> decodeLock(decodeMutex_);
            bool decodedOk = decodeByExtensionOrMagic(lowercaseExtension(fsPath), rawBytes, decoded);
#ifdef _WIN32
            if (!decodedOk)
            {
                decodedOk = tryDecodeWithMediaFoundation(fsPath, decoded);
            }
#endif
            if (!decodedOk)
            {
                if (errorOut != nullptr)
                {
                    *errorOut = "Unsupported audio format: " + normalizedPath;
                }
                spdlog::warn("SoundboardPlayer: unsupported audio format: {}", normalizedPath);
                return nullptr;
            }
        }

        const int srcFrames = static_cast<int>(decoded.left.size());
        const double srcRate = decoded.sampleRate > 0.0 ? decoded.sampleRate : targetSampleRate;
        if (srcFrames <= 0)
        {
            if (errorOut != nullptr)
            {
                *errorOut = "Soundboard file is empty: " + normalizedPath;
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

        const std::string normalizedPath = normalizeFilePath(filePath);
        if (normalizedPath.empty())
        {
            if (errorOut != nullptr)
            {
                *errorOut = "Soundboard file path is empty";
            }
            return false;
        }

        const double effectiveRate = targetSampleRate > 0.0 ? targetSampleRate : 48000.0;
        const std::string key = normalizedPath + "@" +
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
            buffer = decodeAndResample(normalizedPath, effectiveRate, errorOut);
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

        std::unique_lock<std::mutex> lock(mutex_, std::try_to_lock);
        if (!lock.owns_lock())
        {
            return;
        }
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
} // namespace ducks::native
