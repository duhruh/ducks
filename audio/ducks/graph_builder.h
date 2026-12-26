#pragma once

#include <functional>
#include <memory>
#include <optional>
#include <string>
#include <string_view>
#include <unordered_map>
#include <vector>

#include <juce_audio_processors/juce_audio_processors.h>
#include <juce_core/juce_core.h>

#include "audio/proto/v1/audio/audio.pb.h"

namespace ducks
{
    using AudioProcessorGraphMap = std::unordered_map<std::string, audio::proto::v1::audio::AudioProcessorGraph>;
    using AudioProcessorGraphNodeMap = std::unordered_map<std::string, juce::AudioProcessorGraph::Node::Ptr>;

    class GraphBuilder final
    {
    public:
        static constexpr const char *kMainAudioInput = "__MAIN_AUDIO_INPUT__";
        static constexpr const char *kMainAudioOutput = "__MAIN_AUDIO_OUTPUT__";
        static constexpr const char *kMainMidiInput = "__MAIN_MIDI_INPUT__";
        static constexpr const char *kMainMidiOutput = "__MAIN_MIDI_OUTPUT__";
        static constexpr const char *kMasterGain = "__MASTER_GAIN__";
        static constexpr const char *kMicCheck = "__MIC_CHECK__";
        static constexpr const char *kSpectrumAnalyser = "__SPECTRUM_ANALYSER__";
        static constexpr const char *kWrapperGraphId = "__WRAPPER_GRAPH__";

        using PluginNodeFactory =
            std::function<std::unique_ptr<juce::AudioProcessor>(const audio::proto::v1::audio::AudioProcessorGraph::Node &)>;

        GraphBuilder() = delete;

        [[nodiscard]] static juce::uint32 hashNodeId(std::string_view id) noexcept;
        [[nodiscard]] static juce::AudioProcessorGraph::NodeID toNodeId(std::string_view id) noexcept;
        [[nodiscard]] static std::vector<std::string_view> splitNodePath(std::string_view path, char delim = '.');

        [[nodiscard]] static audio::proto::v1::audio::AudioProcessorGraph buildWrapperGraph(std::string_view graphId);

        [[nodiscard]] static std::optional<juce::AudioProcessorGraph::NodeAndChannel> mapPortToNodeAndChannel(
            const AudioProcessorGraphNodeMap &nodeMap,
            const audio::proto::v1::audio::AudioProcessorGraph::Port &port);

        [[nodiscard]] static std::optional<juce::AudioProcessorGraph::Connection> mapConnection(
            const AudioProcessorGraphNodeMap &nodeMap,
            const audio::proto::v1::audio::AudioProcessorGraph::Connection &connection);

        [[nodiscard]] static std::unique_ptr<juce::AudioProcessor> createProcessorForNode(
            const audio::proto::v1::audio::AudioProcessorGraph::Node &node,
            const AudioProcessorGraphMap &graphMap,
            const PluginNodeFactory &pluginFactory);

        static void populateGraph(juce::AudioProcessorGraph &target,
                                  const audio::proto::v1::audio::AudioProcessorGraph &protoGraph,
                                  const AudioProcessorGraphMap &graphMap,
                                  const PluginNodeFactory &pluginFactory);

        [[nodiscard]] static std::unique_ptr<juce::AudioProcessorGraph> buildGraph(
            const audio::proto::v1::audio::AudioProcessorGraph &protoGraph,
            const AudioProcessorGraphMap &graphMap,
            const PluginNodeFactory &pluginFactory);

        static void snapshotPluginStates(const juce::AudioProcessorGraph &liveGraph,
                                         audio::proto::v1::audio::AudioProcessorGraph *outProto);
    };
} // namespace ducks
