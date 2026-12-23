#include "plugin_registry.h"

#include <algorithm>
#include <cctype>
#include <filesystem>

#include "spdlog/spdlog.h"

namespace ducks
{
    namespace
    {
        [[nodiscard]] std::string toLowerCopy(std::string s)
        {
            std::transform(s.begin(), s.end(), s.begin(),
                           [](unsigned char c) { return static_cast<char>(std::tolower(c)); });
            return s;
        }
    } // namespace

    PluginRegistry::PluginRegistry()
    {
        juce::addDefaultFormatsToManager(pluginFormatManager);
    }

    bool PluginRegistry::isBundleExtension(std::string_view lowerExt) noexcept
    {
        return lowerExt == ".vst3" || lowerExt == ".component" || lowerExt == ".lv2";
    }

    bool PluginRegistry::isEmpty() const noexcept
    {
        return pluginDescriptions.isEmpty();
    }

    std::vector<std::string> PluginRegistry::collectPluginFiles(const Config &cfg)
    {
        std::vector<std::string> files;
        const auto directories = cfg.pluginDirectories();
        const auto extensions = cfg.pluginExtensions();

        for (const auto &dir : directories)
        {
            std::error_code ec;
            if (!std::filesystem::exists(dir, ec) || !std::filesystem::is_directory(dir, ec))
            {
                spdlog::warn("Plugin directory does not exist or is not a directory: {0}", dir);
                continue;
            }

            std::filesystem::recursive_directory_iterator it(
                dir, std::filesystem::directory_options::skip_permission_denied, ec);
            std::filesystem::recursive_directory_iterator end;

            for (; !ec && it != end; it.increment(ec))
            {
                const auto &entry = *it;
                const std::string ext = toLowerCopy(entry.path().extension().string());
                const bool matchesExt = std::find(extensions.begin(), extensions.end(), ext) != extensions.end();

                if (entry.is_directory(ec) && isBundleExtension(ext))
                {
                    if (matchesExt)
                    {
                        files.push_back(entry.path().string());
                    }
                    it.disable_recursion_pending();
                }
                else if (entry.is_regular_file(ec) && matchesExt)
                {
                    files.push_back(entry.path().string());
                }
            }

            if (ec)
            {
                spdlog::error("Problem scanning plugin directory '{0}': {1}", dir, ec.message());
            }
        }

        return files;
    }

    void PluginRegistry::scanPlugins(const Config *cfg)
    {
        if (cfg == nullptr)
        {
            return;
        }

        spdlog::debug("Loading/Reloading plugins");
        const auto files = collectPluginFiles(*cfg);
        for (const auto &file : files)
        {
            for (int i = 0; i < pluginFormatManager.getNumFormats(); ++i)
            {
                auto *format = pluginFormatManager.getFormat(i);
                if (format == nullptr || !format->fileMightContainThisPluginType(file))
                {
                    continue;
                }
                spdlog::debug("Scanning plugin ({0}): {1}", format->getName().toStdString(), file);
                pluginList.scanAndAddFile(file, true, pluginDescriptions, *format);
            }
        }
    }

    std::vector<juce::PluginDescription> PluginRegistry::getPluginListCopy() const
    {
        std::vector<juce::PluginDescription> copy;
        copy.reserve(static_cast<size_t>(pluginDescriptions.size()));
        for (const auto *desc : pluginDescriptions)
        {
            if (desc != nullptr)
            {
                copy.push_back(*desc);
            }
        }
        return copy;
    }

    int PluginRegistry::indexByName(std::string_view name) const
    {
        for (int i = 0; i < pluginDescriptions.size(); ++i)
        {
            if (pluginDescriptions[i] != nullptr && pluginDescriptions[i]->name.toStdString() == name)
            {
                return i;
            }
        }
        return -1;
    }

    std::optional<juce::PluginDescription> PluginRegistry::findPlugin(std::string_view name) const
    {
        const int index = indexByName(name);
        if (index < 0 || index >= pluginDescriptions.size() || pluginDescriptions[index] == nullptr)
        {
            spdlog::error("Plugin either doesn't exist or isn't loaded: {0}", name);
            return std::nullopt;
        }
        return *pluginDescriptions[index];
    }

    std::unique_ptr<juce::AudioPluginInstance> PluginRegistry::createInstance(std::string_view name,
                                                                              double sampleRate,
                                                                              int blockSize) const
    {
        const int index = indexByName(name);
        if (index < 0 || index >= pluginDescriptions.size() || pluginDescriptions[index] == nullptr)
        {
            spdlog::error("Plugin either doesn't exist or isn't loaded: {0}", name);
            return nullptr;
        }

        juce::String errorMessage;
        auto instance = pluginFormatManager.createPluginInstance(
            *pluginDescriptions[index], sampleRate, blockSize, errorMessage);
        if (instance == nullptr || errorMessage.isNotEmpty())
        {
            spdlog::error("Problem creating plugin '{0}': {1}", name, errorMessage.toStdString());
        }
        return instance;
    }

    void PluginRegistry::applyPluginMetadata(juce::AudioProcessor &processor,
                                             const audio::proto::v1::audio::Plugin &meta)
    {
        for (const auto &param : meta.parameters())
        {
            for (auto *in : processor.getParameters())
            {
                if (in != nullptr && in->getName(kMaxParameterNameLength).toStdString() == param.name())
                {
                    in->setValue(param.value());
                    break;
                }
            }
        }

        if (!meta.state().empty())
        {
            juce::MemoryBlock stateBlock;
            stateBlock.fromBase64Encoding(meta.state());
            if (stateBlock.getSize() > 0)
            {
                processor.setStateInformation(stateBlock.getData(), static_cast<int>(stateBlock.getSize()));
            }
        }

        processor.enableAllBuses();
    }

    std::string PluginRegistry::captureStateBase64(juce::AudioProcessor &processor)
    {
        juce::MemoryBlock stateBlock;
        processor.getStateInformation(stateBlock);
        return stateBlock.toBase64Encoding().toStdString();
    }

    std::unique_ptr<juce::AudioPluginInstance> PluginRegistry::createAndRestoreInstance(
        const audio::proto::v1::audio::Plugin &meta,
        double sampleRate,
        int blockSize) const
    {
        auto instance = createInstance(meta.name(), sampleRate, blockSize);
        if (instance == nullptr)
        {
            return nullptr;
        }
        applyPluginMetadata(*instance, meta);
        return instance;
    }
} // namespace ducks
