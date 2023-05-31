
#include "spectrum_analyser_processor.h"

namespace ducks
{

    SpectrumAnalyserProcessor::SpectrumAnalyserProcessor()
        : renderThread("FFT Render Thread"),
          slicer(std::make_shared<SpectrumAnalyserSlicer>()),
          AudioProcessor(BusesProperties().withInput("Input", juce::AudioChannelSet::stereo()).withOutput("Output", juce::AudioChannelSet::stereo()))
    {
        renderThread.addTimeSliceClient(slicer.get());
        renderThread.startThread(juce::Thread::Priority::highest);
    }
    SpectrumAnalyserProcessor::~SpectrumAnalyserProcessor()
    {
        renderThread.removeTimeSliceClient(slicer.get());
        renderThread.stopThread(500);
    }

    void SpectrumAnalyserProcessor::prepareToPlay(double newSampleRate, int samplesPerBlock)
    {
    }
    void SpectrumAnalyserProcessor::releaseResources()
    {
    }
    void SpectrumAnalyserProcessor::processBlock(juce::AudioSampleBuffer &buffer, juce::MidiBuffer &)
    {
        if (buffer.getNumChannels() > 0)
        {
            auto *channelData = buffer.getReadPointer(0);

            for (auto i = 0; i < buffer.getNumSamples(); ++i)
                slicer->pushNextSampleIntoFifo(channelData[i]);
        }
    }
    juce::AudioProcessorEditor *SpectrumAnalyserProcessor::createEditor()
    {
        return nullptr;
    }
    bool SpectrumAnalyserProcessor::hasEditor() const
    {
        return false;
    }
    const juce::String SpectrumAnalyserProcessor::getName() const
    {
        return "Spectrum Analyser";
    }
    bool SpectrumAnalyserProcessor::acceptsMidi() const
    {
        return true;
    }
    bool SpectrumAnalyserProcessor::producesMidi() const
    {
        return true;
    }
    double SpectrumAnalyserProcessor::getTailLengthSeconds() const
    {
        return 0.0;
    }
    int SpectrumAnalyserProcessor::getNumPrograms()
    {
        return 0;
    }
    int SpectrumAnalyserProcessor::getCurrentProgram()
    {
        return 0;
    }
    void SpectrumAnalyserProcessor::setCurrentProgram(int)
    {
    }
    const juce::String SpectrumAnalyserProcessor::getProgramName(int)
    {
        return "";
    }
    void SpectrumAnalyserProcessor::changeProgramName(int, const juce::String &)
    {
    }
    void SpectrumAnalyserProcessor::getStateInformation(juce::MemoryBlock &destData)
    {
    }
    void SpectrumAnalyserProcessor::setStateInformation(const void *data, int sizeInBytes)
    {
    }

    std::shared_ptr<SpectrumAnalyserSlicer> SpectrumAnalyserProcessor::getSlicer()
    {
        return slicer;
    }

} // namespace ducks
