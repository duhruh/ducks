#pragma once

#include <memory>
#include <optional>
#include <string>
#include <string_view>
#include <vector>

#include <juce_audio_processors/juce_audio_processors.h>
#include <juce_core/juce_core.h>

#include "audio/proto/v1/audio/audio.pb.h"
#include "config.h"

namespace ducks
{
    class PluginRegistry final
    {
    public:
        static constexpr int kMaxParameterNameLength = 100;

        PluginRegistry();
        ~PluginRegistry() = default;

        PluginRegistry(const PluginRegistry &) = delete;
        PluginRegistry &operator=(const PluginRegistry &) = delete;
        PluginRegistry(PluginRegistry &&) = delete;
        PluginRegistry &operator=(PluginRegistry &&) = delete;

        void scanPlugins(const Config *cfg,
                         bool forceRescan = false,
                         const std::vector<std::string> &extraDirs = {});
        [[nodiscard]] bool isEmpty() const noexcept;
        [[nodiscard]] bool hasScannedExternalPlugins() const noexcept;
        [[nodiscard]] std::vector<juce::PluginDescription> getPluginListCopy() const;
        [[nodiscard]] std::optional<juce::PluginDescription> findPlugin(std::string_view name) const;
        [[nodiscard]] std::unique_ptr<juce::AudioPluginInstance> createInstance(std::string_view name,
                                                                                double sampleRate,
                                                                                int blockSize) const;
        [[nodiscard]] std::unique_ptr<juce::AudioPluginInstance> createAndRestoreInstance(
            const audio::proto::v1::audio::Plugin &meta,
            double sampleRate,
            int blockSize) const;

        static void applyPluginMetadata(juce::AudioProcessor &processor,
                                        const audio::proto::v1::audio::Plugin &meta);
        [[nodiscard]] static std::string captureStateBase64(juce::AudioProcessor &processor);
        [[nodiscard]] static std::vector<std::string> collectPluginFiles(
            const Config &cfg,
            const std::vector<std::string> &extraDirs = {});
        [[nodiscard]] static bool probePluginFile(
            std::string_view filePath,
            std::vector<juce::PluginDescription> *descriptionsOut = nullptr,
            std::string *errorOut = nullptr);
        [[nodiscard]] static bool isBundleExtension(std::string_view lowerExt) noexcept;

    private:
        [[nodiscard]] int indexByName(std::string_view name) const;

        juce::AudioPluginFormatManager pluginFormatManager;
        juce::KnownPluginList pluginList;
        juce::OwnedArray<juce::PluginDescription> pluginDescriptions;
        bool hasScannedExternal = false;
    };
} // namespace ducks
