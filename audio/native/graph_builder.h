#pragma once

#include <cstdint>
#include <functional>
#include <memory>
#include <optional>
#include <string>
#include <string_view>
#include <unordered_map>
#include <vector>

#include "audio/native/audio_graph.h"
#include "audio/native/spectrum_analyser_slicer.h"
#include "audio/proto/v1/audio/audio.pb.h"

namespace ducks::native
{
    using AudioProcessorGraphMap = std::unordered_map<std::string, audio::proto::v1::audio::AudioProcessorGraph>;
    using AudioGraphNodeMap = std::unordered_map<std::string, AudioGraph::Node *>;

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
            std::function<std::unique_ptr<AudioProcessor>(const audio::proto::v1::audio::AudioProcessorGraph::Node &)>;

        GraphBuilder() = delete;

        [[nodiscard]] static uint32_t hashNodeId(std::string_view id) noexcept;
        [[nodiscard]] static AudioGraph::NodeId toNodeId(std::string_view id) noexcept;
        [[nodiscard]] static std::vector<std::string_view> splitNodePath(std::string_view path, char delim = '.');
        [[nodiscard]] static AudioGraph::NodeKind nodeKindForProtoType(
            audio::proto::v1::audio::AudioProcessorGraph::Node::Type type) noexcept;

        [[nodiscard]] static audio::proto::v1::audio::AudioProcessorGraph buildWrapperGraph(std::string_view graphId);

        [[nodiscard]] static std::optional<AudioGraph::Connection> mapConnection(
            const AudioGraphNodeMap &nodeMap,
            const audio::proto::v1::audio::AudioProcessorGraph::Connection &connection);

        [[nodiscard]] static std::unique_ptr<AudioProcessor> createProcessorForNode(
            const audio::proto::v1::audio::AudioProcessorGraph::Node &node,
            const AudioProcessorGraphMap &graphMap,
            const PluginNodeFactory &pluginFactory,
            const std::shared_ptr<SpectrumAnalyserSlicer> &sharedSlicer = nullptr);

        static void populateGraph(AudioGraph &target,
                                  const audio::proto::v1::audio::AudioProcessorGraph &protoGraph,
                                  const AudioProcessorGraphMap &graphMap,
                                  const PluginNodeFactory &pluginFactory,
                                  const std::shared_ptr<SpectrumAnalyserSlicer> &sharedSlicer = nullptr);

        [[nodiscard]] static std::unique_ptr<AudioGraph> buildGraph(
            const audio::proto::v1::audio::AudioProcessorGraph &protoGraph,
            const AudioProcessorGraphMap &graphMap,
            const PluginNodeFactory &pluginFactory,
            const std::shared_ptr<SpectrumAnalyserSlicer> &sharedSlicer = nullptr);

        static void snapshotPluginStates(const AudioGraph &liveGraph,
                                         audio::proto::v1::audio::AudioProcessorGraph *outProto);
    };
} // namespace ducks::native
