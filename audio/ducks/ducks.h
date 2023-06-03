
#ifndef DUCKS_H
#define DUCKS_H
#include <map>
#include <memory>
#include <string>

#include <juce_audio_devices/juce_audio_devices.h>
#include <juce_audio_processors/juce_audio_processors.h>
#include <juce_audio_utils/juce_audio_utils.h>
#include <juce_core/juce_core.h>

#include "config.h"
#include "audio/proto/v1/audio/audio.pb.h"
#include "audio/proto/v1/audio/audio.grpc.pb.h"
#include "editor_thread.h"
#include "plugin_window.h"
#include "spectrum_analyser_slicer.h"

namespace ducks
{
    typedef std::unordered_map<std::string, audio::proto::v1::audio::AudioProcessorGraph> AudioProcessorGraphMap;
    typedef std::unordered_map<std::string, juce::AudioProcessorGraph::Node::Ptr> AudioProcessorGraphNodeMap;

    struct Device
    {
        juce::String name;
        int defaultBufferSize;
        juce::StringArray inputChannelNames;
        juce::StringArray outputChannelNames;
        juce::Array<double> availableSampleRate;
        juce::Array<int> availableBufferSizes;
    };
    struct DeviceType
    {
        // The name of this type of driver that this object manages.
        // This will be something like "DirectSound", "ASIO", "CoreAudio", "ALSA", etc.
        juce::String name;
        bool hasSeparateInputsAndOutputs;
        std::vector<ducks::Device> outputs;
        std::vector<ducks::Device> inputs;
    };

    class Ducks
    {
    private:
        std::shared_ptr<Config> cfg;
        std::unique_ptr<juce::AudioDeviceManager> deviceManager;
        // mainProcessor is the main graph for ducks
        std::unique_ptr<juce::AudioProcessorGraph> mainProcessor;
        // graphMap holds the user created maps
        AudioProcessorGraphMap graphMap;
        juce::AudioProcessorPlayer player;
        std::string currentlyRunningGraph;

        // The thread pool for booting plugin uis
        juce::ThreadPool pool;
        juce::OwnedArray<juce::ThreadPoolJob> jobsInProgress;

        // Plugin objects
        juce::AudioPluginFormatManager pluginFormatManager;
        juce::KnownPluginList pluginList;

        // Holds the list of the currently loaded plugins
        juce::OwnedArray<juce::PluginDescription> pluginDescriptions;
        // Holds a list of all of the currently active pluginw windows
        juce::OwnedArray<PluginWindow> activePluginWindows;
        // Audio device operations
        ducks::Device generateDevice(juce::AudioIODeviceType *type, juce::String deviceNames);
        ducks::DeviceType generateDeviceType(juce::AudioIODeviceType *type);

        // Plugin operations
        int pluginIndexByName(std::string name);
        std::vector<std::string> getFilesByExtension();
        void loadPlugins();

        // Graph operations
        std::unique_ptr<juce::AudioProcessor> GenerateGraphNode(const audio::proto::v1::audio::AudioProcessorGraph::Node node);
        std::unique_ptr<juce::AudioProcessor> GenerateInputNode();
        std::unique_ptr<juce::AudioProcessor> GenerateOutputNode();
        std::unique_ptr<juce::AudioProcessor> GenerateMasterGainNode();
        std::unique_ptr<juce::AudioProcessor> GenerateSpectrumAnalyser();
        std::unique_ptr<juce::AudioProcessor> GenerateNode(juce::AudioProcessorGraph::AudioGraphIOProcessor::IODeviceType type);
        std::unique_ptr<juce::AudioProcessor> GeneratePluginNode(const audio::proto::v1::audio::AudioProcessorGraph::Node node);
        juce::AudioProcessorGraph::NodeAndChannel GenerateNodeAndChannelFromPort(AudioProcessorGraphNodeMap nodeMap, audio::proto::v1::audio::AudioProcessorGraph::Port port);
        juce::AudioProcessorGraph::Connection GenerateConnectionFromProto(AudioProcessorGraphNodeMap nodeMap, audio::proto::v1::audio::AudioProcessorGraph::Connection connection);

        juce::AudioProcessorGraph::NodeID stringToNodeID(std::string str);
        juce::uint32 stringToUint(std::string s);
        std::string GenerateWrapperGraph(std::string id);
        std::string GenerateWrapperGraphNode(std::string id, std::string type);
        std::string GenerateWrapperGraphConnectionPort(std::string id, std::string type, bool midi);
        std::string GenerateWrapperGraphConnection(std::string fnodeId, std::string fchannel, std::string tnodeId, std::string tchannel, bool midi);
        std::string GenerateNode(std::string id);
        std::unique_ptr<juce::AudioProcessorGraph> GenerateGraph(const audio::proto::v1::audio::AudioProcessorGraph graph, bool useMain);

        // Midi operations
        void setupDefaultMidiDevices();
        std::unique_ptr<juce::AudioProcessor> GenerateMidiInputNode();
        std::unique_ptr<juce::AudioProcessor> GenerateMidiOutputNode();

    public:
        Ducks();

        void setConfig(std::shared_ptr<Config> cfg);
        void shutdown();

        // Audio device operations
        std::string Start(int inputChannels, int outputChannels);
        std::vector<ducks::DeviceType> ListAudioDevices();
        std::string setAudioDevice(std::string type, std::string input, std::string output);
        juce::AudioIODevice *CurrentAudioDevice();

        // Plugin operations
        const static int kaudioProcessorMaximumStringLength = 100;
        juce::OwnedArray<juce::PluginDescription> const &getPluginList();
        std::unique_ptr<juce::AudioProcessor> getPluginInstance(std::string name, double rate, int blockSize);
        const juce::PluginDescription &getPlugin(std::string name);
        void setNodeParam(std::string s, std::string param, float value);
        juce::AudioProcessorGraph::Node *getNode(std::string s);

        // Graph operations
        const std::string kMainAudioInput = "__MAIN_AUDIO_INPUT__";
        const std::string kMainAudioOutput = "__MAIN_AUDIO_OUTPUT__";
        const std::string kMainMidiInput = "__MAIN_MIDI_INPUT__";
        const std::string kMainMidiOutput = "__MAIN_MIDI_OUTPUT__";
        const std::string kMasterGain = "__MASTER_GAIN__";
        const std::string kSpectrumAnalyser = "__SPECTRUM_ANALYSER__";
        void CreateGraph(const audio::proto::v1::audio::AudioProcessorGraph graph);
        void EnableGraph(std::string id);
        AudioProcessorGraphMap ListGraphs();

        void AddNode(std::string id, audio::proto::v1::audio::AudioProcessorGraph::Node node);
        void DeleteNode(std::string id, audio::proto::v1::audio::AudioProcessorGraph::Node node);
        void AddConnection(std::string id, audio::proto::v1::audio::AudioProcessorGraph::Connection con);
        void DeleteConnection(std::string id, audio::proto::v1::audio::AudioProcessorGraph::Connection con);

        std::shared_ptr<SpectrumAnalyserSlicer> getSlicer();

        juce::AudioProcessorGraph *getGraph(std::string id);

        void GenerateProtoGraph(std::string id, audio::proto::v1::audio::AudioProcessorGraph *graph);
        void GetCurrentGraph(audio::proto::v1::audio::AudioProcessorGraph *graph);
        void StopGraph();

        // Midi operations
        juce::Array<juce::MidiDeviceInfo> listMidiDevices();
        void addMidiDevice(std::string device);
        void ToggleMidiDevice(std::string device, bool enabled);

        void StartAndLoad(int inputChannels, int outputChannels);

        void launchPluginEditor(grpc::ServerContext *context, grpc::ServerWriter<audio::proto::v1::audio::EditPluginResponse> *writer, std::string id, audio::proto::v1::audio::AudioProcessorGraph::GUIData::Position pos);
    };
} // namespace ducks
#endif