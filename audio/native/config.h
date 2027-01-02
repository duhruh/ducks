#pragma once

#include <memory>
#include <string>
#include <string_view>
#include <vector>

#include <toml.hpp>

namespace ducks
{
    class Config final
    {
    private:
        toml::value data;
        bool loaded = false;

        [[nodiscard]] static std::vector<std::string> normalizeExtensions(const std::vector<std::string> &exts);

    public:
        Config();
        explicit Config(toml::value d);

        [[nodiscard]] std::vector<std::string> pluginDirectories() const;
        [[nodiscard]] std::vector<std::string> pluginExtensions() const;

        // Backward-compatible single-value accessors returning the first entry.
        [[nodiscard]] std::string pluginDirectory() const;
        [[nodiscard]] std::string pluginExtension() const;

        [[nodiscard]] std::string serverHost() const;
        [[nodiscard]] std::string logLevel() const;
        [[nodiscard]] bool isLoaded() const noexcept { return loaded; }

        [[nodiscard]] static std::shared_ptr<Config> fromFile(std::string_view file, std::string *errorOut = nullptr);
        [[nodiscard]] static std::shared_ptr<Config> fromString(std::string_view content, std::string *errorOut = nullptr);
    };
} // namespace ducks
