#pragma once

#include <memory>
#include <optional>
#include <string_view>
#include <vector>

#include "audio/engine/processor.h"
#include "audio/engine/types.h"

namespace ducks::native::builtin
{
    [[nodiscard]] std::vector<PluginDescription> listBuiltinDescriptions();
    [[nodiscard]] std::optional<PluginDescription> findBuiltinDescription(std::string_view name);
    [[nodiscard]] std::unique_ptr<AudioProcessor> createBuiltinInstance(
        std::string_view name,
        double sampleRate,
        int blockSize);
} // namespace ducks::native::builtin
