#include "config.h"

#include <algorithm>
#include <cctype>
#include <cstdlib>
#include <sstream>

namespace ducks
{
    namespace
    {
        constexpr const char *kDefaultServerHost = "0.0.0.0:50051";
        constexpr const char *kDefaultLogLevel = "info";

        std::string getEnvVar(const std::string &name)
        {
#ifdef _WIN32
            char *buf = nullptr;
            size_t len = 0;
            if (_dupenv_s(&buf, &len, name.c_str()) != 0 || buf == nullptr)
            {
                return {};
            }
            std::string value(buf);
            std::free(buf);
            return value;
#else
            const char *val = std::getenv(name.c_str());
            return val != nullptr ? std::string(val) : std::string{};
#endif
        }

        // Expands %ENV_VAR% tokens in a path. Returns false if any referenced variable is unset/empty.
        bool expandEnvVars(const std::string &input, std::string &output)
        {
            output.clear();
            output.reserve(input.size());
            size_t pos = 0;
            while (pos < input.size())
            {
                const size_t start = input.find('%', pos);
                if (start == std::string::npos)
                {
                    output.append(input, pos, std::string::npos);
                    break;
                }
                const size_t end = input.find('%', start + 1);
                if (end == std::string::npos)
                {
                    output.append(input, pos, std::string::npos);
                    break;
                }
                output.append(input, pos, start - pos);
                if (end == start + 1)
                {
                    // Treat "%%" as a literal "%"
                    output.push_back('%');
                    pos = end + 1;
                    continue;
                }
                const std::string varName = input.substr(start + 1, end - start - 1);
                const std::string value = getEnvVar(varName);
                if (value.empty())
                {
                    return false;
                }
                output.append(value);
                pos = end + 1;
            }
            return true;
        }

        const toml::value *findTable(const toml::value &root, const std::string &key)
        {
            if (!root.is_table() || !root.contains(key))
            {
                return nullptr;
            }
            const auto &entry = root.at(key);
            return entry.is_table() ? &entry : nullptr;
        }

        std::string toLowerCopy(std::string s)
        {
            std::transform(s.begin(), s.end(), s.begin(),
                           [](unsigned char c) { return static_cast<char>(std::tolower(c)); });
            return s;
        }
    } // namespace

    Config::Config() : data(toml::table{}), loaded(false) {}

    Config::Config(toml::value d) : data(std::move(d)), loaded(true) {}

    std::vector<std::string> Config::normalizeExtensions(const std::vector<std::string> &exts)
    {
        std::vector<std::string> result;
        result.reserve(exts.size());
        for (const auto &raw : exts)
        {
            if (raw.empty())
            {
                continue;
            }
            std::string normalized = (raw.front() == '.') ? raw : ("." + raw);
            normalized = toLowerCopy(std::move(normalized));
            if (std::find(result.begin(), result.end(), normalized) == result.end())
            {
                result.push_back(std::move(normalized));
            }
        }
        return result;
    }

    std::vector<std::string> Config::pluginDirectories() const
    {
        std::vector<std::string> dirs;
        const auto *plugin = findTable(data, "plugin");
        if (plugin == nullptr)
        {
            return dirs;
        }

        auto addExpandedDir = [&dirs](const std::string &raw) {
            if (raw.empty())
            {
                return;
            }
            std::string expanded;
            if (!expandEnvVars(raw, expanded) || expanded.empty())
            {
                return;
            }
            if (std::find(dirs.begin(), dirs.end(), expanded) == dirs.end())
            {
                dirs.push_back(std::move(expanded));
            }
        };

        if (plugin->contains("directories") && plugin->at("directories").is_array())
        {
            for (const auto &item : plugin->at("directories").as_array())
            {
                if (item.is_string())
                {
                    addExpandedDir(item.as_string());
                }
            }
        }

        if (plugin->contains("directory") && plugin->at("directory").is_string())
        {
            addExpandedDir(plugin->at("directory").as_string());
        }

        return dirs;
    }

    std::vector<std::string> Config::pluginExtensions() const
    {
        std::vector<std::string> exts;
        const auto *plugin = findTable(data, "plugin");
        if (plugin != nullptr)
        {
            if (plugin->contains("extensions") && plugin->at("extensions").is_array())
            {
                for (const auto &item : plugin->at("extensions").as_array())
                {
                    if (item.is_string())
                    {
                        exts.push_back(item.as_string());
                    }
                }
            }

            if (plugin->contains("extension") && plugin->at("extension").is_string())
            {
                const auto &legacy = plugin->at("extension").as_string();
                if (!legacy.empty())
                {
                    exts.push_back(legacy);
                }
            }
        }

        auto normalized = normalizeExtensions(exts);
        if (normalized.empty())
        {
            return {".vst3"};
        }
        return normalized;
    }

    std::string Config::pluginDirectory() const
    {
        auto dirs = pluginDirectories();
        return dirs.empty() ? std::string() : dirs.front();
    }

    std::string Config::pluginExtension() const
    {
        auto exts = pluginExtensions();
        return exts.empty() ? std::string(".vst3") : exts.front();
    }

    std::string Config::serverHost() const
    {
        const auto *server = findTable(data, "server");
        if (server == nullptr || !server->contains("host") || !server->at("host").is_string())
        {
            return kDefaultServerHost;
        }
        const auto &host = server->at("host").as_string();
        return host.empty() ? std::string(kDefaultServerHost) : host;
    }

    std::string Config::logLevel() const
    {
        const auto *log = findTable(data, "log");
        if (log == nullptr || !log->contains("level") || !log->at("level").is_string())
        {
            return kDefaultLogLevel;
        }
        const auto &level = log->at("level").as_string();
        return level.empty() ? std::string(kDefaultLogLevel) : level;
    }

    std::shared_ptr<Config> Config::fromFile(std::string_view file, std::string *errorOut)
    {
        if (file.empty())
        {
            if (errorOut != nullptr)
            {
                *errorOut = "Config file path is empty";
            }
            return nullptr;
        }

        try
        {
            toml::value parsed = toml::parse(std::string(file));
            return std::make_shared<Config>(std::move(parsed));
        }
        catch (const std::exception &e)
        {
            if (errorOut != nullptr)
            {
                *errorOut = e.what();
            }
            return nullptr;
        }
    }

    std::shared_ptr<Config> Config::fromString(std::string_view content, std::string *errorOut)
    {
        try
        {
            std::istringstream iss{std::string(content)};
            toml::value parsed = toml::parse(iss, "<string>");
            return std::make_shared<Config>(std::move(parsed));
        }
        catch (const std::exception &e)
        {
            if (errorOut != nullptr)
            {
                *errorOut = e.what();
            }
            return nullptr;
        }
    }
} // namespace ducks
