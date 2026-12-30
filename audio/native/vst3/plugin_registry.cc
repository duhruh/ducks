#include "audio/native/vst3/plugin_registry.h"

#include <algorithm>
#include <utility>

#include "spdlog/spdlog.h"

#include "audio/native/builtin/builtin_registry.h"
#include "audio/native/vst3/vst3_host.h"

namespace ducks::native
{
    bool PluginRegistry::isBundleExtension(std::string_view lowerExt) noexcept
    {
        return Vst3Scanner::isBundleExtension(lowerExt);
    }

    bool PluginRegistry::isEmpty() const noexcept
    {
        std::lock_guard<std::mutex> lock(mutex_);
        return pluginDescriptions_.empty();
    }

    bool PluginRegistry::hasScannedExternalPlugins() const noexcept
    {
        std::lock_guard<std::mutex> lock(mutex_);
        return hasScannedExternal_;
    }

    std::vector<std::string> PluginRegistry::collectPluginFiles(
        const ducks::Config &cfg,
        const std::vector<std::string> &extraDirs)
    {
        std::vector<std::string> directories = cfg.pluginDirectories();
        directories.insert(directories.end(), extraDirs.begin(), extraDirs.end());
        return Vst3Scanner::collectPluginFiles(directories, cfg.pluginExtensions());
    }

    void PluginRegistry::scanPlugins(const ducks::Config *cfg,
                                     bool forceRescan,
                                     const std::vector<std::string> &extraDirs)
    {
        scanPlugins(cfg, extraDirs, forceRescan);
    }

    void PluginRegistry::scanPlugins(const ducks::Config *cfg,
                                     const std::vector<std::string> &extraDirs,
                                     bool forceRescan)
    {
        std::vector<std::string> directories;
        std::vector<std::string> extensions = {".vst3"};

        if (cfg != nullptr)
        {
            directories = cfg->pluginDirectories();
            extensions = cfg->pluginExtensions();
        }
        directories.insert(directories.end(), extraDirs.begin(), extraDirs.end());

        {
            std::lock_guard<std::mutex> lock(mutex_);
            if (forceRescan)
            {
                spdlog::info("Force rescanning plugins — clearing cached plugin list");
                pluginDescriptions_.clear();
                scanner_.clearCache();
                hasScannedExternal_ = false;
            }

            if (cfg == nullptr && extraDirs.empty())
            {
                return;
            }
            hasScannedExternal_ = true;
        }

        spdlog::debug("Loading/Reloading VST3 plugins");
        auto scanned = scanner_.scanDirectories(directories, extensions);

        std::lock_guard<std::mutex> lock(mutex_);
        if (forceRescan)
        {
            pluginDescriptions_ = std::move(scanned);
            return;
        }

        for (auto &desc : scanned)
        {
            const bool duplicate = std::any_of(
                pluginDescriptions_.begin(), pluginDescriptions_.end(),
                [&](const PluginDescription &existing) {
                    return existing.name == desc.name &&
                           existing.classIdHex == desc.classIdHex &&
                           existing.fileOrIdentifier == desc.fileOrIdentifier;
                });
            if (!duplicate)
            {
                pluginDescriptions_.push_back(std::move(desc));
            }
        }
    }

    bool PluginRegistry::probePluginFile(std::string_view filePath,
                                         std::vector<PluginDescription> *descriptionsOut,
                                         std::string *errorOut)
    {
        Vst3Scanner localScanner;
        return localScanner.probeFile(std::string(filePath), descriptionsOut, errorOut);
    }

    std::vector<PluginDescription> PluginRegistry::getPluginListCopy() const
    {
        std::vector<PluginDescription> copy = builtin::listBuiltinDescriptions();
        std::lock_guard<std::mutex> lock(mutex_);
        copy.reserve(copy.size() + pluginDescriptions_.size());
        copy.insert(copy.end(), pluginDescriptions_.begin(), pluginDescriptions_.end());
        return copy;
    }

    const PluginDescription *PluginRegistry::findExternalUnlocked(std::string_view name) const
    {
        for (const auto &desc : pluginDescriptions_)
        {
            if (desc.name == name)
            {
                return &desc;
            }
        }
        return nullptr;
    }

    std::optional<PluginDescription> PluginRegistry::findPlugin(std::string_view name) const
    {
        if (auto builtinDesc = builtin::findBuiltinDescription(name))
        {
            return builtinDesc;
        }

        std::lock_guard<std::mutex> lock(mutex_);
        const auto *ext = findExternalUnlocked(name);
        if (ext == nullptr)
        {
            spdlog::error("Plugin either doesn't exist or isn't loaded: {}", name);
            return std::nullopt;
        }
        return *ext;
    }

    std::unique_ptr<AudioProcessor> PluginRegistry::createInstance(std::string_view name,
                                                                   double sampleRate,
                                                                   int blockSize) const
    {
        if (auto builtinInstance = builtin::createBuiltinInstance(name, sampleRate, blockSize))
        {
            return builtinInstance;
        }

        PluginDescription desc;
        {
            std::lock_guard<std::mutex> lock(mutex_);
            const auto *ext = findExternalUnlocked(name);
            if (ext == nullptr)
            {
                spdlog::error("Plugin either doesn't exist or isn't loaded: {}", name);
                return nullptr;
            }
            desc = *ext;
        }

        std::string err;
        auto module = scanner_.getOrLoadModule(desc.fileOrIdentifier, &err);
        if (!module)
        {
            spdlog::error("Problem loading VST3 module for '{}': {}", name, err);
            return nullptr;
        }

        auto classInfo = scanner_.findClassInfo(desc.fileOrIdentifier, desc.classIdHex, &err);
        if (!classInfo)
        {
            spdlog::error("Problem locating VST3 class info for '{}': {}", name, err);
            return nullptr;
        }

        auto instance = Vst3Processor::create(std::move(module), *classInfo, desc, &err);
        if (!instance)
        {
            spdlog::error("Problem creating VST3 plugin '{}': {}", name, err);
            return nullptr;
        }

        instance->prepare(sampleRate, blockSize);
        return instance;
    }

    void PluginRegistry::applyPluginMetadata(AudioProcessor &processor,
                                             const audio::proto::v1::audio::Plugin &meta)
    {
        if (!meta.state().empty())
        {
            if (!processor.setStateBase64(meta.state()))
            {
                spdlog::warn("Failed to restore saved state for plugin '{}'", meta.name());
            }
        }

        for (const auto &param : meta.parameters())
        {
            processor.setParameterByName(param.name(), param.value());
        }
    }

    std::string PluginRegistry::captureStateBase64(AudioProcessor &processor)
    {
        return processor.getStateBase64();
    }

    std::unique_ptr<AudioProcessor> PluginRegistry::createAndRestoreInstance(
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
} // namespace ducks::native
