#pragma once

#include <atomic>
#include <cstdint>
#include <memory>
#include <mutex>
#include <string>
#include <string_view>
#include <unordered_map>
#include <vector>

#include "audio/engine/processor.h"

namespace ducks::native
{
    // Real-time DAG audio/MIDI processing graph with lock-free RenderPlan swaps,
    // Kahn topological sort with cycle rejection, fan-in summing, recursive nested
    // sub-graph support, and automatic plugin delay compensation (PDC).
    class AudioGraph final : public AudioProcessor
    {
    public:
        using NodeId = uint32_t;

        enum class NodeKind
        {
            Processor,
            AudioInput,
            AudioOutput,
            MidiInput,
            MidiOutput,
        };

        struct Connection
        {
            NodeId fromNodeId = 0;
            int fromChannel = 0;
            bool fromIsMidi = false;
            NodeId toNodeId = 0;
            int toChannel = 0;
            bool toIsMidi = false;

            [[nodiscard]] bool operator==(const Connection &other) const noexcept
            {
                return fromNodeId == other.fromNodeId &&
                       fromChannel == other.fromChannel &&
                       fromIsMidi == other.fromIsMidi &&
                       toNodeId == other.toNodeId &&
                       toChannel == other.toChannel &&
                       toIsMidi == other.toIsMidi;
            }
        };

        struct Node
        {
            NodeId nodeId = 0;
            std::string id;
            NodeKind kind = NodeKind::Processor;
            std::shared_ptr<AudioProcessor> processor;

            [[nodiscard]] AudioProcessor *getProcessor() const noexcept { return processor.get(); }
        };

        AudioGraph();
        ~AudioGraph() override;

        AudioGraph(const AudioGraph &) = delete;
        AudioGraph &operator=(const AudioGraph &) = delete;

        [[nodiscard]] std::string getName() const override { return "AudioGraph"; }
        void prepare(double sampleRate, int maxBlockSize) override;
        void release() override;
        void process(AudioBuffer &audio, MidiBuffer &midi) override;

        [[nodiscard]] int getNumInputChannels() const override { return 2; }
        [[nodiscard]] int getNumOutputChannels() const override { return 2; }
        [[nodiscard]] bool acceptsMidi() const override { return true; }
        [[nodiscard]] bool producesMidi() const override { return true; }

        Node *addNode(std::string id,
                      std::unique_ptr<AudioProcessor> proc,
                      NodeKind kind = NodeKind::Processor);
        bool removeNode(NodeId nodeId);
        bool addConnection(const Connection &con);
        bool removeConnection(const Connection &con);
        void clear();

        // Recompiles and atomically publishes a fresh RenderPlan (e.g., if a child node latency changed).
        void rebuildPlan();

        [[nodiscard]] Node *getNode(NodeId nodeId) const;
        [[nodiscard]] Node *getNodeForId(NodeId nodeId) const { return getNode(nodeId); }
        [[nodiscard]] Node *getNodeById(std::string_view id) const;
        [[nodiscard]] std::vector<Node *> getNodes() const;
        [[nodiscard]] std::vector<Connection> getConnections() const;

        bool setChildParameter(std::string_view nodeId,
                               std::string_view paramName,
                               float normalizedValue) override;

    private:
        struct RenderPlan;

        struct RetiredPlan
        {
            std::shared_ptr<RenderPlan> plan;
            uint64_t retiredAtCallback = 0;
        };

        [[nodiscard]] bool computeTopologicalOrderLocked(
            const std::vector<Connection> &conns,
            std::vector<NodeId> &outOrder) const;

        [[nodiscard]] std::shared_ptr<RenderPlan> buildRenderPlanLocked(
            const std::vector<NodeId> &order,
            int &outTotalLatency) const;

        void publishPlanLocked(std::shared_ptr<RenderPlan> newPlan, int totalLatency);
        void gcRetiredPlansLocked();

        static void executePlan(RenderPlan &plan, AudioBuffer &audio, MidiBuffer &midi) noexcept;

        mutable std::mutex mutationMutex_;
        double sampleRate_ = 48000.0;
        int maxBlockSize_ = 512;
        bool prepared_ = false;

        std::unordered_map<NodeId, std::shared_ptr<Node>> nodesById_;
        std::unordered_map<std::string, NodeId> nameToId_;
        std::vector<NodeId> insertionOrder_;
        std::vector<Connection> connections_;

        std::shared_ptr<RenderPlan> currentPlan_;
        std::vector<RetiredPlan> retiredPlans_;

        // Lock-free audio-thread synchronization
        alignas(64) std::atomic<RenderPlan *> activePlanPtr_{nullptr};
        alignas(64) std::atomic<int> activeReaders_{0};
        alignas(64) std::atomic<uint64_t> completedCallbacks_{0};
    };
} // namespace ducks::native
