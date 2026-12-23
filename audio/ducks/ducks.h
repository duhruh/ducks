#ifndef DUCKS_H
#define DUCKS_H

#include <atomic>
#include <functional>
#include <memory>
#include <mutex>
#include <optional>
#include <string>
#include <unordered_map>
#include <vector>

#include <juce_audio_devices/juce_audio_devices.h>
#include <juce_audio_processors/juce_audio_processors.h>
#include <juce_audio_utils/juce_audio_utils.h>
#include <juce_core/juce_core.h>

#include "audio/proto/v1/audio/audio.pb.h"
#include "config.h"
#include "plugin_window.h"
#include "spectrum_analyser_slicer.h"

namespace ducks
{
    using AudioProcessorGraphMap = std::unordered_map<std::string, audio::proto::v1::audio::AudioProcessorGraph>;
    using AudioProcessorGraphNodeMap = std::unordered_map<std::string, juce::AudioProcessorGraph::Node::Ptr>;

    struct Device
    {
        juce::String name;
        int defaultBufferSize = 0;
        juce::StringArray inputChannelNames;
        juce::StringArray outputChannelNames;
        juce::Array<double> availableSampleRate;
        juce::Array<int> availableBufferSizes;
    };

    struct DeviceType
    {
        juce::String name;
        bool hasSeparateInputsAndOutputs = false;
        std::vector<ducks::Device> outputs;
        std::vector<ducks::Device> inputs;
    };

    struct CurrentDeviceInfo
    {
        std::string type;
        std::string name;
        double sampleRate = 0.0;
        int bufferSize = 0;
        std::vector<double> sampleRates;
        std::vector<int> bufferSizes;
    };

    class Ducks
    {
    private:
        mutable std::mutex mutex;
        std::shared_ptr<std::atomic<bool>> shuttingDownFlag;
        std::atomic<bool> useMessageThread{false};

        std::shared_ptr<Config> cfg;
        std::unique_ptr<juce::AudioDeviceManager> deviceManager;
        std::unique_ptr<juce::AudioProcessorGraph> mainProcessor;
        AudioProcessorGraphMap graphMap;
        juce::AudioProcessorPlayer player;
        std::string currentlyRunningGraph;
        std::vector<juce::String> enabledMidiInputIds;

        juce::AudioPluginFormatManager pluginFormatManager;
        juce::KnownPluginList pluginList;
        juce::OwnedArray<juce::PluginDescription> pluginDescriptions;
        juce::OwnedArray<PluginWindow> activePluginWindows;

        bool runOnMessageThread(std::function<void()> fn);

        // Audio device operations
        std::optional<ducks::Device> generateDevice(juce::AudioIODeviceType *type, const juce::String &deviceName);
        ducks::DeviceType generateDeviceType(juce::AudioIODeviceType *type);

        // Plugin operations (caller holds mutex where noted)
        int pluginIndexByNameUnlocked(const std::string &name) const;
        std::vector<std::string> getFilesByExtension() const;
        void loadPluginsUnlocked();
        std::unique_ptr<juce::AudioProcessor> getPluginInstanceUnlocked(const std::string &name, double rate, int blockSize);

        // Graph operations (caller holds mutex)
        std::unique_ptr<juce::AudioProcessor> GenerateGraphNodeUnlocked(const audio::proto::v1::audio::AudioProcessorGraph::Node &node);
        std::unique_ptr<juce::AudioProcessor> GenerateInputNode();
        std::unique_ptr<juce::AudioProcessor> GenerateOutputNode();
        std::unique_ptr<juce::AudioProcessor> GenerateMasterGainNode();
        std::unique_ptr<juce::AudioProcessor> GenerateSpectrumAnalyser();
        std::unique_ptr<juce::AudioProcessor> GenerateNode(juce::AudioProcessorGraph::AudioGraphIOProcessor::IODeviceType type);
        std::unique_ptr<juce::AudioProcessor> GeneratePluginNodeUnlocked(const audio::proto::v1::audio::AudioProcessorGraph::Node &node);
        std::optional<juce::AudioProcessorGraph::NodeAndChannel> GenerateNodeAndChannelFromPort(
            const AudioProcessorGraphNodeMap &nodeMap,
            const audio::proto::v1::audio::AudioProcessorGraph::Port &port) const;
        std::optional<juce::AudioProcessorGraph::Connection> GenerateConnectionFromProto(
            const AudioProcessorGraphNodeMap &nodeMap,
            const audio::proto::v1::audio::AudioProcessorGraph::Connection &connection) const;
        std::unique_ptr<juce::AudioProcessorGraph> GenerateGraphUnlocked(const audio::proto::v1::audio::AudioProcessorGraph &graph, bool useMain);

        juce::AudioProcessorGraph *getGraphUnlocked(const std::string &id) const;
        juce::AudioProcessorGraph::Node *getNodeUnlocked(const std::string &s) const;
        bool GenerateProtoGraphUnlocked(const std::string &id, audio::proto::v1::audio::AudioProcessorGraph *graph) const;

        // Midi operations
        void setupDefaultMidiDevicesUnlocked();
        std::unique_ptr<juce::AudioProcessor> GenerateMidiInputNode();
        std::unique_ptr<juce::AudioProcessor> GenerateMidiOutputNode();

        static std::vector<std::string> splitString(const std::string &str, char delim);

    public:
        static const int kaudioProcessorMaximumStringLength = 100;
        static constexpr const char *kMainAudioInput = "__MAIN_AUDIO_INPUT__";
        static constexpr const char *kMainAudioOutput = "__MAIN_AUDIO_OUTPUT__";
        static constexpr const char *kMainMidiInput = "__MAIN_MIDI_INPUT__";
        static constexpr const char *kMainMidiOutput = "__MAIN_MIDI_OUTPUT__";
        static constexpr const char *kMasterGain = "__MASTER_GAIN__";
        static constexpr const char *kSpectrumAnalyser = "__SPECTRUM_ANALYSER__";
        static constexpr const char *kWrapperGraphId = "__WRAPPER_GRAPH__";

        Ducks();
        ~Ducks();

        void setUseMessageThread(bool enabled);
        void setConfig(std::shared_ptr<Config> cfg);
        void shutdown();

        // Audio device operations
        std::string Start(int inputChannels, int outputChannels);
        std::vector<ducks::DeviceType> ListAudioDevices();
        std::string setAudioDevice(const std::string &type, const std::string &input, const std::string &output);
        std::optional<CurrentDeviceInfo> CurrentAudioDeviceInfo();

        // Plugin operations
        std::vector<juce::PluginDescription> getPluginListCopy();
        std::unique_ptr<juce::AudioProcessor> getPluginInstance(const std::string &name, double rate, int blockSize);
        std::optional<juce::PluginDescription> getPlugin(const std::string &name);
        bool setNodeParam(const std::string &s, const std::string &param, float value);
        juce::AudioProcessorGraph::Node *getNode(const std::string &s);

        // Graph operations
        static juce::uint32 stringToUint(const std::string &s);
        static juce::AudioProcessorGraph::NodeID stringToNodeID(const std::string &str);
        static audio::proto::v1::audio::AudioProcessorGraph GenerateWrapperGraph(const std::string &id);

        bool CreateGraph(const audio::proto::v1::audio::AudioProcessorGraph &graph);
        bool EnableGraph(const std::string &id, std::string *errorOut = nullptr);
        AudioProcessorGraphMap ListGraphs() const;

        bool AddNode(const std::string &id, const audio::proto::v1::audio::AudioProcessorGraph::Node &node, std::string *errorOut = nullptr);
        bool DeleteNode(const std::string &id, const audio::proto::v1::audio::AudioProcessorGraph::Node &node, std::string *errorOut = nullptr);
        bool AddConnection(const std::string &id, const audio::proto::v1::audio::AudioProcessorGraph::Connection &con, std::string *errorOut = nullptr);
        bool DeleteConnection(const std::string &id, const audio::proto::v1::audio::AudioProcessorGraph::Connection &con, std::string *errorOut = nullptr);

        std::shared_ptr<SpectrumAnalyserSlicer> getSlicer();
        juce::AudioProcessorGraph *getGraph(const std::string &id);

        bool GenerateProtoGraph(const std::string &id, audio::proto::v1::audio::AudioProcessorGraph *graph) const;
        bool GetCurrentGraph(audio::proto::v1::audio::AudioProcessorGraph *graph) const;
        void StopGraph();

        // Midi operations
        juce::Array<juce::MidiDeviceInfo> listMidiDevices();
        void addMidiDevice(const std::string &device);
        void ToggleMidiDevice(const std::string &device, bool enabled);

        void StartAndLoad(int inputChannels, int outputChannels);

        bool launchPluginEditor(const std::string &id,
                                const audio::proto::v1::audio::AudioProcessorGraph::GUIData::Position &pos,
                                std::shared_ptr<EditSession> session,
                                std::string *errorOut = nullptr);
    };
} // namespace ducks

#endif
