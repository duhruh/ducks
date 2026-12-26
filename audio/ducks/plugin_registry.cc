#include "plugin_registry.h"

#include <algorithm>
#include <cctype>
#include <filesystem>
#include <unordered_set>

#include "spdlog/spdlog.h"

#include "builtin/builtin_registry.h"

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

        [[nodiscard]] std::string normalizeDirKey(const std::string &dir)
        {
            std::filesystem::path p(dir);
            std::string normalized = p.lexically_normal().string();
            while (normalized.size() > 1 && (normalized.back() == '\\' || normalized.back() == '/'))
            {
                if (normalized.size() == 3 && normalized[1] == ':')
                {
                    break;
                }
                normalized.pop_back();
            }
#ifdef _WIN32
            std::replace(normalized.begin(), normalized.end(), '/', '\\');
            return toLowerCopy(std::move(normalized));
#else
            return normalized;
#endif
        }

        [[nodiscard]] std::vector<std::string> collectPluginFilesFromDirs(
            const std::vector<std::string> &rawDirectories,
            const std::vector<std::string> &extensions)
        {
            std::vector<std::string> files;
            std::unordered_set<std::string> seenDirs;

            for (const auto &dir : rawDirectories)
            {
                if (dir.empty())
                {
                    continue;
                }
                const std::string key = normalizeDirKey(dir);
                if (!seenDirs.insert(key).second)
                {
                    continue;
                }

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
                    const bool matchesExt =
                        std::find(extensions.begin(), extensions.end(), ext) != extensions.end();

                    if (entry.is_directory(ec) && PluginRegistry::isBundleExtension(ext))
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

    bool PluginRegistry::hasScannedExternalPlugins() const noexcept
    {
        return hasScannedExternal;
    }

    std::vector<std::string> PluginRegistry::collectPluginFiles(
        const Config &cfg,
        const std::vector<std::string> &extraDirs)
    {
        std::vector<std::string> directories = cfg.pluginDirectories();
        directories.insert(directories.end(), extraDirs.begin(), extraDirs.end());
        return collectPluginFilesFromDirs(directories, cfg.pluginExtensions());
    }

    void PluginRegistry::scanPlugins(const Config *cfg,
                                     bool forceRescan,
                                     const std::vector<std::string> &extraDirs)
    {
        if (forceRescan)
        {
            spdlog::info("Force rescanning plugins — clearing cached plugin list");
            pluginList.clear();
            pluginDescriptions.clear();
            hasScannedExternal = false;
        }

        if (cfg == nullptr && extraDirs.empty())
        {
            return;
        }
        hasScannedExternal = true;

        spdlog::debug("Loading/Reloading plugins");
        std::vector<std::string> files;
        if (cfg != nullptr)
        {
            files = collectPluginFiles(*cfg, extraDirs);
        }
        else
        {
            files = collectPluginFilesFromDirs(extraDirs, {".vst3"});
        }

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

    bool PluginRegistry::probePluginFile(std::string_view filePath,
                                         std::vector<juce::PluginDescription> *descriptionsOut,
                                         std::string *errorOut)
    {
        if (filePath.empty())
        {
            if (errorOut != nullptr)
            {
                *errorOut = "Plugin path is empty";
            }
            return false;
        }

        const std::string pathStr(filePath);
        std::error_code ec;
        if (!std::filesystem::exists(pathStr, ec))
        {
            if (errorOut != nullptr)
            {
                *errorOut = "Plugin path does not exist: " + pathStr;
            }
            return false;
        }

        juce::AudioPluginFormatManager formatManager;
        juce::addDefaultFormatsToManager(formatManager);
        juce::KnownPluginList knownList;
        juce::OwnedArray<juce::PluginDescription> found;
        const juce::String jucePath(pathStr);

        bool matchedFormat = false;
        for (int i = 0; i < formatManager.getNumFormats(); ++i)
        {
            auto *format = formatManager.getFormat(i);
            if (format == nullptr || !format->fileMightContainThisPluginType(jucePath))
            {
                continue;
            }
            matchedFormat = true;
            knownList.scanAndAddFile(jucePath, true, found, *format);
        }

        if (found.isEmpty())
        {
            if (errorOut != nullptr)
            {
                *errorOut = matchedFormat
                                ? "No valid plugins discovered inside: " + pathStr
                                : "Unsupported plugin format: " + pathStr;
            }
            return false;
        }

        if (descriptionsOut != nullptr)
        {
            descriptionsOut->clear();
            descriptionsOut->reserve(static_cast<size_t>(found.size()));
            for (const auto *desc : found)
            {
                if (desc != nullptr)
                {
                    descriptionsOut->push_back(*desc);
                }
            }
        }
        return true;
    }

    std::vector<juce::PluginDescription> PluginRegistry::getPluginListCopy() const
    {
        std::vector<juce::PluginDescription> copy = builtin::listBuiltinDescriptions();
        copy.reserve(copy.size() + static_cast<size_t>(pluginDescriptions.size()));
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
        if (auto builtinDesc = builtin::findBuiltinDescription(name))
        {
            return builtinDesc;
        }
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
        if (auto builtinInstance = builtin::createBuiltinInstance(name, sampleRate, blockSize))
        {
            return builtinInstance;
        }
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
        if (!meta.state().empty())
        {
            juce::MemoryBlock stateBlock;
            stateBlock.fromBase64Encoding(meta.state());
            if (stateBlock.getSize() > 0)
            {
                processor.setStateInformation(stateBlock.getData(), static_cast<int>(stateBlock.getSize()));
            }
        }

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
