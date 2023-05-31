#ifndef DUCKS_CONFIG_H
#define DUCKS_CONFIG_H
#include <toml.hpp>

namespace ducks
{
    class Config
    {
    private:
        toml::basic_value<toml::discard_comments, std::unordered_map, std::vector> data;

    public:
        Config();
        Config(toml::basic_value<toml::discard_comments, std::unordered_map, std::vector> d);
        std::string pluginDirectory();
        std::string pluginExtension();
        std::string serverHost();
        std::string logLevel();

        static std::shared_ptr<Config> fromFile(std::string file);
    };
} // namespace ducks
#endif