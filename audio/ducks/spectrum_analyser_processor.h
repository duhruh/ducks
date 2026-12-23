#pragma once

#include <memory>

#include <juce_audio_processors/juce_audio_processors.h>

#include "spectrum_analyser_slicer.h"

namespace ducks
{
    class SpectrumAnalyserProcessor final : public juce::AudioProcessor
    {
    public:
        SpectrumAnalyserProcessor();
        ~SpectrumAnalyserProcessor() override;

        void prepareToPlay(double, int) override;
        void releaseResources() override;
        void processBlock(juce::AudioSampleBuffer &buffer, juce::MidiBuffer &) override;
        juce::AudioProcessorEditor *createEditor() override;
        [[nodiscard]] bool hasEditor() const override;
        [[nodiscard]] const juce::String getName() const override;
        [[nodiscard]] bool acceptsMidi() const override;
        [[nodiscard]] bool producesMidi() const override;
        [[nodiscard]] double getTailLengthSeconds() const override;
        int getNumPrograms() override;
        int getCurrentProgram() override;
        void setCurrentProgram(int) override;
        const juce::String getProgramName(int) override;
        void changeProgramName(int, const juce::String &) override;
        void getStateInformation(juce::MemoryBlock &destData) override;
        void setStateInformation(const void *data, int sizeInBytes) override;
        [[nodiscard]] std::shared_ptr<SpectrumAnalyserSlicer> getSlicer() const;

    private:
        juce::TimeSliceThread renderThread;
        std::shared_ptr<SpectrumAnalyserSlicer> slicer;
        JUCE_DECLARE_NON_COPYABLE_WITH_LEAK_DETECTOR(SpectrumAnalyserProcessor)
    };
} // namespace ducks