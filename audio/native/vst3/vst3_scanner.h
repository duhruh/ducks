#pragma once

#include <mutex>
#include <optional>
#include <string>
#include <string_view>
#include <unordered_map>
#include <vector>

#include "public.sdk/source/vst/hosting/module.h"

#include "audio/native/types.h"

namespace ducks::native
{
    class Vst3Scanner final
    {
    public:
        Vst3Scanner() = default;
        ~Vst3Scanner() = default;

        Vst3Scanner(const Vst3Scanner &) = delete;
        Vst3Scanner &operator=(const Vst3Scanner &) = delete;
        Vst3Scanner(Vst3Scanner &&) = delete;
        Vst3Scanner &operator=(Vst3Scanner &&) = delete;

        [[nodiscard]] static bool isBundleExtension(std::string_view lowerExt) noexcept;

        [[nodiscard]] static std::vector<std::string> collectPluginFiles(
            const std::vector<std::string> &directories,
            const std::vector<std::string> &extensions = {".vst3"});

        [[nodiscard]] std::vector<PluginDescription> scanDirectories(
            const std::vector<std::string> &directories,
            const std::vector<std::string> &extensions = {".vst3"});

        [[nodiscard]] bool probeFile(const std::string &path,
                                     std::vector<PluginDescription> *descriptionsOut,
                                     std::string *errorOut = nullptr);

        [[nodiscard]] VST3::Hosting::Module::Ptr getOrLoadModule(const std::string &path,
                                                                 std::string *errorOut = nullptr);

        [[nodiscard]] std::optional<VST3::Hosting::ClassInfo> findClassInfo(
            const std::string &path,
            std::string_view classIdHex,
            std::string *errorOut = nullptr);

        void clearCache();

    private:
        [[nodiscard]] static std::string normalizePathKey(const std::string &path);

        mutable std::mutex cacheMutex_;
        std::unordered_map<std::string, VST3::Hosting::Module::Ptr> moduleCache_;
    };
} // namespace ducks::native
