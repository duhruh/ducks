#include "config.h"

namespace ducks
{
    Config::Config() = default;
    Config::Config(toml::basic_value<toml::discard_comments, std::unordered_map, std::vector> d) : data(d){};
    std::string Config::pluginDirectory()
    {
        const auto plugin = toml::find(data, "plugin");
        return toml::find_or<std::string>(plugin, "directory", "not found");
    }
    std::string Config::serverHost()
    {
        const auto server = toml::find(data, "server");
        return toml::find_or<std::string>(server, "host", "not found");
    }

    std::string Config::pluginExtension()
    {
        const auto plugin = toml::find(data, "plugin");
        return toml::find_or<std::string>(plugin, "extension", "not found");
    }

    std::string Config::logLevel()
    {
        const auto log = toml::find(data, "log");
        return toml::find_or<std::string>(log, "level", "not found");
    }

    std::shared_ptr<Config> Config::fromFile(std::string file)
    {
        toml::basic_value<toml::discard_comments, std::unordered_map, std::vector> data = toml::parse(file);
        return std::make_shared<Config>(data);
    }
} // namespace ducks