#pragma once

#include <algorithm>
#include <cmath>

namespace ducks::native::builtin
{
    struct BiquadCoeffs
    {
        float b0 = 1.0f;
        float b1 = 0.0f;
        float b2 = 0.0f;
        float a1 = 0.0f;
        float a2 = 0.0f;

        [[nodiscard]] static BiquadCoeffs makeHighPass(double sampleRate, float freqHz, float q) noexcept
        {
            const double sr = sampleRate > 1.0 ? sampleRate : 48000.0;
            const double f = std::clamp(static_cast<double>(freqHz), 1.0, sr * 0.49);
            const double qv = std::max(0.05, static_cast<double>(q));
            const double w0 = 6.28318530717958647692 * f / sr;
            const double cosw = std::cos(w0);
            const double sinw = std::sin(w0);
            const double alpha = sinw / (2.0 * qv);

            const double b0 = (1.0 + cosw) * 0.5;
            const double b1 = -(1.0 + cosw);
            const double b2 = (1.0 + cosw) * 0.5;
            const double a0 = 1.0 + alpha;
            const double a1 = -2.0 * cosw;
            const double a2 = 1.0 - alpha;

            return normalize(b0, b1, b2, a0, a1, a2);
        }

        [[nodiscard]] static BiquadCoeffs makeLowShelf(double sampleRate,
                                                       float freqHz,
                                                       float q,
                                                       float gainLinear) noexcept
        {
            const double sr = sampleRate > 1.0 ? sampleRate : 48000.0;
            const double f = std::clamp(static_cast<double>(freqHz), 1.0, sr * 0.49);
            const double qv = std::max(0.05, static_cast<double>(q));
            const double A = std::sqrt(std::max(1e-6, static_cast<double>(gainLinear)));
            const double w0 = 6.28318530717958647692 * f / sr;
            const double cosw = std::cos(w0);
            const double sinw = std::sin(w0);
            const double alpha = sinw / (2.0 * qv);
            const double twoSqrtAAlpha = 2.0 * std::sqrt(A) * alpha;

            const double b0 = A * ((A + 1.0) - (A - 1.0) * cosw + twoSqrtAAlpha);
            const double b1 = 2.0 * A * ((A - 1.0) - (A + 1.0) * cosw);
            const double b2 = A * ((A + 1.0) - (A - 1.0) * cosw - twoSqrtAAlpha);
            const double a0 = (A + 1.0) + (A - 1.0) * cosw + twoSqrtAAlpha;
            const double a1 = -2.0 * ((A - 1.0) + (A + 1.0) * cosw);
            const double a2 = (A + 1.0) + (A - 1.0) * cosw - twoSqrtAAlpha;

            return normalize(b0, b1, b2, a0, a1, a2);
        }

        [[nodiscard]] static BiquadCoeffs makePeakFilter(double sampleRate,
                                                         float freqHz,
                                                         float q,
                                                         float gainLinear) noexcept
        {
            const double sr = sampleRate > 1.0 ? sampleRate : 48000.0;
            const double f = std::clamp(static_cast<double>(freqHz), 1.0, sr * 0.49);
            const double qv = std::max(0.05, static_cast<double>(q));
            const double A = std::sqrt(std::max(1e-6, static_cast<double>(gainLinear)));
            const double w0 = 6.28318530717958647692 * f / sr;
            const double cosw = std::cos(w0);
            const double sinw = std::sin(w0);
            const double alpha = sinw / (2.0 * qv);

            const double b0 = 1.0 + alpha * A;
            const double b1 = -2.0 * cosw;
            const double b2 = 1.0 - alpha * A;
            const double a0 = 1.0 + alpha / A;
            const double a1 = -2.0 * cosw;
            const double a2 = 1.0 - alpha / A;

            return normalize(b0, b1, b2, a0, a1, a2);
        }

        [[nodiscard]] static BiquadCoeffs makeHighShelf(double sampleRate,
                                                        float freqHz,
                                                        float q,
                                                        float gainLinear) noexcept
        {
            const double sr = sampleRate > 1.0 ? sampleRate : 48000.0;
            const double f = std::clamp(static_cast<double>(freqHz), 1.0, sr * 0.49);
            const double qv = std::max(0.05, static_cast<double>(q));
            const double A = std::sqrt(std::max(1e-6, static_cast<double>(gainLinear)));
            const double w0 = 6.28318530717958647692 * f / sr;
            const double cosw = std::cos(w0);
            const double sinw = std::sin(w0);
            const double alpha = sinw / (2.0 * qv);
            const double twoSqrtAAlpha = 2.0 * std::sqrt(A) * alpha;

            const double b0 = A * ((A + 1.0) + (A - 1.0) * cosw + twoSqrtAAlpha);
            const double b1 = -2.0 * A * ((A - 1.0) + (A + 1.0) * cosw);
            const double b2 = A * ((A + 1.0) + (A - 1.0) * cosw - twoSqrtAAlpha);
            const double a0 = (A + 1.0) - (A - 1.0) * cosw + twoSqrtAAlpha;
            const double a1 = 2.0 * ((A - 1.0) - (A + 1.0) * cosw);
            const double a2 = (A + 1.0) - (A - 1.0) * cosw - twoSqrtAAlpha;

            return normalize(b0, b1, b2, a0, a1, a2);
        }

        // Constant 0 dB peak gain band-pass filter (RBJ Audio EQ Cookbook).
        [[nodiscard]] static BiquadCoeffs makeBandPass(double sampleRate, float freqHz, float q) noexcept
        {
            const double sr = sampleRate > 1.0 ? sampleRate : 48000.0;
            const double f = std::clamp(static_cast<double>(freqHz), 1.0, sr * 0.49);
            const double qv = std::max(0.05, static_cast<double>(q));
            const double w0 = 6.28318530717958647692 * f / sr;
            const double cosw = std::cos(w0);
            const double sinw = std::sin(w0);
            const double alpha = sinw / (2.0 * qv);

            const double b0 = alpha;
            const double b1 = 0.0;
            const double b2 = -alpha;
            const double a0 = 1.0 + alpha;
            const double a1 = -2.0 * cosw;
            const double a2 = 1.0 - alpha;

            return normalize(b0, b1, b2, a0, a1, a2);
        }

    private:
        [[nodiscard]] static BiquadCoeffs normalize(double b0,
                                                    double b1,
                                                    double b2,
                                                    double a0,
                                                    double a1,
                                                    double a2) noexcept
        {
            if (std::abs(a0) < 1e-12)
            {
                return {};
            }
            const double invA0 = 1.0 / a0;
            BiquadCoeffs c;
            c.b0 = static_cast<float>(b0 * invA0);
            c.b1 = static_cast<float>(b1 * invA0);
            c.b2 = static_cast<float>(b2 * invA0);
            c.a1 = static_cast<float>(a1 * invA0);
            c.a2 = static_cast<float>(a2 * invA0);
            return c;
        }
    };

    // Transposed Direct Form II biquad filter with denormal protection.
    class BiquadFilter final
    {
    public:
        void setCoeffs(const BiquadCoeffs &c) noexcept { coeffs_ = c; }
        [[nodiscard]] const BiquadCoeffs &getCoeffs() const noexcept { return coeffs_; }

        void reset() noexcept
        {
            z1_ = 0.0f;
            z2_ = 0.0f;
        }

        [[nodiscard]] float processSample(float x) noexcept
        {
            const float y = coeffs_.b0 * x + z1_;
            z1_ = coeffs_.b1 * x - coeffs_.a1 * y + z2_;
            z2_ = coeffs_.b2 * x - coeffs_.a2 * y;

            if (std::abs(z1_) < 1e-20f)
            {
                z1_ = 0.0f;
            }
            if (std::abs(z2_) < 1e-20f)
            {
                z2_ = 0.0f;
            }
            return y;
        }

    private:
        BiquadCoeffs coeffs_{};
        float z1_ = 0.0f;
        float z2_ = 0.0f;
    };

    // Linear parameter value smoother matching juce::SmoothedValue<T, Linear>.
    template <typename T>
    class SmoothedValue final
    {
    public:
        void reset(double sampleRate, double rampLengthSeconds) noexcept
        {
            const double sr = sampleRate > 1.0 ? sampleRate : 48000.0;
            stepsToTarget_ = std::max(0, static_cast<int>(std::floor(rampLengthSeconds * sr)));
            countdown_ = 0;
            step_ = T(0);
            current_ = target_;
        }

        void setCurrentAndTargetValue(T value) noexcept
        {
            current_ = value;
            target_ = value;
            step_ = T(0);
            countdown_ = 0;
        }

        void setTargetValue(T newTarget) noexcept
        {
            if (newTarget == target_)
            {
                return;
            }
            target_ = newTarget;
            if (stepsToTarget_ <= 0)
            {
                current_ = target_;
                countdown_ = 0;
                step_ = T(0);
                return;
            }
            countdown_ = stepsToTarget_;
            step_ = (target_ - current_) / static_cast<T>(countdown_);
        }

        [[nodiscard]] T getNextValue() noexcept
        {
            if (countdown_ <= 0)
            {
                return target_;
            }
            --countdown_;
            if (countdown_ == 0)
            {
                current_ = target_;
            }
            else
            {
                current_ += step_;
            }
            return current_;
        }

        [[nodiscard]] T getCurrentValue() const noexcept { return current_; }
        [[nodiscard]] T getTargetValue() const noexcept { return target_; }
        [[nodiscard]] bool isSmoothing() const noexcept { return countdown_ > 0; }

    private:
        T current_ = T(0);
        T target_ = T(0);
        T step_ = T(0);
        int stepsToTarget_ = 0;
        int countdown_ = 0;
    };
} // namespace ducks::native::builtin
