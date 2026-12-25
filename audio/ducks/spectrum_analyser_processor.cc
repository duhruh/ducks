#include "spectrum_analyser_processor.h"

namespace ducks
{
    SpectrumAnalyserProcessor::SpectrumAnalyserProcessor()
        : AudioProcessor(BusesProperties()
                             .withInput("Input", juce::AudioChannelSet::stereo())
                             .withOutput("Output", juce::AudioChannelSet::stereo())),
          renderThread("FFT Render Thread"),
          slicer(std::make_shared<SpectrumAnalyserSlicer>())
    {
        renderThread.addTimeSliceClient(slicer.get());
        renderThread.startThread(juce::Thread::Priority::normal);
    }

    SpectrumAnalyserProcessor::~SpectrumAnalyserProcessor()
    {
        renderThread.removeTimeSliceClient(slicer.get());
        renderThread.stopThread(500);
    }

    void SpectrumAnalyserProcessor::prepareToPlay(double, int) {}
    void SpectrumAnalyserProcessor::releaseResources() {}

    void SpectrumAnalyserProcessor::processBlock(juce::AudioSampleBuffer &buffer, juce::MidiBuffer &)
    {
        const int numChannels = buffer.getNumChannels();
        const int numSamples = buffer.getNumSamples();
        if (numChannels <= 0 || numSamples <= 0)
        {
            return;
        }

        if (numChannels == 1)
        {
            const auto *channelData = buffer.getReadPointer(0);
            for (int i = 0; i < numSamples; ++i)
            {
                slicer->pushNextSampleIntoFifo(channelData[i]);
            }
            return;
        }

        const float *const *channels = buffer.getArrayOfReadPointers();
        const float inv = 1.0f / static_cast<float>(numChannels);
        for (int i = 0; i < numSamples; ++i)
        {
            float sum = 0.0f;
            for (int ch = 0; ch < numChannels; ++ch)
            {
                sum += channels[ch][i];
            }
            slicer->pushNextSampleIntoFifo(sum * inv);
        }
    }

    juce::AudioProcessorEditor *SpectrumAnalyserProcessor::createEditor() { return nullptr; }
    bool SpectrumAnalyserProcessor::hasEditor() const { return false; }
    const juce::String SpectrumAnalyserProcessor::getName() const { return "Spectrum Analyser"; }
    bool SpectrumAnalyserProcessor::acceptsMidi() const { return true; }
    bool SpectrumAnalyserProcessor::producesMidi() const { return true; }
    double SpectrumAnalyserProcessor::getTailLengthSeconds() const { return 0.0; }
    int SpectrumAnalyserProcessor::getNumPrograms() { return 0; }
    int SpectrumAnalyserProcessor::getCurrentProgram() { return 0; }
    void SpectrumAnalyserProcessor::setCurrentProgram(int) {}
    const juce::String SpectrumAnalyserProcessor::getProgramName(int) { return ""; }
    void SpectrumAnalyserProcessor::changeProgramName(int, const juce::String &) {}
    void SpectrumAnalyserProcessor::getStateInformation(juce::MemoryBlock &) {}
    void SpectrumAnalyserProcessor::setStateInformation(const void *, int) {}

    std::shared_ptr<SpectrumAnalyserSlicer> SpectrumAnalyserProcessor::getSlicer() const
    {
        return slicer;
    }
} // namespace ducks
