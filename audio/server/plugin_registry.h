#pragma once

#include <memory>
#include <mutex>
#include <optional>
#include <string>
#include <string_view>
#include <vector>

#include "audio/server/config.h"
#include "audio/engine/processor.h"
#include "audio/engine/types.h"
#include "audio/engine/vst3/vst3_scanner.h"
#include "audio/proto/v1/audio/audio.pb.h"

namespace ducks::native
{
    class PluginRegistry final
    {
    public:
        static constexpr int kMaxParameterNameLength = AudioProcessor::kMaxParameterNameLength;

        PluginRegistry() = default;
        ~PluginRegistry() = default;

        PluginRegistry(const PluginRegistry &) = delete;
        PluginRegistry &operator=(const PluginRegistry &) = delete;
        PluginRegistry(PluginRegistry &&) = delete;
        PluginRegistry &operator=(PluginRegistry &&) = delete;

        void scanPlugins(const ducks::Config *cfg,
                         const std::vector<std::string> &extraDirs = {},
                         bool forceRescan = false);
        void scanPlugins(const ducks::Config *cfg,
                         bool forceRescan,
                         const std::vector<std::string> &extraDirs = {});

        [[nodiscard]] bool isEmpty() const noexcept;
        [[nodiscard]] bool hasScannedExternalPlugins() const noexcept;
        [[nodiscard]] std::vector<PluginDescription> getPluginListCopy() const;
        [[nodiscard]] std::optional<PluginDescription> findPlugin(std::string_view name) const;

        [[nodiscard]] std::unique_ptr<AudioProcessor> createInstance(std::string_view name,
                                                                     double sampleRate,
                                                                     int blockSize) const;
        [[nodiscard]] std::unique_ptr<AudioProcessor> createAndRestoreInstance(
            const audio::proto::v1::audio::Plugin &meta,
            double sampleRate,
            int blockSize) const;

        static void applyPluginMetadata(AudioProcessor &processor,
                                        const audio::proto::v1::audio::Plugin &meta);
        [[nodiscard]] static std::string captureStateBase64(AudioProcessor &processor);

        [[nodiscard]] static std::vector<std::string> collectPluginFiles(
            const ducks::Config &cfg,
            const std::vector<std::string> &extraDirs = {});
        [[nodiscard]] static bool probePluginFile(
            std::string_view filePath,
            std::vector<PluginDescription> *descriptionsOut = nullptr,
            std::string *errorOut = nullptr);
        [[nodiscard]] static bool isBundleExtension(std::string_view lowerExt) noexcept;

    private:
        [[nodiscard]] const PluginDescription *findExternalUnlocked(std::string_view name) const;

        mutable std::mutex mutex_;
        mutable Vst3Scanner scanner_;
        std::vector<PluginDescription> pluginDescriptions_;
        bool hasScannedExternal_ = false;
    };
} // namespace ducks::native
