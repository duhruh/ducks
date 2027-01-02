#pragma once

#include <atomic>
#include <chrono>
#include <functional>
#include <memory>
#include <mutex>
#include <optional>
#include <string>
#include <string_view>
#include <vector>

#include "audio/native/config.h"
#include "audio/native/mixer/app_audio_router.h"
#include "audio/native/mixer/virtual_driver_bridge.h"
#include "audio/native/mixer/wasapi_app_capture.h"
#include "audio/native/audio_graph.h"
#include "audio/native/device_controller.h"
#include "audio/native/graph_builder.h"
#include "audio/native/message_loop.h"
#include "audio/native/mic_check.h"
#include "audio/native/mixer/mixer_engine.h"
#include "audio/native/spectrum_analyser_slicer.h"
#include "audio/native/types.h"
#include "audio/native/vst3/plugin_registry.h"
#include "audio/native/vst3/plugin_window.h"
#include "audio/proto/v1/audio/audio.pb.h"

namespace ducks::native
{
    class NativeEngine final
    {
    public:
        static constexpr int kMaxParameterNameLength = PluginRegistry::kMaxParameterNameLength;
        static constexpr const char *kMainAudioInput = GraphBuilder::kMainAudioInput;
        static constexpr const char *kMainAudioOutput = GraphBuilder::kMainAudioOutput;
        static constexpr const char *kMainMidiInput = GraphBuilder::kMainMidiInput;
        static constexpr const char *kMainMidiOutput = GraphBuilder::kMainMidiOutput;
        static constexpr const char *kMasterGain = GraphBuilder::kMasterGain;
        static constexpr const char *kMicCheck = GraphBuilder::kMicCheck;
        static constexpr const char *kSpectrumAnalyser = GraphBuilder::kSpectrumAnalyser;
        static constexpr const char *kWrapperGraphId = GraphBuilder::kWrapperGraphId;

        explicit NativeEngine(MessageLoop *messageLoop = nullptr);
        ~NativeEngine();

        NativeEngine(const NativeEngine &) = delete;
        NativeEngine &operator=(const NativeEngine &) = delete;
        NativeEngine(NativeEngine &&) = delete;
        NativeEngine &operator=(NativeEngine &&) = delete;

        void setUseMessageThread(bool enabled);
        void setConfig(std::shared_ptr<ducks::Config> config);
        void setExtraPluginDirectories(std::vector<std::string> dirs);
        void shutdown();

        // Audio device operations
        void StartAndLoad(int inputChannels, int outputChannels);
        std::string Start(int inputChannels, int outputChannels);
        [[nodiscard]] std::vector<DeviceType> ListAudioDevices(std::string_view typeFilter = {});
        std::string setAudioDevice(std::string_view type,
                                   std::string_view input,
                                   std::string_view output,
                                   double sampleRate = 0.0,
                                   int bufferSize = 0);
        [[nodiscard]] std::optional<CurrentDeviceInfo> CurrentAudioDeviceInfo() const;

        // Plugin operations
        [[nodiscard]] std::vector<PluginDescription> getPluginListCopy(bool forceRescan = false);
        [[nodiscard]] std::unique_ptr<AudioProcessor> getPluginInstance(std::string_view name,
                                                                        double rate,
                                                                        int blockSize);
        [[nodiscard]] std::optional<PluginDescription> getPlugin(std::string_view name) const;
        bool setNodeParam(std::string_view nodePath, std::string_view param, float value);
        [[nodiscard]] AudioGraph::Node *getNode(std::string_view nodePath);

        // Graph helpers delegated to GraphBuilder
        [[nodiscard]] static uint32_t stringToUint(std::string_view s) noexcept;
        [[nodiscard]] static AudioGraph::NodeId stringToNodeID(std::string_view str) noexcept;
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
        void setSpectrumTapSource(std::string_view sourceId);
        [[nodiscard]] AudioGraph *getGraph(std::string_view id);

        bool GenerateProtoGraph(std::string_view id,
                                audio::proto::v1::audio::AudioProcessorGraph *graph) const;
        bool GetCurrentGraph(audio::proto::v1::audio::AudioProcessorGraph *graph) const;
        void StopGraph();

        // Multi-channel mixer operations
        [[nodiscard]] std::vector<ducks::AudioAppInfo> ListAudioApps() const;
        bool SetMixerState(const audio::proto::v1::audio::MixerState &state, std::string *errorOut = nullptr);
        [[nodiscard]] audio::proto::v1::audio::MixerState GetMixerState() const;
        [[nodiscard]] audio::proto::v1::audio::MixerMetersResponse GetMixerMeters() const;

        // v0.7.0 Studio Suite operations
        [[nodiscard]] audio::proto::v1::audio::NodeMetersResponse GetNodeMeters(std::string_view graphId) const;
        [[nodiscard]] audio::proto::v1::audio::MicCheckResponse MicCheckControl(
            audio::proto::v1::audio::MicCheckAction action);
        bool PlaySoundboardClip(std::string_view clipId,
                                std::string_view filePath,
                                float volume,
                                std::string *errorOut = nullptr);
        void StopSoundboardClips(std::string_view clipId = {});
        [[nodiscard]] ducks::AppRouteResult RouteAppToDevice(uint32_t pid, std::string_view deviceName) const;
        [[nodiscard]] ducks::SystemDefaultAudioDevices GetSystemDefaultAudioDevices() const;
        [[nodiscard]] ducks::AppRouteResult SetSystemDefaultAudioDevice(ducks::SystemDefaultRole role,
                                                                        std::string_view deviceName) const;
        [[nodiscard]] ducks::VirtualDriverDetection GetVirtualDriverStatus();

        // MIDI operations
        [[nodiscard]] static std::vector<MidiDeviceInfo> listMidiDevices();
        void addMidiDevice(std::string_view device);
        void ToggleMidiDevice(std::string_view device, bool enabled);

        // Plugin editor window management
        bool launchPluginEditor(std::string_view id,
                                const audio::proto::v1::audio::AudioProcessorGraph::GUIData::Position &pos,
                                std::shared_ptr<EditSession> session,
                                std::string *errorOut = nullptr);

        // Test helper: disable hardware endpoint opening in MixerEngine.
        void setOpenMixerEndpoints(bool openEndpoints) noexcept;

    private:
        bool runOnMessageThread(std::function<void()> fn);
        void attachGraphAudioCallbackUnlocked();
        void closeAllPluginWindows();
        [[nodiscard]] GraphBuilder::PluginNodeFactory makePluginNodeFactoryUnlocked() const;
        [[nodiscard]] AudioGraph *getGraphUnlocked(std::string_view id) const;
        [[nodiscard]] AudioGraph::Node *getNodeUnlocked(std::string_view nodePath) const;
        bool generateProtoGraphUnlocked(std::string_view id,
                                        audio::proto::v1::audio::AudioProcessorGraph *graph) const;

        mutable std::mutex mutex_;
        std::shared_ptr<std::atomic<bool>> shuttingDownFlag_;
        std::atomic<bool> useMessageThread_{false};
        MessageLoop *messageLoop_ = nullptr;

        std::shared_ptr<ducks::Config> cfg_;
        std::vector<std::string> extraPluginDirectories_;
        AudioDeviceController deviceController_;
        PluginRegistry pluginRegistry_;

        std::shared_ptr<AudioGraph> mainProcessor_;
        AudioProcessorGraphMap graphMap_;
        std::string currentlyRunningGraph_;
        AudioBuffer callbackBuffer_{2, 4096};
        MidiBuffer callbackMidi_;

        std::mutex windowsMutex_;
        std::vector<std::unique_ptr<PluginWindow>> activePluginWindows_;

        MixerEngine mixerEngine_;
        std::shared_ptr<SpectrumAnalyserSlicer> mixerSlicer_;
        std::atomic<bool> mixerSlicerStop_{false};
        std::thread mixerSlicerThread_;
        std::chrono::steady_clock::time_point lastDeviceRefresh_{};
    };
} // namespace ducks::native
