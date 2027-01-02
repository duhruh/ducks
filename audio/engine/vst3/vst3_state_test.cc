#include "audio/engine/vst3/vst3_state.h"

#include <cstdint>
#include <cstring>
#include <string>
#include <vector>

#include <gtest/gtest.h>

#include "audio/engine/base64.h"

namespace ducks::native
{
    namespace
    {
        void appendU32LE(std::vector<uint8_t> &out, uint32_t v)
        {
            out.push_back(static_cast<uint8_t>(v & 0xFFu));
            out.push_back(static_cast<uint8_t>((v >> 8) & 0xFFu));
            out.push_back(static_cast<uint8_t>((v >> 16) & 0xFFu));
            out.push_back(static_cast<uint8_t>((v >> 24) & 0xFFu));
        }

        void appendI64LE(std::vector<uint8_t> &out, int64_t v)
        {
            const auto u = static_cast<uint64_t>(v);
            for (int i = 0; i < 8; ++i)
            {
                out.push_back(static_cast<uint8_t>((u >> (8 * i)) & 0xFFu));
            }
        }

        std::vector<uint8_t> buildVstPreset(const std::vector<uint8_t> &comp,
                                            const std::vector<uint8_t> &cont)
        {
            std::vector<uint8_t> buf;
            // Header: "VST3" + version (1) + 32-byte class ID + int64 listOffset (placeholder)
            buf.insert(buf.end(), {'V', 'S', 'T', '3'});
            appendU32LE(buf, 1u);
            const std::string classId(32, 'A');
            buf.insert(buf.end(), classId.begin(), classId.end());
            const size_t listOffsetPos = buf.size();
            appendI64LE(buf, 0);

            const int64_t compOffset = static_cast<int64_t>(buf.size());
            buf.insert(buf.end(), comp.begin(), comp.end());

            const int64_t contOffset = static_cast<int64_t>(buf.size());
            buf.insert(buf.end(), cont.begin(), cont.end());

            const int64_t listOffset = static_cast<int64_t>(buf.size());
            for (int i = 0; i < 8; ++i)
            {
                buf[listOffsetPos + i] = static_cast<uint8_t>((static_cast<uint64_t>(listOffset) >> (8 * i)) & 0xFFu);
            }

            // Chunk list
            buf.insert(buf.end(), {'L', 'i', 's', 't'});
            appendU32LE(buf, 2u);

            buf.insert(buf.end(), {'C', 'o', 'm', 'p'});
            appendI64LE(buf, compOffset);
            appendI64LE(buf, static_cast<int64_t>(comp.size()));

            buf.insert(buf.end(), {'C', 'o', 'n', 't'});
            appendI64LE(buf, contOffset);
            appendI64LE(buf, static_cast<int64_t>(cont.size()));
            return buf;
        }

        TEST(Vst3StateTest, Dkv3RoundTripBothChunks)
        {
            Vst3StateChunks original;
            original.componentState = {0x01, 0x02, 0x03, 0xFE, 0xFF};
            original.controllerState = {0xAA, 0xBB, 0xCC};

            const std::string encoded = encodeVst3StateBase64(original);
            ASSERT_FALSE(encoded.empty());

            const auto decoded = decodeVst3StateBase64(encoded);
            ASSERT_TRUE(decoded.has_value());
            EXPECT_EQ(*decoded, original);
        }

        TEST(Vst3StateTest, Dkv3RoundTripEmptyChunks)
        {
            Vst3StateChunks empty;
            const std::string encoded = encodeVst3StateBase64(empty);
            ASSERT_FALSE(encoded.empty());

            const auto decoded = decodeVst3StateBase64(encoded);
            ASSERT_TRUE(decoded.has_value());
            EXPECT_TRUE(decoded->componentState.empty());
            EXPECT_TRUE(decoded->controllerState.empty());
        }

        TEST(Vst3StateTest, DecodesLegacyBinaryXmlAttributes)
        {
            const std::vector<uint8_t> compBytes = {0x10, 0x20, 0x30, 0x40};
            const std::vector<uint8_t> ctrlBytes = {0x99, 0x88};
            const std::string xml =
                "<VST3State IComponent=\"" + base64Encode(compBytes) +
                "\" IEditController=\"" + base64Encode(ctrlBytes) + "\"/>";

            std::vector<uint8_t> legacyBinary;
            appendU32LE(legacyBinary, 0x21324356u);
            appendU32LE(legacyBinary, static_cast<uint32_t>(xml.size() + 1));
            legacyBinary.insert(legacyBinary.end(), xml.begin(), xml.end());
            legacyBinary.push_back('\0');

            const auto decoded = decodeVst3StateBase64(base64Encode(legacyBinary));
            ASSERT_TRUE(decoded.has_value());
            EXPECT_EQ(decoded->componentState, compBytes);
            EXPECT_EQ(decoded->controllerState, ctrlBytes);
        }

        TEST(Vst3StateTest, DecodesPlainUtf8XmlChildElements)
        {
            const std::vector<uint8_t> compBytes = {0xDE, 0xAD, 0xBE, 0xEF};
            const std::vector<uint8_t> ctrlBytes = {0xCA, 0xFE};
            const std::string xml =
                "<?xml version=\"1.0\" encoding=\"UTF-8\"?>\n"
                "<VST3State>\n"
                "  <IComponent>" + base64Encode(compBytes) + "</IComponent>\n"
                "  <IEditController>" + base64Encode(ctrlBytes) + "</IEditController>\n"
                "</VST3State>";

            const std::vector<uint8_t> xmlBytes(xml.begin(), xml.end());
            const auto decoded = decodeVst3StateBase64(base64Encode(xmlBytes));
            ASSERT_TRUE(decoded.has_value());
            EXPECT_EQ(decoded->componentState, compBytes);
            EXPECT_EQ(decoded->controllerState, ctrlBytes);
        }

        TEST(Vst3StateTest, DecodesSteinbergVstPresetContainer)
        {
            const std::vector<uint8_t> compBytes = {0x11, 0x22, 0x33, 0x44, 0x55};
            const std::vector<uint8_t> ctrlBytes = {0x77, 0x66};
            const auto preset = buildVstPreset(compBytes, ctrlBytes);

            const auto decoded = decodeVst3StateBase64(base64Encode(preset));
            ASSERT_TRUE(decoded.has_value());
            EXPECT_EQ(decoded->componentState, compBytes);
            EXPECT_EQ(decoded->controllerState, ctrlBytes);
        }

        TEST(Vst3StateTest, DecodesRawOpaqueBytesFallback)
        {
            const std::vector<uint8_t> opaque = {0x42, 0x43, 0x44, 0x45};
            const auto decoded = decodeVst3StateBase64(base64Encode(opaque));
            ASSERT_TRUE(decoded.has_value());
            EXPECT_EQ(decoded->componentState, opaque);
            EXPECT_TRUE(decoded->controllerState.empty());
        }

        TEST(Vst3StateTest, RejectsInvalidInputs)
        {
            EXPECT_FALSE(decodeVst3StateBase64("").has_value());
            EXPECT_FALSE(decodeVst3StateBase64("   \t\n  ").has_value());
            EXPECT_FALSE(decodeVst3StateBase64("!!!not_valid_base64!!!").has_value());

            // Truncated DKV3 header (claims 100 bytes of component state when none exist).
            std::vector<uint8_t> badDkv3 = {'D', 'K', 'V', '3'};
            appendU32LE(badDkv3, 100u);
            appendU32LE(badDkv3, 0u);
            EXPECT_FALSE(decodeVst3StateBase64(base64Encode(badDkv3)).has_value());

            // Truncated VST3 preset header.
            std::vector<uint8_t> badPreset = {'V', 'S', 'T', '3', 0, 0, 0, 1};
            EXPECT_FALSE(decodeVst3StateBase64(base64Encode(badPreset)).has_value());

            // Truncated legacy binary XML header.
            std::vector<uint8_t> badLegacyXml;
            appendU32LE(badLegacyXml, 0x21324356u);
            appendU32LE(badLegacyXml, 500u);
            EXPECT_FALSE(decodeVst3StateBase64(base64Encode(badLegacyXml)).has_value());
        }
    } // namespace
} // namespace ducks::native
