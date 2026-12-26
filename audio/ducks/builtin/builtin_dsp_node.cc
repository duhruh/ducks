#include "builtin_dsp_node.h"

#include <cstdint>

namespace ducks::builtin
{
    int BuiltinDspNode::computeUniqueId(std::string_view name) noexcept
    {
        constexpr std::uint32_t kFnvOffsetBasis = 0x811c9dc5u;
        constexpr std::uint32_t kFnvPrime = 0x01000193u;
        std::uint32_t hash = kFnvOffsetBasis;
        for (char ch : name)
        {
            hash ^= static_cast<unsigned char>(ch);
            hash *= kFnvPrime;
        }
        return static_cast<int>(hash & 0x7fffffffu);
    }

    BuiltinDspNode::BuiltinDspNode(std::string_view name,
                                   std::string_view descriptiveName,
                                   std::string_view category)
        : AudioPluginInstance(BusesProperties()
                                  .withInput("Input", juce::AudioChannelSet::stereo(), true)
                                  .withOutput("Output", juce::AudioChannelSet::stereo(), true)),
          nodeName(name),
          nodeDescriptiveName(descriptiveName),
          nodeCategory(category),
          nodeUniqueId(computeUniqueId(name))
    {
    }

    void BuiltinDspNode::fillInPluginDescription(juce::PluginDescription &desc) const
    {
        desc.name = nodeName;
        desc.descriptiveName = nodeDescriptiveName;
        desc.pluginFormatName = "Ducks";
        desc.manufacturerName = "Ducks Audio";
        desc.category = nodeCategory;
        desc.version = "1.0.0";
        desc.fileOrIdentifier = "ducks://builtin/" + nodeName;
        desc.uniqueId = nodeUniqueId;
        desc.isInstrument = false;
        desc.numInputChannels = 2;
        desc.numOutputChannels = 2;
        desc.hasSharedContainer = false;
    }

    void BuiltinDspNode::getStateInformation(juce::MemoryBlock &destData)
    {
        juce::XmlElement root("DucksBuiltinState");
        root.setAttribute("name", juce::String(nodeName));
        for (auto *param : getParameters())
        {
            if (param == nullptr)
            {
                continue;
            }
            auto *child = root.createNewChildElement("Param");
            child->setAttribute("name", param->getName(100));
            child->setAttribute("value", static_cast<double>(param->getValue()));
        }
        copyXmlToBinary(root, destData);
    }

    void BuiltinDspNode::setStateInformation(const void *data, int sizeInBytes)
    {
        if (data == nullptr || sizeInBytes <= 0)
        {
            return;
        }
        auto xml = getXmlFromBinary(data, sizeInBytes);
        if (xml == nullptr || !xml->hasTagName("DucksBuiltinState"))
        {
            return;
        }

        for (auto *child : xml->getChildIterator())
        {
            if (child == nullptr || !child->hasTagName("Param"))
            {
                continue;
            }
            const auto paramName = child->getStringAttribute("name");
            const float value = static_cast<float>(child->getDoubleAttribute("value", 0.0));
            for (auto *param : getParameters())
            {
                if (param != nullptr && param->getName(100) == paramName)
                {
                    param->setValue(juce::jlimit(0.0f, 1.0f, value));
                    break;
                }
            }
        }
    }

    juce::AudioProcessorEditor *BuiltinDspNode::createEditor() { return nullptr; }
    bool BuiltinDspNode::hasEditor() const { return false; }
    const juce::String BuiltinDspNode::getName() const { return nodeName; }
    bool BuiltinDspNode::acceptsMidi() const { return false; }
    bool BuiltinDspNode::producesMidi() const { return false; }
    double BuiltinDspNode::getTailLengthSeconds() const { return 0.0; }
    int BuiltinDspNode::getNumPrograms() { return 1; }
    int BuiltinDspNode::getCurrentProgram() { return 0; }
    void BuiltinDspNode::setCurrentProgram(int) {}
    const juce::String BuiltinDspNode::getProgramName(int) { return {}; }
    void BuiltinDspNode::changeProgramName(int, const juce::String &) {}
} // namespace ducks::builtin
