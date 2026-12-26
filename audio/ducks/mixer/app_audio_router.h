#pragma once

#include <cstdint>
#include <string>
#include <string_view>

namespace ducks
{
    struct AppRouteResult
    {
        bool applied = false;
        std::string message;
    };

    // Attempts to route a running process's audio output to the named render endpoint.
    // Falls back gracefully with an informative message when unsupported on the host OS.
    AppRouteResult routeAppToDevice(uint32_t pid, std::string_view deviceName);
} // namespace ducks
