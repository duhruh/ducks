#pragma once

#include <cstddef>
#include <cstdint>
#include <optional>
#include <string>
#include <string_view>
#include <vector>

namespace ducks::native
{
    struct Vst3StateChunks
    {
        std::vector<uint8_t> componentState;
        std::vector<uint8_t> controllerState;

        [[nodiscard]] bool operator==(const Vst3StateChunks &other) const noexcept
        {
            return componentState == other.componentState && controllerState == other.controllerState;
        }
    };

    // Packs component and controller chunks into the Ducks VST3 binary envelope
    // ("DKV3" magic + uint32 LE compLen + compBytes + uint32 LE ctrlLen + ctrlBytes)
    // and base64-encodes the result.
    [[nodiscard]] std::string encodeVst3StateBase64(const Vst3StateChunks &chunks);

    // Decodes base64 (or legacy JUCE MemoryBlock::toBase64Encoding) into VST3 state chunks:
    //   1. "DKV3" native envelope
    //   2. Legacy JUCE copyXmlToBinary (magic 0x21324356) or plain UTF-8 XML with
    //      IComponent / IEditController / VST3Preset attributes or child elements
    //   3. Steinberg .vstpreset binary container ("VST3" header with Comp/Cont chunks)
    //   4. Raw opaque bytes fallback (assigned to componentState)
    [[nodiscard]] std::optional<Vst3StateChunks> decodeVst3StateBase64(std::string_view base64);

    // Decodes already-decoded binary bytes using the same 4-tier format detection.
    [[nodiscard]] std::optional<Vst3StateChunks> decodeVst3StateBytes(const uint8_t *data, size_t size);
} // namespace ducks::native
