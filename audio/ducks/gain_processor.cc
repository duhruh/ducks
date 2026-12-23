#include "gain_processor.h"

namespace ducks
{

    GainProcessor::GainProcessor()
        : AudioProcessor(BusesProperties().withInput("Input", juce::AudioChannelSet::stereo()).withOutput("Output", juce::AudioChannelSet::stereo()))
    {
        auto param = std::make_unique<juce::AudioParameterFloat>(juce::ParameterID{"gain", 1},
                                                                 "Gain",
                                                                 0.0f,
                                                                 1.0f,
                                                                 0.5f);
        gain = param.get();
        addParameter(param.release());
    }
    void GainProcessor::prepareToPlay(double, int)
    {
    }
    void GainProcessor::releaseResources()
    {
    }
    void GainProcessor::processBlock(juce::AudioSampleBuffer &buffer, juce::MidiBuffer &)
    {
        buffer.applyGain(*gain);
    }
    juce::AudioProcessorEditor *GainProcessor::createEditor()
    {
        return new juce::GenericAudioProcessorEditor(*this);
    }
    bool GainProcessor::hasEditor() const
    {
        return true;
    }
    const juce::String GainProcessor::getName() const
    {
        return "Gain Processor";
    }
    bool GainProcessor::acceptsMidi() const
    {
        return false;
    }
    bool GainProcessor::producesMidi() const
    {
        return false;
    }
    double GainProcessor::getTailLengthSeconds() const
    {
        return 0;
    }
    int GainProcessor::getNumPrograms()
    {
        return 1;
    }
    int GainProcessor::getCurrentProgram()
    {
        return 0;
    }
    void GainProcessor::setCurrentProgram(int)
    {
    }
    const juce::String GainProcessor::getProgramName(int)
    {
        return {};
    }
    void GainProcessor::changeProgramName(int, const juce::String &)
    {
    }
    void GainProcessor::getStateInformation(juce::MemoryBlock &destData)
    {
        juce::MemoryOutputStream(destData, true).writeFloat(*gain);
    }
    void GainProcessor::setStateInformation(const void *data, int sizeInBytes)
    {
        *gain = juce::MemoryInputStream(data, static_cast<size_t>(sizeInBytes), false).readFloat();
    }
} // namespace ducks