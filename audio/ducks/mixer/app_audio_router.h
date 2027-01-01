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

    enum class SystemDefaultRole
    {
        Playback,
        CommsPlayback,
        Recording,
        CommsRecording,
    };

    struct SystemDefaultAudioDevices
    {
        std::string defaultPlayback;
        std::string defaultCommsPlayback;
        std::string defaultRecording;
        std::string defaultCommsRecording;
        bool supported = false;
    };

    // Routes a running process's audio output to the named render endpoint
    // using Windows.Media.Internal.AudioPolicyConfig (matching Windows Volume Mixer).
    // Passing an empty deviceName resets the app back to System Default.
    AppRouteResult routeAppToDevice(uint32_t pid, std::string_view deviceName);

    // Queries the persisted Windows Volume Mixer output device friendly name for a PID.
    // Returns an empty string when using System Default or when unsupported.
    [[nodiscard]] std::string getAppPersistedOutputDevice(uint32_t pid);

    // Reads the current Windows default playback, recording, and communications endpoints.
    [[nodiscard]] SystemDefaultAudioDevices getSystemDefaultAudioDevices();

    // Sets a Windows default audio endpoint role via IPolicyConfig::SetDefaultEndpoint.
    AppRouteResult setSystemDefaultAudioDevice(SystemDefaultRole role, std::string_view deviceName);
} // namespace ducks
