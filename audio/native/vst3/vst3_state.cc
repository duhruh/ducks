#include "audio/native/vst3/vst3_state.h"

#include <algorithm>
#include <cctype>
#include <cstring>
#include <limits>

#include "audio/native/base64.h"

namespace ducks::native
{
    namespace
    {
        constexpr uint32_t kJuceXmlBinaryMagic = 0x21324356u;
        constexpr size_t kVstPresetHeaderSize = 48;
        constexpr size_t kVstPresetEntrySize = 20;
        constexpr int32_t kMaxVstPresetEntries = 4096;

        [[nodiscard]] uint32_t readU32LE(const uint8_t *p) noexcept
        {
            return static_cast<uint32_t>(p[0]) |
                   (static_cast<uint32_t>(p[1]) << 8) |
                   (static_cast<uint32_t>(p[2]) << 16) |
                   (static_cast<uint32_t>(p[3]) << 24);
        }

        [[nodiscard]] int64_t readI64LE(const uint8_t *p) noexcept
        {
            uint64_t v = 0;
            for (int i = 0; i < 8; ++i)
            {
                v |= static_cast<uint64_t>(p[i]) << (8 * i);
            }
            return static_cast<int64_t>(v);
        }

        void appendU32LE(std::vector<uint8_t> &out, uint32_t v)
        {
            out.push_back(static_cast<uint8_t>(v & 0xFFu));
            out.push_back(static_cast<uint8_t>((v >> 8) & 0xFFu));
            out.push_back(static_cast<uint8_t>((v >> 16) & 0xFFu));
            out.push_back(static_cast<uint8_t>((v >> 24) & 0xFFu));
        }

        [[nodiscard]] std::string_view trimWhitespace(std::string_view s) noexcept
        {
            while (!s.empty() && std::isspace(static_cast<unsigned char>(s.front())))
            {
                s.remove_prefix(1);
            }
            while (!s.empty() && std::isspace(static_cast<unsigned char>(s.back())))
            {
                s.remove_suffix(1);
            }
            return s;
        }

        // Decodes legacy JUCE MemoryBlock::toBase64Encoding format: "<numBytes>.<6bit-chars>"
        // using alphabet ".ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+".
        [[nodiscard]] std::optional<std::vector<uint8_t>> decodeLegacyJuceBase64(std::string_view s)
        {
            s = trimWhitespace(s);
            const size_t dotPos = s.find('.');
            if (dotPos == std::string_view::npos || dotPos == 0)
            {
                return std::nullopt;
            }

            uint64_t numBytes = 0;
            for (size_t i = 0; i < dotPos; ++i)
            {
                const unsigned char ch = static_cast<unsigned char>(s[i]);
                if (ch < '0' || ch > '9')
                {
                    return std::nullopt;
                }
                numBytes = numBytes * 10u + static_cast<uint64_t>(ch - '0');
                if (numBytes > (64ull * 1024ull * 1024ull))
                {
                    return std::nullopt;
                }
            }

            const std::string_view encoded = s.substr(dotPos + 1);
            if ((encoded.size() * 6u) / 8u < numBytes)
            {
                return std::nullopt;
            }

            auto decodeChar = [](char c) -> int {
                if (c == '.') return 0;
                if (c >= 'A' && c <= 'Z') return 1 + (c - 'A');
                if (c >= 'a' && c <= 'z') return 27 + (c - 'a');
                if (c >= '0' && c <= '9') return 53 + (c - '0');
                if (c == '+') return 63;
                return -1;
            };

            std::vector<uint8_t> out(static_cast<size_t>(numBytes), 0);
            for (size_t i = 0; i < encoded.size(); ++i)
            {
                const int val = decodeChar(encoded[i]);
                if (val < 0)
                {
                    return std::nullopt;
                }
                const size_t bitStart = i * 6u;
                for (size_t b = 0; b < 6u; ++b)
                {
                    if (((val >> b) & 1) != 0)
                    {
                        const size_t bitIdx = bitStart + b;
                        const size_t byteIdx = bitIdx >> 3;
                        if (byteIdx < out.size())
                        {
                            out[byteIdx] |= static_cast<uint8_t>(1u << (bitIdx & 7u));
                        }
                    }
                }
            }
            return out;
        }

        [[nodiscard]] std::optional<std::vector<uint8_t>> decodeBase64Flexible(std::string_view text)
        {
            text = trimWhitespace(text);
            if (text.empty())
            {
                return std::vector<uint8_t>{};
            }

            if (auto standard = base64Decode(text); !standard.empty())
            {
                return standard;
            }
            return decodeLegacyJuceBase64(text);
        }

        [[nodiscard]] std::optional<Vst3StateChunks> parseVstPreset(const uint8_t *data, size_t size)
        {
            if (size < kVstPresetHeaderSize || std::memcmp(data, "VST3", 4) != 0)
            {
                return std::nullopt;
            }

            const int64_t listOffset = readI64LE(data + 40);
            if (listOffset < static_cast<int64_t>(kVstPresetHeaderSize) ||
                static_cast<uint64_t>(listOffset) + 8u > size)
            {
                return std::nullopt;
            }

            const uint8_t *listPtr = data + static_cast<size_t>(listOffset);
            if (std::memcmp(listPtr, "List", 4) != 0)
            {
                return std::nullopt;
            }

            const int32_t entryCount = static_cast<int32_t>(readU32LE(listPtr + 4));
            if (entryCount < 0 || entryCount > kMaxVstPresetEntries)
            {
                return std::nullopt;
            }

            const uint64_t tableEnd =
                static_cast<uint64_t>(listOffset) + 8u +
                static_cast<uint64_t>(entryCount) * kVstPresetEntrySize;
            if (tableEnd > size)
            {
                return std::nullopt;
            }

            Vst3StateChunks chunks;
            for (int32_t i = 0; i < entryCount; ++i)
            {
                const uint8_t *entry = listPtr + 8 + static_cast<size_t>(i) * kVstPresetEntrySize;
                const int64_t chunkOffset = readI64LE(entry + 4);
                const int64_t chunkSize = readI64LE(entry + 12);
                if (chunkOffset < 0 || chunkSize < 0 ||
                    static_cast<uint64_t>(chunkOffset) + static_cast<uint64_t>(chunkSize) > size)
                {
                    return std::nullopt;
                }

                const uint8_t *chunkBegin = data + static_cast<size_t>(chunkOffset);
                const uint8_t *chunkEnd = chunkBegin + static_cast<size_t>(chunkSize);
                if (std::memcmp(entry, "Comp", 4) == 0)
                {
                    chunks.componentState.assign(chunkBegin, chunkEnd);
                }
                else if (std::memcmp(entry, "Cont", 4) == 0)
                {
                    chunks.controllerState.assign(chunkBegin, chunkEnd);
                }
            }
            return chunks;
        }

        // Extracts an XML attribute value `name="..."` or `name='...'` within xml.
        [[nodiscard]] std::optional<std::string_view> extractXmlAttribute(
            std::string_view xml,
            std::string_view attrName)
        {
            size_t pos = 0;
            while ((pos = xml.find(attrName, pos)) != std::string_view::npos)
            {
                const bool boundaryBefore =
                    pos == 0 ||
                    std::isspace(static_cast<unsigned char>(xml[pos - 1])) ||
                    xml[pos - 1] == '<';
                const size_t afterName = pos + attrName.size();
                if (!boundaryBefore)
                {
                    pos = afterName;
                    continue;
                }

                size_t cur = afterName;
                while (cur < xml.size() && std::isspace(static_cast<unsigned char>(xml[cur])))
                {
                    ++cur;
                }
                if (cur >= xml.size() || xml[cur] != '=')
                {
                    pos = afterName;
                    continue;
                }
                ++cur;
                while (cur < xml.size() && std::isspace(static_cast<unsigned char>(xml[cur])))
                {
                    ++cur;
                }
                if (cur >= xml.size() || (xml[cur] != '"' && xml[cur] != '\''))
                {
                    pos = afterName;
                    continue;
                }
                const char quote = xml[cur++];
                const size_t closeQuote = xml.find(quote, cur);
                if (closeQuote == std::string_view::npos)
                {
                    return std::nullopt;
                }
                return xml.substr(cur, closeQuote - cur);
            }
            return std::nullopt;
        }

        // Extracts inner text of `<tagName ...>TEXT</tagName>`.
        [[nodiscard]] std::optional<std::string_view> extractXmlElementText(
            std::string_view xml,
            std::string_view tagName)
        {
            std::string openPrefix = "<";
            openPrefix.append(tagName);
            std::string closeTag = "</";
            closeTag.append(tagName);
            closeTag.push_back('>');

            size_t pos = 0;
            while ((pos = xml.find(openPrefix, pos)) != std::string_view::npos)
            {
                const size_t afterName = pos + openPrefix.size();
                if (afterName >= xml.size())
                {
                    return std::nullopt;
                }
                const char next = xml[afterName];
                if (next != '>' && next != '/' && !std::isspace(static_cast<unsigned char>(next)))
                {
                    pos = afterName;
                    continue;
                }

                const size_t tagEnd = xml.find('>', afterName);
                if (tagEnd == std::string_view::npos)
                {
                    return std::nullopt;
                }
                if (tagEnd > afterName && xml[tagEnd - 1] == '/')
                {
                    // Self-closing tag with no body.
                    return std::string_view{};
                }

                const size_t closePos = xml.find(closeTag, tagEnd + 1);
                if (closePos == std::string_view::npos)
                {
                    return std::nullopt;
                }
                return xml.substr(tagEnd + 1, closePos - (tagEnd + 1));
            }
            return std::nullopt;
        }

        [[nodiscard]] std::optional<Vst3StateChunks> parseLegacyJuceXml(std::string_view xml)
        {
            // Strip optional UTF-8 BOM and leading/trailing whitespace.
            if (xml.size() >= 3 &&
                static_cast<unsigned char>(xml[0]) == 0xEFu &&
                static_cast<unsigned char>(xml[1]) == 0xBBu &&
                static_cast<unsigned char>(xml[2]) == 0xBFu)
            {
                xml.remove_prefix(3);
            }
            while (!xml.empty() && xml.back() == '\0')
            {
                xml.remove_suffix(1);
            }
            xml = trimWhitespace(xml);
            if (xml.empty() || xml.front() != '<')
            {
                return std::nullopt;
            }

            const auto compAttr = extractXmlAttribute(xml, "IComponent");
            const auto compElem = compAttr ? std::nullopt : extractXmlElementText(xml, "IComponent");
            const auto ctrlAttr = extractXmlAttribute(xml, "IEditController");
            const auto ctrlElem = ctrlAttr ? std::nullopt : extractXmlElementText(xml, "IEditController");

            const auto compText = compAttr ? compAttr : compElem;
            const auto ctrlText = ctrlAttr ? ctrlAttr : ctrlElem;

            if (compText || ctrlText)
            {
                Vst3StateChunks chunks;
                if (compText)
                {
                    auto decoded = decodeBase64Flexible(*compText);
                    if (!decoded)
                    {
                        return std::nullopt;
                    }
                    chunks.componentState = std::move(*decoded);
                }
                if (ctrlText)
                {
                    auto decoded = decodeBase64Flexible(*ctrlText);
                    if (!decoded)
                    {
                        return std::nullopt;
                    }
                    chunks.controllerState = std::move(*decoded);
                }
                return chunks;
            }

            // Check for embedded VST3Preset base64 payload (either attribute or element text).
            const auto presetAttr = extractXmlAttribute(xml, "VST3Preset");
            const auto presetElem = presetAttr ? std::nullopt : extractXmlElementText(xml, "VST3Preset");
            const auto presetText = presetAttr ? presetAttr : presetElem;
            if (presetText)
            {
                const auto trimmed = trimWhitespace(*presetText);
                if (trimmed.empty())
                {
                    return Vst3StateChunks{};
                }
                auto presetBytes = decodeBase64Flexible(trimmed);
                if (!presetBytes)
                {
                    return std::nullopt;
                }
                if (auto parsed = parseVstPreset(presetBytes->data(), presetBytes->size()))
                {
                    return parsed;
                }
                Vst3StateChunks fallback;
                fallback.componentState = std::move(*presetBytes);
                return fallback;
            }

            // Empty <VST3State .../> wrapper with no chunks present.
            if (xml.find("<VST3State") != std::string_view::npos)
            {
                return Vst3StateChunks{};
            }

            return std::nullopt;
        }
    } // namespace

    std::string encodeVst3StateBase64(const Vst3StateChunks &chunks)
    {
        std::vector<uint8_t> buf;
        buf.reserve(12u + chunks.componentState.size() + chunks.controllerState.size());

        buf.push_back('D');
        buf.push_back('K');
        buf.push_back('V');
        buf.push_back('3');

        appendU32LE(buf, static_cast<uint32_t>(chunks.componentState.size()));
        buf.insert(buf.end(), chunks.componentState.begin(), chunks.componentState.end());

        appendU32LE(buf, static_cast<uint32_t>(chunks.controllerState.size()));
        buf.insert(buf.end(), chunks.controllerState.begin(), chunks.controllerState.end());

        return base64Encode(buf);
    }

    std::optional<Vst3StateChunks> decodeVst3StateBytes(const uint8_t *data, size_t size)
    {
        if (data == nullptr || size == 0)
        {
            return std::nullopt;
        }

        // 1. Native "DKV3" envelope.
        if (size >= 4 && std::memcmp(data, "DKV3", 4) == 0)
        {
            if (size < 12)
            {
                return std::nullopt;
            }
            const uint32_t compLen = readU32LE(data + 4);
            const uint64_t ctrlLenOffset = 8ull + static_cast<uint64_t>(compLen);
            if (ctrlLenOffset + 4ull > size)
            {
                return std::nullopt;
            }
            const uint32_t ctrlLen = readU32LE(data + static_cast<size_t>(ctrlLenOffset));
            const uint64_t totalLen = ctrlLenOffset + 4ull + static_cast<uint64_t>(ctrlLen);
            if (totalLen != size)
            {
                return std::nullopt;
            }

            Vst3StateChunks chunks;
            chunks.componentState.assign(data + 8, data + 8 + compLen);
            const size_t ctrlStart = static_cast<size_t>(ctrlLenOffset + 4ull);
            chunks.controllerState.assign(data + ctrlStart, data + ctrlStart + ctrlLen);
            return chunks;
        }

        // 2a. Legacy JUCE copyXmlToBinary envelope (magic 0x21324356 + uint32 LE length + XML).
        if (size >= 8 && readU32LE(data) == kJuceXmlBinaryMagic)
        {
            const uint32_t xmlLen = readU32LE(data + 4);
            if (xmlLen == 0 || 8ull + static_cast<uint64_t>(xmlLen) > size)
            {
                return std::nullopt;
            }
            const std::string_view xml(reinterpret_cast<const char *>(data + 8), xmlLen);
            return parseLegacyJuceXml(xml);
        }

        // 2b. Plain UTF-8 XML starting with '<' (after optional UTF-8 BOM / whitespace).
        {
            const std::string_view asText(reinterpret_cast<const char *>(data), size);
            if (auto xmlChunks = parseLegacyJuceXml(asText))
            {
                return xmlChunks;
            }
        }

        // 3. Steinberg .vstpreset binary container ("VST3" header).
        if (size >= 4 && std::memcmp(data, "VST3", 4) == 0)
        {
            return parseVstPreset(data, size);
        }

        // 4. Raw opaque bytes fallback.
        Vst3StateChunks raw;
        raw.componentState.assign(data, data + size);
        return raw;
    }

    std::optional<Vst3StateChunks> decodeVst3StateBase64(std::string_view base64)
    {
        const std::string_view trimmed = trimWhitespace(base64);
        if (trimmed.empty())
        {
            return std::nullopt;
        }

        std::vector<uint8_t> raw = base64Decode(trimmed);
        if (raw.empty())
        {
            auto legacy = decodeLegacyJuceBase64(trimmed);
            if (!legacy || legacy->empty())
            {
                return std::nullopt;
            }
            raw = std::move(*legacy);
        }

        return decodeVst3StateBytes(raw.data(), raw.size());
    }
} // namespace ducks::native
