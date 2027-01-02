#include "audio/engine/vst3/vst3_scanner.h"

#include <algorithm>
#include <cctype>
#include <filesystem>
#include <unordered_set>

#include "pluginterfaces/vst/ivstaudioprocessor.h"
#include "spdlog/spdlog.h"

namespace ducks::native
{
    namespace
    {
        [[nodiscard]] std::string toLowerCopy(std::string s)
        {
            std::transform(s.begin(), s.end(), s.begin(),
                           [](unsigned char c) { return static_cast<char>(std::tolower(c)); });
            return s;
        }

        [[nodiscard]] bool containsInstrumentCategory(const VST3::Hosting::ClassInfo &info)
        {
            for (const auto &sub : info.subCategories())
            {
                if (toLowerCopy(sub).find("instrument") != std::string::npos)
                {
                    return true;
                }
            }
            return toLowerCopy(info.subCategoriesString()).find("instrument") != std::string::npos;
        }

        [[nodiscard]] std::vector<std::string> normalizeExtensions(
            const std::vector<std::string> &extensions)
        {
            std::vector<std::string> normalized;
            normalized.reserve(extensions.size());
            for (const auto &ext : extensions)
            {
                if (ext.empty())
                {
                    continue;
                }
                std::string lower = toLowerCopy(ext);
                if (lower.front() != '.')
                {
                    lower.insert(lower.begin(), '.');
                }
                normalized.push_back(std::move(lower));
            }
            if (normalized.empty())
            {
                normalized.emplace_back(".vst3");
            }
            return normalized;
        }
    } // namespace

    bool Vst3Scanner::isBundleExtension(std::string_view lowerExt) noexcept
    {
        return lowerExt == ".vst3" || lowerExt == ".component" || lowerExt == ".lv2";
    }

    std::string Vst3Scanner::normalizePathKey(const std::string &path)
    {
        std::filesystem::path p(path);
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

    std::vector<std::string> Vst3Scanner::collectPluginFiles(
        const std::vector<std::string> &directories,
        const std::vector<std::string> &extensions)
    {
        const auto normExts = normalizeExtensions(extensions);
        std::vector<std::string> files;
        std::unordered_set<std::string> seenDirs;

        for (const auto &dir : directories)
        {
            if (dir.empty())
            {
                continue;
            }
            const std::string key = normalizePathKey(dir);
            if (!seenDirs.insert(key).second)
            {
                continue;
            }

            std::error_code ec;
            if (!std::filesystem::exists(dir, ec) || !std::filesystem::is_directory(dir, ec))
            {
                spdlog::warn("Plugin directory does not exist or is not a directory: {}", dir);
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
                    std::find(normExts.begin(), normExts.end(), ext) != normExts.end();

                std::error_code typeEc;
                if (entry.is_directory(typeEc) && isBundleExtension(ext))
                {
                    if (matchesExt)
                    {
                        files.push_back(entry.path().string());
                    }
                    it.disable_recursion_pending();
                }
                else if (entry.is_regular_file(typeEc) && matchesExt)
                {
                    files.push_back(entry.path().string());
                }
            }

            if (ec)
            {
                spdlog::error("Problem scanning plugin directory '{}': {}", dir, ec.message());
            }
        }

        return files;
    }

    VST3::Hosting::Module::Ptr Vst3Scanner::getOrLoadModule(const std::string &path,
                                                            std::string *errorOut)
    {
        if (path.empty())
        {
            if (errorOut != nullptr)
            {
                *errorOut = "Plugin path is empty";
            }
            return nullptr;
        }

        const std::string key = normalizePathKey(path);
        {
            std::lock_guard<std::mutex> lock(cacheMutex_);
            if (auto it = moduleCache_.find(key); it != moduleCache_.end())
            {
                return it->second;
            }
        }

        std::string err;
        auto module = VST3::Hosting::Module::create(path, err);
        if (!module)
        {
            if (errorOut != nullptr)
            {
                *errorOut = err.empty() ? ("Failed to load VST3 module: " + path) : err;
            }
            return nullptr;
        }

        std::lock_guard<std::mutex> lock(cacheMutex_);
        auto [it, inserted] = moduleCache_.emplace(key, std::move(module));
        return it->second;
    }

    bool Vst3Scanner::probeFile(const std::string &path,
                                std::vector<PluginDescription> *descriptionsOut,
                                std::string *errorOut)
    {
        if (path.empty())
        {
            if (errorOut != nullptr)
            {
                *errorOut = "Plugin path is empty";
            }
            return false;
        }

        std::error_code ec;
        if (!std::filesystem::exists(path, ec))
        {
            if (errorOut != nullptr)
            {
                *errorOut = "Plugin path does not exist: " + path;
            }
            return false;
        }

        const std::string ext = toLowerCopy(std::filesystem::path(path).extension().string());
        if (ext != ".vst3")
        {
            if (errorOut != nullptr)
            {
                *errorOut = "Unsupported plugin format (expected .vst3): " + path;
            }
            return false;
        }

        auto module = getOrLoadModule(path, errorOut);
        if (!module)
        {
            return false;
        }

        const auto &factory = module->getFactory();
        const auto factoryInfo = factory.info();
        const auto classInfos = factory.classInfos();

        size_t audioEffectCount = 0;
        for (const auto &info : classInfos)
        {
            if (info.category() == kVstAudioEffectClass)
            {
                ++audioEffectCount;
            }
        }

        if (audioEffectCount == 0)
        {
            if (errorOut != nullptr)
            {
                *errorOut = "No valid VST3 audio effect classes discovered inside: " + path;
            }
            return false;
        }

        if (descriptionsOut != nullptr)
        {
            descriptionsOut->clear();
            descriptionsOut->reserve(audioEffectCount);
            for (const auto &info : classInfos)
            {
                if (info.category() != kVstAudioEffectClass)
                {
                    continue;
                }

                PluginDescription desc;
                desc.pluginFormatName = "VST3";
                desc.name = info.name();
                desc.descriptiveName = info.name();
                const std::string subCats = info.subCategoriesString();
                desc.category = subCats.empty() ? "Effect" : subCats;
                desc.manufacturerName =
                    !info.vendor().empty() ? info.vendor() : factoryInfo.vendor();
                desc.version = info.version();
                desc.fileOrIdentifier = path;
                desc.classIdHex = info.ID().toString();
                desc.uniqueId = static_cast<int>(fnv1a32(desc.classIdHex) & 0x7fffffffu);
                desc.isInstrument = containsInstrumentCategory(info);
                desc.numInputChannels = desc.isInstrument ? 0 : 2;
                desc.numOutputChannels = 2;
                desc.hasSharedContainer = audioEffectCount > 1;
                descriptionsOut->push_back(std::move(desc));
            }
        }
        return true;
    }

    std::vector<PluginDescription> Vst3Scanner::scanDirectories(
        const std::vector<std::string> &directories,
        const std::vector<std::string> &extensions)
    {
        const auto files = collectPluginFiles(directories, extensions);
        std::vector<PluginDescription> results;

        for (const auto &file : files)
        {
            std::vector<PluginDescription> fileDescs;
            std::string err;
            spdlog::debug("Scanning VST3 plugin: {}", file);
            if (probeFile(file, &fileDescs, &err))
            {
                results.insert(results.end(),
                               std::make_move_iterator(fileDescs.begin()),
                               std::make_move_iterator(fileDescs.end()));
            }
            else
            {
                spdlog::warn("Skipping VST3 file '{}': {}", file, err);
            }
        }
        return results;
    }

    std::optional<VST3::Hosting::ClassInfo> Vst3Scanner::findClassInfo(
        const std::string &path,
        std::string_view classIdHex,
        std::string *errorOut)
    {
        auto module = getOrLoadModule(path, errorOut);
        if (!module)
        {
            return std::nullopt;
        }

        const auto classInfos = module->getFactory().classInfos();
        for (const auto &info : classInfos)
        {
            if (info.category() != kVstAudioEffectClass)
            {
                continue;
            }
            if (classIdHex.empty() || info.ID().toString() == classIdHex)
            {
                return info;
            }
        }

        if (errorOut != nullptr)
        {
            *errorOut = "Class ID not found in VST3 module: " + path;
        }
        return std::nullopt;
    }

    void Vst3Scanner::clearCache()
    {
        std::lock_guard<std::mutex> lock(cacheMutex_);
        moduleCache_.clear();
    }
} // namespace ducks::native
