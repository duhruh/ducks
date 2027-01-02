#pragma once

#include <cstdint>
#include <string>
#include <string_view>
#include <vector>

namespace ducks::native
{
    [[nodiscard]] inline std::string base64Encode(const uint8_t *data, size_t len)
    {
        static constexpr char kTable[] =
            "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
        std::string out;
        out.reserve(((len + 2) / 3) * 4);

        size_t i = 0;
        while (i + 3 <= len)
        {
            const uint32_t v = (static_cast<uint32_t>(data[i]) << 16) |
                               (static_cast<uint32_t>(data[i + 1]) << 8) |
                               static_cast<uint32_t>(data[i + 2]);
            out.push_back(kTable[(v >> 18) & 0x3Fu]);
            out.push_back(kTable[(v >> 12) & 0x3Fu]);
            out.push_back(kTable[(v >> 6) & 0x3Fu]);
            out.push_back(kTable[v & 0x3Fu]);
            i += 3;
        }
        const size_t rem = len - i;
        if (rem == 1)
        {
            const uint32_t v = static_cast<uint32_t>(data[i]) << 16;
            out.push_back(kTable[(v >> 18) & 0x3Fu]);
            out.push_back(kTable[(v >> 12) & 0x3Fu]);
            out.push_back('=');
            out.push_back('=');
        }
        else if (rem == 2)
        {
            const uint32_t v = (static_cast<uint32_t>(data[i]) << 16) |
                               (static_cast<uint32_t>(data[i + 1]) << 8);
            out.push_back(kTable[(v >> 18) & 0x3Fu]);
            out.push_back(kTable[(v >> 12) & 0x3Fu]);
            out.push_back(kTable[(v >> 6) & 0x3Fu]);
            out.push_back('=');
        }
        return out;
    }

    [[nodiscard]] inline std::string base64Encode(const std::vector<uint8_t> &bytes)
    {
        return base64Encode(bytes.data(), bytes.size());
    }

    [[nodiscard]] inline std::vector<uint8_t> base64Decode(std::string_view input)
    {
        auto decodeChar = [](unsigned char c) -> int {
            if (c >= 'A' && c <= 'Z') return c - 'A';
            if (c >= 'a' && c <= 'z') return c - 'a' + 26;
            if (c >= '0' && c <= '9') return c - '0' + 52;
            if (c == '+') return 62;
            if (c == '/') return 63;
            return -1;
        };

        std::vector<uint8_t> out;
        out.reserve((input.size() * 3) / 4);

        uint32_t accum = 0;
        int bits = 0;
        for (char ch : input)
        {
            if (ch == '=' || ch == '\r' || ch == '\n' || ch == ' ' || ch == '\t')
            {
                if (ch == '=')
                {
                    break;
                }
                continue;
            }
            const int v = decodeChar(static_cast<unsigned char>(ch));
            if (v < 0)
            {
                return {};
            }
            accum = (accum << 6) | static_cast<uint32_t>(v);
            bits += 6;
            if (bits >= 8)
            {
                bits -= 8;
                out.push_back(static_cast<uint8_t>((accum >> bits) & 0xFFu));
            }
        }
        return out;
    }
} // namespace ducks::native
