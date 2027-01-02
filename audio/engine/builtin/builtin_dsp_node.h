#pragma once

#include <algorithm>
#include <atomic>
#include <cmath>
#include <memory>
#include <string>
#include <string_view>
#include <vector>

#include "audio/engine/processor.h"

namespace ducks::native::builtin
{
    class BuiltinParamBase
    {
    public:
        virtual ~BuiltinParamBase() = default;

        [[nodiscard]] virtual std::string_view id() const noexcept = 0;
        [[nodiscard]] virtual std::string_view name() const noexcept = 0;
        [[nodiscard]] virtual float getNormalized() const noexcept = 0;
        virtual void setNormalized(float norm) noexcept = 0;
        virtual void setPlainValue(float plain) noexcept = 0;
        [[nodiscard]] virtual PluginParameterInfo toInfo() const = 0;
    };

    class FloatParam final : public BuiltinParamBase
    {
    public:
        FloatParam(std::string id,
                   std::string name,
                   float minValue,
                   float maxValue,
                   float step,
                   float defaultValue,
                   std::string label = {})
            : id_(std::move(id)),
              name_(std::move(name)),
              label_(std::move(label)),
              min_(minValue),
              max_(maxValue),
              step_(step),
              defaultNorm_(plainToNorm(defaultValue)),
              normalized_(defaultNorm_)
        {
        }

        [[nodiscard]] std::string_view id() const noexcept override { return id_; }
        [[nodiscard]] std::string_view name() const noexcept override { return name_; }

        [[nodiscard]] float getNormalized() const noexcept override
        {
            return normalized_.load(std::memory_order_relaxed);
        }

        void setNormalized(float norm) noexcept override
        {
            if (!std::isfinite(norm))
            {
                return;
            }
            normalized_.store(std::clamp(norm, 0.0f, 1.0f), std::memory_order_relaxed);
        }

        void setPlainValue(float plain) noexcept override
        {
            setNormalized(plainToNorm(plain));
        }

        [[nodiscard]] float get() const noexcept
        {
            const float norm = normalized_.load(std::memory_order_relaxed);
            float val = min_ + norm * (max_ - min_);
            if (step_ > 0.0f)
            {
                val = min_ + std::round((val - min_) / step_) * step_;
            }
            return std::clamp(val, min_, max_);
        }

        [[nodiscard]] float convertTo0to1(float plain) const noexcept { return plainToNorm(plain); }
        [[nodiscard]] float minValue() const noexcept { return min_; }
        [[nodiscard]] float maxValue() const noexcept { return max_; }

        [[nodiscard]] PluginParameterInfo toInfo() const override
        {
            PluginParameterInfo info;
            info.name = name_;
            info.value = getNormalized();
            info.defaultValue = defaultNorm_;
            info.label = label_;
            info.numSteps = (step_ > 0.0f && max_ > min_)
                                ? (static_cast<int>(std::lround((max_ - min_) / step_)) + 1)
                                : 0;
            info.isDiscrete = false;
            info.isBoolean = false;
            info.isAutomatable = true;
            info.paramId = fnv1a32(id_);
            return info;
        }

    private:
        [[nodiscard]] float plainToNorm(float plain) const noexcept
        {
            if (max_ <= min_)
            {
                return 0.0f;
            }
            return std::clamp((plain - min_) / (max_ - min_), 0.0f, 1.0f);
        }

        std::string id_;
        std::string name_;
        std::string label_;
        float min_ = 0.0f;
        float max_ = 1.0f;
        float step_ = 0.0f;
        float defaultNorm_ = 0.0f;
        std::atomic<float> normalized_{0.0f};
    };

    class ChoiceParam final : public BuiltinParamBase
    {
    public:
        ChoiceParam(std::string id,
                    std::string name,
                    std::vector<std::string> choices,
                    int defaultIndex = 0)
            : id_(std::move(id)),
              name_(std::move(name)),
              choices_(std::move(choices)),
              defaultNorm_(indexToNorm(defaultIndex)),
              normalized_(defaultNorm_)
        {
        }

        [[nodiscard]] std::string_view id() const noexcept override { return id_; }
        [[nodiscard]] std::string_view name() const noexcept override { return name_; }

        [[nodiscard]] float getNormalized() const noexcept override
        {
            return normalized_.load(std::memory_order_relaxed);
        }

        void setNormalized(float norm) noexcept override
        {
            if (!std::isfinite(norm))
            {
                return;
            }
            const int idx = normToIndex(std::clamp(norm, 0.0f, 1.0f));
            normalized_.store(indexToNorm(idx), std::memory_order_relaxed);
        }

        void setPlainValue(float plain) noexcept override
        {
            setIndex(static_cast<int>(std::lround(plain)));
        }

        [[nodiscard]] int getIndex() const noexcept
        {
            return normToIndex(normalized_.load(std::memory_order_relaxed));
        }

        void setIndex(int index) noexcept
        {
            normalized_.store(indexToNorm(index), std::memory_order_relaxed);
        }

        [[nodiscard]] PluginParameterInfo toInfo() const override
        {
            PluginParameterInfo info;
            info.name = name_;
            info.value = getNormalized();
            info.defaultValue = defaultNorm_;
            info.label = "";
            info.numSteps = static_cast<int>(choices_.size());
            info.isDiscrete = true;
            info.isBoolean = false;
            info.isAutomatable = true;
            info.paramId = fnv1a32(id_);
            return info;
        }

    private:
        [[nodiscard]] float indexToNorm(int index) const noexcept
        {
            if (choices_.size() <= 1)
            {
                return 0.0f;
            }
            const int clamped = std::clamp(index, 0, static_cast<int>(choices_.size()) - 1);
            return static_cast<float>(clamped) / static_cast<float>(choices_.size() - 1);
        }

        [[nodiscard]] int normToIndex(float norm) const noexcept
        {
            if (choices_.size() <= 1)
            {
                return 0;
            }
            const int maxIdx = static_cast<int>(choices_.size()) - 1;
            return std::clamp(static_cast<int>(std::lround(norm * static_cast<float>(maxIdx))), 0, maxIdx);
        }

        std::string id_;
        std::string name_;
        std::vector<std::string> choices_;
        float defaultNorm_ = 0.0f;
        std::atomic<float> normalized_{0.0f};
    };

    class BoolParam final : public BuiltinParamBase
    {
    public:
        BoolParam(std::string id, std::string name, bool defaultValue = false)
            : id_(std::move(id)),
              name_(std::move(name)),
              defaultNorm_(defaultValue ? 1.0f : 0.0f),
              normalized_(defaultNorm_)
        {
        }

        [[nodiscard]] std::string_view id() const noexcept override { return id_; }
        [[nodiscard]] std::string_view name() const noexcept override { return name_; }

        [[nodiscard]] float getNormalized() const noexcept override
        {
            return normalized_.load(std::memory_order_relaxed);
        }

        void setNormalized(float norm) noexcept override
        {
            if (!std::isfinite(norm))
            {
                return;
            }
            normalized_.store(norm >= 0.5f ? 1.0f : 0.0f, std::memory_order_relaxed);
        }

        void setPlainValue(float plain) noexcept override
        {
            set(plain >= 0.5f);
        }

        [[nodiscard]] bool get() const noexcept
        {
            return normalized_.load(std::memory_order_relaxed) >= 0.5f;
        }

        void set(bool value) noexcept
        {
            normalized_.store(value ? 1.0f : 0.0f, std::memory_order_relaxed);
        }

        [[nodiscard]] PluginParameterInfo toInfo() const override
        {
            PluginParameterInfo info;
            info.name = name_;
            info.value = getNormalized();
            info.defaultValue = defaultNorm_;
            info.label = "";
            info.numSteps = 2;
            info.isDiscrete = true;
            info.isBoolean = true;
            info.isAutomatable = true;
            info.paramId = fnv1a32(id_);
            return info;
        }

    private:
        std::string id_;
        std::string name_;
        float defaultNorm_ = 0.0f;
        std::atomic<float> normalized_{0.0f};
    };

    class BuiltinDspNode : public AudioProcessor
    {
    public:
        BuiltinDspNode(std::string_view name,
                       std::string_view descriptiveName,
                       std::string_view category);
        ~BuiltinDspNode() override = default;

        BuiltinDspNode(const BuiltinDspNode &) = delete;
        BuiltinDspNode &operator=(const BuiltinDspNode &) = delete;

        void fillInPluginDescription(PluginDescription &desc) const;
        [[nodiscard]] PluginDescription getDescription() const override;

        [[nodiscard]] std::string getName() const override { return nodeName_; }
        [[nodiscard]] int getNumInputChannels() const override { return 2; }
        [[nodiscard]] int getNumOutputChannels() const override { return 2; }
        [[nodiscard]] bool acceptsMidi() const override { return false; }
        [[nodiscard]] bool producesMidi() const override { return false; }
        [[nodiscard]] bool hasEditor() const override { return false; }

        [[nodiscard]] std::vector<PluginParameterInfo> getParameters() const override;
        bool setParameterByName(std::string_view name, float normalizedValue) override;
        bool setPlainParameterByName(std::string_view name, float plainValue);

        [[nodiscard]] std::string getStateBase64() override;
        bool setStateBase64(std::string_view stateBase64) override;

        [[nodiscard]] static int computeUniqueId(std::string_view name) noexcept;

    protected:
        FloatParam *addFloatParam(std::string id,
                                  std::string name,
                                  float minValue,
                                  float maxValue,
                                  float step,
                                  float defaultValue,
                                  std::string label = {});
        ChoiceParam *addChoiceParam(std::string id,
                                    std::string name,
                                    std::vector<std::string> choices,
                                    int defaultIndex = 0);
        BoolParam *addBoolParam(std::string id, std::string name, bool defaultValue = false);

        [[nodiscard]] double currentSampleRate() const noexcept { return sampleRateHz_; }
        void setCurrentSampleRate(double sr) noexcept { sampleRateHz_ = sr > 1.0 ? sr : 48000.0; }

    private:
        [[nodiscard]] BuiltinParamBase *findParamByName(std::string_view name) const noexcept;

        std::string nodeName_;
        std::string nodeDescriptiveName_;
        std::string nodeCategory_;
        int nodeUniqueId_ = 0;
        double sampleRateHz_ = 48000.0;
        std::vector<std::unique_ptr<BuiltinParamBase>> params_;
    };
} // namespace ducks::native::builtin
