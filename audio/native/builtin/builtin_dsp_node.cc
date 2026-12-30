#include "audio/native/builtin/builtin_dsp_node.h"

#include <cstdio>
#include <cstdlib>
#include <cstring>
#include <string>

#include "audio/native/base64.h"

namespace ducks::native::builtin
{
    namespace
    {
        bool parseFloatString(std::string_view sv, float &out) noexcept
        {
            if (sv.empty())
            {
                return false;
            }
            std::string tmp(sv);
            char *endPtr = nullptr;
            const float val = std::strtof(tmp.c_str(), &endPtr);
            if (endPtr == tmp.c_str() || !std::isfinite(val))
            {
                return false;
            }
            out = val;
            return true;
        }

        // Backward-compatibility parser for v0.7.0 JUCE XML binary state:
        // <DucksBuiltinState name="..."><Param name="..." value="..."/>...</DucksBuiltinState>
        bool tryApplyLegacyXmlState(std::string_view xmlText, BuiltinDspNode &node)
        {
            if (xmlText.find("DucksBuiltinState") == std::string_view::npos)
            {
                return false;
            }
            bool anyApplied = false;
            std::size_t pos = 0;
            while ((pos = xmlText.find("<Param", pos)) != std::string_view::npos)
            {
                const std::size_t tagEnd = xmlText.find('>', pos);
                if (tagEnd == std::string_view::npos)
                {
                    break;
                }
                const std::string_view tag = xmlText.substr(pos, tagEnd - pos);
                pos = tagEnd + 1;

                auto extractAttr = [tag](std::string_view attrName) -> std::string_view {
                    const std::string key = std::string(attrName) + "=\"";
                    const std::size_t kPos = tag.find(key);
                    if (kPos == std::string_view::npos)
                    {
                        return {};
                    }
                    const std::size_t valStart = kPos + key.size();
                    const std::size_t valEnd = tag.find('"', valStart);
                    if (valEnd == std::string_view::npos)
                    {
                        return {};
                    }
                    return tag.substr(valStart, valEnd - valStart);
                };

                const auto pName = extractAttr("name");
                const auto pVal = extractAttr("value");
                float parsed = 0.0f;
                if (!pName.empty() && parseFloatString(pVal, parsed))
                {
                    if (node.setParameterByName(pName, parsed))
                    {
                        anyApplied = true;
                    }
                }
            }
            return anyApplied;
        }
    } // namespace

    int BuiltinDspNode::computeUniqueId(std::string_view name) noexcept
    {
        return static_cast<int>(fnv1a32(name) & 0x7fffffffu);
    }

    BuiltinDspNode::BuiltinDspNode(std::string_view name,
                                   std::string_view descriptiveName,
                                   std::string_view category)
        : nodeName_(name),
          nodeDescriptiveName_(descriptiveName),
          nodeCategory_(category),
          nodeUniqueId_(computeUniqueId(name))
    {
    }

    void BuiltinDspNode::fillInPluginDescription(PluginDescription &desc) const
    {
        desc.name = nodeName_;
        desc.descriptiveName = nodeDescriptiveName_;
        desc.pluginFormatName = "Ducks";
        desc.manufacturerName = "Ducks Audio";
        desc.category = nodeCategory_;
        desc.version = "1.0.0";
        desc.fileOrIdentifier = "ducks://builtin/" + nodeName_;
        desc.uniqueId = nodeUniqueId_;
        desc.isInstrument = false;
        desc.numInputChannels = 2;
        desc.numOutputChannels = 2;
        desc.hasSharedContainer = false;
    }

    PluginDescription BuiltinDspNode::getDescription() const
    {
        PluginDescription desc;
        fillInPluginDescription(desc);
        return desc;
    }

    FloatParam *BuiltinDspNode::addFloatParam(std::string id,
                                              std::string name,
                                              float minValue,
                                              float maxValue,
                                              float step,
                                              float defaultValue,
                                              std::string label)
    {
        auto p = std::make_unique<FloatParam>(
            std::move(id), std::move(name), minValue, maxValue, step, defaultValue, std::move(label));
        auto *raw = p.get();
        params_.push_back(std::move(p));
        return raw;
    }

    ChoiceParam *BuiltinDspNode::addChoiceParam(std::string id,
                                                std::string name,
                                                std::vector<std::string> choices,
                                                int defaultIndex)
    {
        auto p = std::make_unique<ChoiceParam>(std::move(id), std::move(name), std::move(choices), defaultIndex);
        auto *raw = p.get();
        params_.push_back(std::move(p));
        return raw;
    }

    BoolParam *BuiltinDspNode::addBoolParam(std::string id, std::string name, bool defaultValue)
    {
        auto p = std::make_unique<BoolParam>(std::move(id), std::move(name), defaultValue);
        auto *raw = p.get();
        params_.push_back(std::move(p));
        return raw;
    }

    BuiltinParamBase *BuiltinDspNode::findParamByName(std::string_view name) const noexcept
    {
        for (const auto &p : params_)
        {
            if (p != nullptr && (p->name() == name || p->id() == name))
            {
                return p.get();
            }
        }
        return nullptr;
    }

    std::vector<PluginParameterInfo> BuiltinDspNode::getParameters() const
    {
        std::vector<PluginParameterInfo> out;
        out.reserve(params_.size());
        for (const auto &p : params_)
        {
            if (p != nullptr)
            {
                out.push_back(p->toInfo());
            }
        }
        return out;
    }

    bool BuiltinDspNode::setParameterByName(std::string_view name, float normalizedValue)
    {
        auto *p = findParamByName(name);
        if (p == nullptr)
        {
            return false;
        }
        p->setNormalized(normalizedValue);
        return true;
    }

    bool BuiltinDspNode::setPlainParameterByName(std::string_view name, float plainValue)
    {
        auto *p = findParamByName(name);
        if (p == nullptr)
        {
            return false;
        }
        p->setPlainValue(plainValue);
        return true;
    }

    std::string BuiltinDspNode::getStateBase64()
    {
        std::string text;
        text.reserve(128);
        text += "DKBI\n";
        char numBuf[32]{};
        for (const auto &p : params_)
        {
            if (p == nullptr)
            {
                continue;
            }
            const float val = p->getNormalized();
            std::snprintf(numBuf, sizeof(numBuf), "%.9g", static_cast<double>(val));
            text.append(p->name());
            text.push_back('=');
            text.append(numBuf);
            text.push_back('\n');
        }
        return base64Encode(reinterpret_cast<const uint8_t *>(text.data()), text.size());
    }

    bool BuiltinDspNode::setStateBase64(std::string_view stateBase64)
    {
        if (stateBase64.empty())
        {
            return false;
        }
        const auto bytes = base64Decode(stateBase64);
        if (bytes.empty())
        {
            return false;
        }

        const std::string_view payload(reinterpret_cast<const char *>(bytes.data()), bytes.size());

        // Native DKBI key=value format
        if (payload.size() >= 5 && payload.substr(0, 5) == "DKBI\n")
        {
            std::size_t pos = 5;
            while (pos < payload.size())
            {
                std::size_t lineEnd = payload.find('\n', pos);
                if (lineEnd == std::string_view::npos)
                {
                    lineEnd = payload.size();
                }
                std::string_view line = payload.substr(pos, lineEnd - pos);
                if (!line.empty() && line.back() == '\r')
                {
                    line.remove_suffix(1);
                }
                pos = lineEnd + 1;

                const std::size_t eq = line.find('=');
                if (eq == std::string_view::npos)
                {
                    continue;
                }
                const std::string_view key = line.substr(0, eq);
                const std::string_view valStr = line.substr(eq + 1);
                float parsed = 0.0f;
                if (parseFloatString(valStr, parsed))
                {
                    setParameterByName(key, parsed);
                }
            }
            return true;
        }

        // Legacy v0.7.0 JUCE copyXmlToBinary format (magic 0x21324356 LE + 4-byte length + UTF-8 XML)
        if (bytes.size() > 8 &&
            bytes[0] == 0x56 && bytes[1] == 0x43 && bytes[2] == 0x32 && bytes[3] == 0x21)
        {
            const std::string_view xmlPart(reinterpret_cast<const char *>(bytes.data() + 8), bytes.size() - 8);
            return tryApplyLegacyXmlState(xmlPart, *this);
        }

        // Raw XML fallback
        if (payload.find("<DucksBuiltinState") != std::string_view::npos)
        {
            return tryApplyLegacyXmlState(payload, *this);
        }

        return false;
    }
} // namespace ducks::native::builtin
