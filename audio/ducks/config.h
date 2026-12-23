#ifndef DUCKS_CONFIG_H
#define DUCKS_CONFIG_H

#include <memory>
#include <string>
#include <vector>

#include <toml.hpp>

namespace ducks
{
    class Config
    {
    private:
        toml::value data;
        bool loaded = false;

        static std::vector<std::string> normalizeExtensions(const std::vector<std::string> &exts);

    public:
        Config();
        explicit Config(toml::value d);

        std::vector<std::string> pluginDirectories() const;
        std::vector<std::string> pluginExtensions() const;

        // Backward-compatible single-value accessors returning the first entry.
        std::string pluginDirectory() const;
        std::string pluginExtension() const;

        std::string serverHost() const;
        std::string logLevel() const;
        bool isLoaded() const noexcept { return loaded; }

        static std::shared_ptr<Config> fromFile(const std::string &file, std::string *errorOut = nullptr);
        static std::shared_ptr<Config> fromString(const std::string &content, std::string *errorOut = nullptr);
    };
} // namespace ducks

#endif
