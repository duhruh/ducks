#pragma once

#include <algorithm>
#include <array>
#include <cmath>
#include <cstdint>
#include <cstring>
#include <string>
#include <string_view>
#include <vector>

namespace ducks::native
{
    [[nodiscard]] inline uint32_t fnv1a32(std::string_view s) noexcept
    {
        constexpr uint32_t kOffset = 0x811c9dc5u;
        constexpr uint32_t kPrime = 0x01000193u;
        uint32_t h = kOffset;
        for (char c : s)
        {
            h ^= static_cast<unsigned char>(c);
            h *= kPrime;
        }
        return h;
    }

    [[nodiscard]] inline float dbToGain(float db, float minDb = -100.0f) noexcept
    {
        if (db <= minDb)
        {
            return 0.0f;
        }
        return std::pow(10.0f, db * 0.05f);
    }

    [[nodiscard]] inline float gainToDb(float gain, float minDb = -100.0f) noexcept
    {
        if (gain <= 0.0f)
        {
            return minDb;
        }
        const float db = 20.0f * std::log10(gain);
        return std::max(minDb, db);
    }

    [[nodiscard]] inline float mapRange(float val,
                                        float srcMin,
                                        float srcMax,
                                        float dstMin,
                                        float dstMax) noexcept
    {
        if (srcMax == srcMin)
        {
            return dstMin;
        }
        const float t = (val - srcMin) / (srcMax - srcMin);
        return dstMin + t * (dstMax - dstMin);
    }

    struct Device
    {
        std::string name;
        int defaultBufferSize = 512;
        std::vector<std::string> inputChannelNames;
        std::vector<std::string> outputChannelNames;
        std::vector<double> availableSampleRates;
        std::vector<int> availableBufferSizes;
    };

    struct DeviceType
    {
        std::string name;
        bool hasSeparateInputsAndOutputs = true;
        std::vector<Device> outputs;
        std::vector<Device> inputs;
    };

    struct CurrentDeviceInfo
    {
        std::string type;
        std::string name;
        std::string inputDeviceName;
        std::string outputDeviceName;
        double sampleRate = 48000.0;
        int bufferSize = 512;
        std::vector<double> sampleRates;
        std::vector<int> bufferSizes;
    };

    struct MidiDeviceInfo
    {
        std::string identifier;
        std::string name;
    };

    struct PluginDescription
    {
        std::string name;
        std::string descriptiveName;
        std::string pluginFormatName;
        std::string category;
        std::string manufacturerName;
        std::string version;
        std::string fileOrIdentifier;
        std::string classIdHex;
        int uniqueId = 0;
        bool isInstrument = false;
        int numInputChannels = 2;
        int numOutputChannels = 2;
        bool hasSharedContainer = false;
    };

    struct PluginParameterInfo
    {
        std::string name;
        float value = 0.0f;
        float defaultValue = 0.0f;
        std::string label;
        int numSteps = 0;
        bool isDiscrete = false;
        bool isBoolean = false;
        bool isOrientationInverted = false;
        bool isAutomatable = true;
        bool isMetaParameter = false;
        uint32_t paramId = 0;
    };

    struct MidiEvent
    {
        int sampleOffset = 0;
        std::array<uint8_t, 3> data{0, 0, 0};
        int size = 0;
    };

    using MidiBuffer = std::vector<MidiEvent>;

    class AudioBuffer
    {
    public:
        AudioBuffer() = default;
        AudioBuffer(int numChannels, int numSamples) { resize(numChannels, numSamples); }

        void resize(int numChannels, int numSamples)
        {
            numChannels_ = std::max(0, numChannels);
            numSamples_ = std::max(0, numSamples);
            storage_.assign(static_cast<size_t>(numChannels_) * static_cast<size_t>(numSamples_), 0.0f);
            rebuildPointers();
        }

        void setNumSamplesNoAlloc(int numSamples) noexcept
        {
            if (numChannels_ == 0)
            {
                numSamples_ = 0;
                return;
            }
            const int maxSamples = static_cast<int>(storage_.size() / static_cast<size_t>(numChannels_));
            numSamples_ = std::clamp(numSamples, 0, maxSamples);
        }

        void clear() noexcept
        {
            for (int ch = 0; ch < numChannels_; ++ch)
            {
                clearChannel(ch);
            }
        }

        void clearChannel(int ch) noexcept
        {
            if (ch >= 0 && ch < numChannels_ && numSamples_ > 0)
            {
                std::memset(ptrs_[static_cast<size_t>(ch)], 0,
                            static_cast<size_t>(numSamples_) * sizeof(float));
            }
        }

        void applyGain(float gain) noexcept
        {
            for (int ch = 0; ch < numChannels_; ++ch)
            {
                float *dst = ptrs_[static_cast<size_t>(ch)];
                for (int i = 0; i < numSamples_; ++i)
                {
                    dst[i] *= gain;
                }
            }
        }

        void copyFrom(int dstChannel, const float *src, int numSamples) noexcept
        {
            if (dstChannel < 0 || dstChannel >= numChannels_ || src == nullptr || numSamples <= 0)
            {
                return;
            }
            const int n = std::min(numSamples, numSamples_);
            std::memcpy(ptrs_[static_cast<size_t>(dstChannel)], src, static_cast<size_t>(n) * sizeof(float));
        }

        void addFrom(int dstChannel, const float *src, int numSamples, float gain = 1.0f) noexcept
        {
            if (dstChannel < 0 || dstChannel >= numChannels_ || src == nullptr || numSamples <= 0)
            {
                return;
            }
            const int n = std::min(numSamples, numSamples_);
            float *dst = ptrs_[static_cast<size_t>(dstChannel)];
            for (int i = 0; i < n; ++i)
            {
                dst[i] += src[i] * gain;
            }
        }

        [[nodiscard]] int getNumChannels() const noexcept { return numChannels_; }
        [[nodiscard]] int getNumSamples() const noexcept { return numSamples_; }

        [[nodiscard]] const float *getReadPointer(int ch) const noexcept
        {
            return (ch >= 0 && ch < numChannels_) ? ptrs_[static_cast<size_t>(ch)] : nullptr;
        }

        [[nodiscard]] float *getWritePointer(int ch) noexcept
        {
            return (ch >= 0 && ch < numChannels_) ? ptrs_[static_cast<size_t>(ch)] : nullptr;
        }

        [[nodiscard]] float *const *getArrayOfWritePointers() noexcept { return ptrs_.data(); }
        [[nodiscard]] const float *const *getArrayOfReadPointers() const noexcept { return ptrs_.data(); }

        [[nodiscard]] float getSample(int ch, int i) const noexcept
        {
            return ptrs_[static_cast<size_t>(ch)][i];
        }

        void setSample(int ch, int i, float v) noexcept
        {
            ptrs_[static_cast<size_t>(ch)][i] = v;
        }

    private:
        void rebuildPointers()
        {
            ptrs_.resize(static_cast<size_t>(numChannels_));
            for (int ch = 0; ch < numChannels_; ++ch)
            {
                ptrs_[static_cast<size_t>(ch)] =
                    storage_.data() + static_cast<size_t>(ch) * static_cast<size_t>(numSamples_);
            }
        }

        int numChannels_ = 0;
        int numSamples_ = 0;
        std::vector<float> storage_;
        std::vector<float *> ptrs_;
    };
} // namespace ducks::native
