#include "mic_check.h"

#include <algorithm>
#include <cmath>
#include <cstring>

namespace ducks
{
    namespace
    {
        constexpr float kSilenceDb = -100.0f;
    } // namespace

    MicCheckProcessor::MicCheckProcessor()
        : AudioProcessor(BusesProperties()
                             .withInput("Input", juce::AudioChannelSet::stereo(), true)
                             .withOutput("Output", juce::AudioChannelSet::stereo(), true))
    {
        dryBuffer_.clear();
    }

    const char *MicCheckProcessor::phaseToString(MicCheckPhase phase) noexcept
    {
        switch (phase)
        {
        case MicCheckPhase::Idle:
            return "idle";
        case MicCheckPhase::Recording:
            return "recording";
        case MicCheckPhase::Ready:
            return "ready";
        case MicCheckPhase::Looping:
            return "looping";
        case MicCheckPhase::Calibrating:
            return "calibrating";
        case MicCheckPhase::Calibrated:
            return "calibrated";
        }
        return "idle";
    }

    float MicCheckProcessor::linearToDb(float linear) noexcept
    {
        if (linear <= 1e-5f)
        {
            return kSilenceDb;
        }
        return std::max(kSilenceDb, 20.0f * std::log10(linear));
    }

    void MicCheckProcessor::startRecord()
    {
        std::lock_guard<std::mutex> lock(mutex_);
        dryBuffer_.clear();
        recordPos_ = 0;
        playPos_ = 0;
        recordedFrames_ = 0;
        hasRecording_ = false;
        phase_ = MicCheckPhase::Recording;
    }

    bool MicCheckProcessor::startLoop()
    {
        std::lock_guard<std::mutex> lock(mutex_);
        if (!hasRecording_ || recordedFrames_ <= 0)
        {
            return false;
        }
        playPos_ = 0;
        phase_ = MicCheckPhase::Looping;
        return true;
    }

    void MicCheckProcessor::startCalibrate()
    {
        std::lock_guard<std::mutex> lock(mutex_);
        dryBuffer_.clear();
        recordPos_ = 0;
        playPos_ = 0;
        recordedFrames_ = 0;
        hasRecording_ = false;

        noiseSumSq_ = 0.0;
        noiseSamples_ = 0;
        speechSumSq_ = 0.0;
        speechSamples_ = 0;
        speechPeak_ = 0.0f;

        phase_ = MicCheckPhase::Calibrating;
    }

    void MicCheckProcessor::stop()
    {
        std::lock_guard<std::mutex> lock(mutex_);
        if (hasRecording_ && recordedFrames_ > 0)
        {
            phase_ = MicCheckPhase::Ready;
        }
        else
        {
            phase_ = MicCheckPhase::Idle;
        }
    }

    MicCheckPhase MicCheckProcessor::getPhase() const
    {
        std::lock_guard<std::mutex> lock(mutex_);
        return phase_;
    }

    MicCheckStatus MicCheckProcessor::getStatus() const
    {
        std::lock_guard<std::mutex> lock(mutex_);
        MicCheckStatus status;
        status.phase = phaseToString(phase_);
        status.durationSec = sampleRate_ > 0.0
                                 ? static_cast<float>(static_cast<double>(maxFrames_) / sampleRate_)
                                 : static_cast<float>(kDurationSeconds);
        switch (phase_)
        {
        case MicCheckPhase::Idle:
            status.progress = 0.0f;
            break;
        case MicCheckPhase::Recording:
        case MicCheckPhase::Calibrating:
            status.progress = maxFrames_ > 0
                                  ? std::clamp(static_cast<float>(recordPos_) / static_cast<float>(maxFrames_), 0.0f, 1.0f)
                                  : 0.0f;
            break;
        case MicCheckPhase::Looping:
            status.progress = recordedFrames_ > 0
                                  ? std::clamp(static_cast<float>(playPos_) / static_cast<float>(recordedFrames_), 0.0f, 1.0f)
                                  : 0.0f;
            break;
        case MicCheckPhase::Ready:
        case MicCheckPhase::Calibrated:
            status.progress = 1.0f;
            break;
        }
        status.noiseFloorDb = noiseFloorDb_;
        status.speechRmsDb = speechRmsDb_;
        status.speechPeakDb = speechPeakDb_;
        status.suggestedGateThresholdDb = suggestedGateThresholdDb_;
        status.suggestedCompThresholdDb = suggestedCompThresholdDb_;
        status.suggestedCompMakeupDb = suggestedCompMakeupDb_;
        status.suggestedDenoiseStrength = suggestedDenoiseStrength_;
        status.hasRecording = hasRecording_;
        return status;
    }

    void MicCheckProcessor::finalizeCalibrationLocked()
    {
        const double noiseRms = noiseSamples_ > 0
                                    ? std::sqrt(noiseSumSq_ / static_cast<double>(noiseSamples_))
                                    : 0.0;
        const double speechRms = speechSamples_ > 0
                                     ? std::sqrt(speechSumSq_ / static_cast<double>(speechSamples_))
                                     : 0.0;

        noiseFloorDb_ = linearToDb(static_cast<float>(noiseRms));
        speechRmsDb_ = linearToDb(static_cast<float>(speechRms));
        speechPeakDb_ = linearToDb(speechPeak_);

        suggestedGateThresholdDb_ = std::clamp(noiseFloorDb_ + 8.0f, -60.0f, -25.0f);
        suggestedCompThresholdDb_ = std::clamp(speechRmsDb_ - 6.0f, -36.0f, -12.0f);
        suggestedCompMakeupDb_ = std::clamp(-14.0f - speechRmsDb_, 0.0f, 14.0f);
        suggestedDenoiseStrength_ = noiseFloorDb_ > -48.0f
                                        ? 90.0f
                                        : (noiseFloorDb_ > -58.0f ? 72.0f : 50.0f);

        recordedFrames_ = maxFrames_;
        hasRecording_ = true;
        playPos_ = 0;
        phase_ = MicCheckPhase::Calibrated;
    }

    void MicCheckProcessor::prepareToPlay(double sampleRate, int)
    {
        std::lock_guard<std::mutex> lock(mutex_);
        const double sr = sampleRate > 1.0 ? sampleRate : kDefaultSampleRate;
        const int nextMaxFrames = std::max(1, static_cast<int>(std::llround(sr * kDurationSeconds)));
        const int nextNoiseFrames = std::clamp(
            static_cast<int>(std::llround(sr * kNoiseWindowSeconds)), 0, nextMaxFrames);

        if (std::abs(sr - sampleRate_) > 0.5 || dryBuffer_.getNumSamples() != nextMaxFrames)
        {
            sampleRate_ = sr;
            maxFrames_ = nextMaxFrames;
            noiseFrames_ = nextNoiseFrames;
            dryBuffer_.setSize(2, maxFrames_, false, true, false);
            dryBuffer_.clear();
            recordPos_ = 0;
            playPos_ = 0;
            recordedFrames_ = 0;
            hasRecording_ = false;
            noiseSumSq_ = 0.0;
            noiseSamples_ = 0;
            speechSumSq_ = 0.0;
            speechSamples_ = 0;
            speechPeak_ = 0.0f;
            phase_ = MicCheckPhase::Idle;
        }
    }

    void MicCheckProcessor::releaseResources() {}

    void MicCheckProcessor::processBlock(juce::AudioBuffer<float> &buffer, juce::MidiBuffer &)
    {
        juce::ScopedNoDenormals noDenormals;

        const int numChannels = buffer.getNumChannels();
        const int numSamples = buffer.getNumSamples();
        if (numChannels <= 0 || numSamples <= 0)
        {
            return;
        }

        std::lock_guard<std::mutex> lock(mutex_);

        if (phase_ == MicCheckPhase::Recording || phase_ == MicCheckPhase::Calibrating)
        {
            const int remaining = std::max(0, maxFrames_ - recordPos_);
            const int toCopy = std::min(numSamples, remaining);
            const float *inL = buffer.getReadPointer(0);
            const float *inR = (numChannels > 1) ? buffer.getReadPointer(1) : inL;
            float *dstL = dryBuffer_.getWritePointer(0);
            float *dstR = dryBuffer_.getWritePointer(1);

            for (int i = 0; i < toCopy; ++i)
            {
                const int writeIdx = recordPos_ + i;
                const float sl = inL[i];
                const float sr = inR[i];
                dstL[writeIdx] = sl;
                dstR[writeIdx] = sr;

                if (phase_ == MicCheckPhase::Calibrating)
                {
                    if (writeIdx < noiseFrames_)
                    {
                        noiseSumSq_ += static_cast<double>(sl) * static_cast<double>(sl) +
                                       static_cast<double>(sr) * static_cast<double>(sr);
                        noiseSamples_ += 2;
                    }
                    else
                    {
                        speechSumSq_ += static_cast<double>(sl) * static_cast<double>(sl) +
                                        static_cast<double>(sr) * static_cast<double>(sr);
                        speechSamples_ += 2;
                        speechPeak_ = std::max(speechPeak_, std::max(std::abs(sl), std::abs(sr)));
                    }
                }
            }

            recordPos_ += toCopy;
            if (recordPos_ >= maxFrames_)
            {
                if (phase_ == MicCheckPhase::Calibrating)
                {
                    finalizeCalibrationLocked();
                }
                else
                {
                    recordedFrames_ = maxFrames_;
                    hasRecording_ = true;
                    playPos_ = 0;
                    phase_ = MicCheckPhase::Ready;
                }
            }
            return;
        }

        if (phase_ == MicCheckPhase::Looping && hasRecording_ && recordedFrames_ > 0)
        {
            const float *srcL = dryBuffer_.getReadPointer(0);
            const float *srcR = dryBuffer_.getReadPointer(1);
            float *outL = buffer.getWritePointer(0);
            float *outR = (numChannels > 1) ? buffer.getWritePointer(1) : nullptr;

            for (int i = 0; i < numSamples; ++i)
            {
                outL[i] = srcL[playPos_];
                if (outR != nullptr)
                {
                    outR[i] = srcR[playPos_];
                }
                playPos_ = (playPos_ + 1) % recordedFrames_;
            }
            for (int ch = 2; ch < numChannels; ++ch)
            {
                buffer.clear(ch, 0, numSamples);
            }
        }
    }

    juce::AudioProcessorEditor *MicCheckProcessor::createEditor()
    {
        return nullptr;
    }

    bool MicCheckProcessor::hasEditor() const
    {
        return false;
    }

    const juce::String MicCheckProcessor::getName() const
    {
        return kName;
    }

    bool MicCheckProcessor::acceptsMidi() const
    {
        return false;
    }

    bool MicCheckProcessor::producesMidi() const
    {
        return false;
    }

    double MicCheckProcessor::getTailLengthSeconds() const
    {
        return 0.0;
    }

    int MicCheckProcessor::getNumPrograms()
    {
        return 1;
    }

    int MicCheckProcessor::getCurrentProgram()
    {
        return 0;
    }

    void MicCheckProcessor::setCurrentProgram(int) {}

    const juce::String MicCheckProcessor::getProgramName(int)
    {
        return {};
    }

    void MicCheckProcessor::changeProgramName(int, const juce::String &) {}

    void MicCheckProcessor::getStateInformation(juce::MemoryBlock &) {}

    void MicCheckProcessor::setStateInformation(const void *, int) {}
} // namespace ducks
