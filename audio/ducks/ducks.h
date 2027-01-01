#pragma once

#include <atomic>
#include <functional>
#include <memory>
#include <mutex>
#include <optional>
#include <string>
#include <string_view>
#include <vector>

#include <juce_audio_devices/juce_audio_devices.h>
#include <juce_audio_processors/juce_audio_processors.h>
#include <juce_audio_utils/juce_audio_utils.h>
#include <juce_core/juce_core.h>

#include "audio/proto/v1/audio/audio.pb.h"
#include "config.h"
#include "device_controller.h"
#include "graph_builder.h"
#include "mic_check.h"
#include "mixer/app_audio_router.h"
#include "mixer/mixer_engine.h"
#include "mixer/virtual_driver_bridge.h"
#include "mixer/wasapi_app_capture.h"
#include "plugin_registry.h"
#include "plugin_window.h"
#include "spectrum_analyser_slicer.h"

namespace ducks
{
    class Ducks final
    {
    public:
        static constexpr int kaudioProcessorMaximumStringLength = PluginRegistry::kMaxParameterNameLength;
        static constexpr const char *kMainAudioInput = GraphBuilder::kMainAudioInput;
        static constexpr const char *kMainAudioOutput = GraphBuilder::kMainAudioOutput;
        static constexpr const char *kMainMidiInput = GraphBuilder::kMainMidiInput;
        static constexpr const char *kMainMidiOutput = GraphBuilder::kMainMidiOutput;
        static constexpr const char *kMasterGain = GraphBuilder::kMasterGain;
        static constexpr const char *kSpectrumAnalyser = GraphBuilder::kSpectrumAnalyser;
        static constexpr const char *kWrapperGraphId = GraphBuilder::kWrapperGraphId;

        Ducks();
        ~Ducks();

        Ducks(const Ducks &) = delete;
        Ducks &operator=(const Ducks &) = delete;
        Ducks(Ducks &&) = delete;
        Ducks &operator=(Ducks &&) = delete;

        void setUseMessageThread(bool enabled);
        void setConfig(std::shared_ptr<Config> config);
        void setExtraPluginDirectories(std::vector<std::string> dirs);
        void shutdown();

        // Audio device operations
        void StartAndLoad(int inputChannels, int outputChannels);
        std::string Start(int inputChannels, int outputChannels);
        [[nodiscard]] std::vector<DeviceType> ListAudioDevices(std::string_view typeFilter = {});
        std::string setAudioDevice(std::string_view type,
                                   std::string_view input,
                                   std::string_view output);
        [[nodiscard]] std::optional<CurrentDeviceInfo> CurrentAudioDeviceInfo() const;

        // Plugin operations
        [[nodiscard]] std::vector<juce::PluginDescription> getPluginListCopy(bool forceRescan = false);
        [[nodiscard]] std::unique_ptr<juce::AudioProcessor> getPluginInstance(std::string_view name,
                                                                              double rate,
                                                                              int blockSize);
        [[nodiscard]] std::optional<juce::PluginDescription> getPlugin(std::string_view name) const;
        bool setNodeParam(std::string_view nodePath, std::string_view param, float value);
        [[nodiscard]] juce::AudioProcessorGraph::Node *getNode(std::string_view nodePath);

        // Graph helpers delegated to GraphBuilder
        [[nodiscard]] static juce::uint32 stringToUint(std::string_view s) noexcept;
        [[nodiscard]] static juce::AudioProcessorGraph::NodeID stringToNodeID(std::string_view str) noexcept;
        [[nodiscard]] static audio::proto::v1::audio::AudioProcessorGraph GenerateWrapperGraph(std::string_view id);

        // Graph operations
        bool CreateGraph(const audio::proto::v1::audio::AudioProcessorGraph &graph);
        bool EnableGraph(std::string_view id, std::string *errorOut = nullptr);
        [[nodiscard]] AudioProcessorGraphMap ListGraphs() const;

        bool AddNode(std::string_view id,
                     const audio::proto::v1::audio::AudioProcessorGraph::Node &node,
                     std::string *errorOut = nullptr);
        bool DeleteNode(std::string_view id,
                        const audio::proto::v1::audio::AudioProcessorGraph::Node &node,
                        std::string *errorOut = nullptr);
        bool AddConnection(std::string_view id,
                           const audio::proto::v1::audio::AudioProcessorGraph::Connection &con,
                           std::string *errorOut = nullptr);
        bool DeleteConnection(std::string_view id,
                              const audio::proto::v1::audio::AudioProcessorGraph::Connection &con,
                              std::string *errorOut = nullptr);

        [[nodiscard]] std::shared_ptr<SpectrumAnalyserSlicer> getSlicer() const;
        [[nodiscard]] juce::AudioProcessorGraph *getGraph(std::string_view id);

        bool GenerateProtoGraph(std::string_view id,
                                audio::proto::v1::audio::AudioProcessorGraph *graph) const;
        bool GetCurrentGraph(audio::proto::v1::audio::AudioProcessorGraph *graph) const;
        void StopGraph();

        // Multi-channel mixer operations
        [[nodiscard]] std::vector<AudioAppInfo> ListAudioApps() const;
        bool SetMixerState(const audio::proto::v1::audio::MixerState &state, std::string *errorOut = nullptr);
        [[nodiscard]] audio::proto::v1::audio::MixerState GetMixerState() const;
        [[nodiscard]] audio::proto::v1::audio::MixerMetersResponse GetMixerMeters() const;

        // Track 1-4 Studio Suite operations
        [[nodiscard]] audio::proto::v1::audio::NodeMetersResponse GetNodeMeters(std::string_view graphId) const;
        [[nodiscard]] audio::proto::v1::audio::MicCheckResponse MicCheckControl(
            audio::proto::v1::audio::MicCheckAction action);
        bool PlaySoundboardClip(std::string_view clipId,
                                std::string_view filePath,
                                float volume,
                                std::string *errorOut = nullptr);
        void StopSoundboardClips(std::string_view clipId = {});
        [[nodiscard]] AppRouteResult RouteAppToDevice(uint32_t pid, std::string_view deviceName) const;
        [[nodiscard]] SystemDefaultAudioDevices GetSystemDefaultAudioDevices() const;
        [[nodiscard]] AppRouteResult SetSystemDefaultAudioDevice(SystemDefaultRole role,
                                                                 std::string_view deviceName) const;
        [[nodiscard]] VirtualDriverDetection GetVirtualDriverStatus();

        // MIDI operations
        [[nodiscard]] static juce::Array<juce::MidiDeviceInfo> listMidiDevices();
        void addMidiDevice(std::string_view device);
        void ToggleMidiDevice(std::string_view device, bool enabled);

        // Plugin editor window management
        bool launchPluginEditor(std::string_view id,
                                const audio::proto::v1::audio::AudioProcessorGraph::GUIData::Position &pos,
                                std::shared_ptr<EditSession> session,
                                std::string *errorOut = nullptr);

    private:
        bool runOnMessageThread(std::function<void()> fn);
        [[nodiscard]] GraphBuilder::PluginNodeFactory makePluginNodeFactoryUnlocked() const;
        [[nodiscard]] juce::AudioProcessorGraph *getGraphUnlocked(std::string_view id) const;
        [[nodiscard]] juce::AudioProcessorGraph::Node *getNodeUnlocked(std::string_view nodePath) const;
        bool generateProtoGraphUnlocked(std::string_view id,
                                        audio::proto::v1::audio::AudioProcessorGraph *graph) const;

        mutable std::mutex mutex;
        std::shared_ptr<std::atomic<bool>> shuttingDownFlag;
        std::atomic<bool> useMessageThread{false};

        std::shared_ptr<Config> cfg;
        std::vector<std::string> extraPluginDirectories;
        AudioDeviceController deviceController;
        PluginRegistry pluginRegistry;
        std::unique_ptr<juce::AudioProcessorGraph> mainProcessor;
        AudioProcessorGraphMap graphMap;
        juce::AudioProcessorPlayer player;
        std::string currentlyRunningGraph;
        juce::OwnedArray<PluginWindow> activePluginWindows;
        MixerEngine mixerEngine;
        std::shared_ptr<SpectrumAnalyserSlicer> mixerSlicer;
    };
} // namespace ducks
