#pragma once

#include <memory>
#include <optional>
#include <string_view>
#include <vector>

#include <juce_audio_processors/juce_audio_processors.h>

namespace ducks::builtin
{
    [[nodiscard]] std::vector<juce::PluginDescription> listBuiltinDescriptions();
    [[nodiscard]] std::optional<juce::PluginDescription> findBuiltinDescription(std::string_view name);
    [[nodiscard]] std::unique_ptr<juce::AudioPluginInstance> createBuiltinInstance(
        std::string_view name,
        double sampleRate,
        int blockSize);
} // namespace ducks::builtin
