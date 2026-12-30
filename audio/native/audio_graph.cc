#include "audio/native/audio_graph.h"

#include <algorithm>
#include <deque>
#include <thread>
#include <unordered_set>

namespace ducks::native
{
    namespace
    {
        struct PdcDelayLine
        {
            std::vector<float> buf;
            std::size_t pos = 0;

            explicit PdcDelayLine(int delaySamples)
                : buf(static_cast<std::size_t>(std::max(1, delaySamples)), 0.0f)
            {
            }

            void processAndAdd(const float *src, float *dst, int numSamples) noexcept
            {
                if (src == nullptr || dst == nullptr || numSamples <= 0)
                {
                    return;
                }
                const std::size_t len = buf.size();
                for (int i = 0; i < numSamples; ++i)
                {
                    const float delayed = buf[pos];
                    buf[pos] = src[i];
                    pos = (pos + 1) % len;
                    dst[i] += delayed;
                }
            }
        };

        struct AudioCopyOp
        {
            int srcStepIdx = -1;
            int srcChannel = 0;
            int dstChannel = 0;
            int pdcDelayLineIdx = -1;
        };

        struct PlanStep
        {
            AudioGraph::NodeId nodeId = 0;
            AudioGraph::NodeKind kind = AudioGraph::NodeKind::Processor;
            std::shared_ptr<AudioProcessor> processor;
            AudioBuffer audioBuf;
            MidiBuffer midiBuf;
            std::vector<AudioCopyOp> inputCopies;
            std::vector<int> midiInputSources;
        };
    } // namespace

    struct AudioGraph::RenderPlan
    {
        int maxBlockSize = 512;
        std::vector<PlanStep> steps;
        std::vector<PdcDelayLine> pdcDelays;
        std::vector<int> audioOutputSteps;
        std::vector<int> midiOutputSteps;
        AudioBuffer chunkScratch;
        MidiBuffer chunkMidiScratch;
    };

    AudioGraph::AudioGraph() = default;

    AudioGraph::~AudioGraph()
    {
        std::lock_guard<std::mutex> lock(mutationMutex_);
        activePlanPtr_.store(nullptr, std::memory_order_seq_cst);
        while (activeReaders_.load(std::memory_order_seq_cst) > 0)
        {
            std::this_thread::yield();
        }
        retiredPlans_.clear();
        currentPlan_.reset();
        nodesById_.clear();
        nameToId_.clear();
        insertionOrder_.clear();
        connections_.clear();
    }

    bool AudioGraph::computeTopologicalOrderLocked(
        const std::vector<Connection> &conns,
        std::vector<NodeId> &outOrder) const
    {
        outOrder.clear();
        outOrder.reserve(nodesById_.size());

        std::unordered_map<NodeId, int> inDegree;
        std::unordered_map<NodeId, std::vector<NodeId>> adj;
        inDegree.reserve(nodesById_.size());
        adj.reserve(nodesById_.size());

        for (NodeId nid : insertionOrder_)
        {
            if (nodesById_.find(nid) != nodesById_.end())
            {
                inDegree[nid] = 0;
            }
        }

        // Deduplicate directed node-to-node edges for topological sort
        std::unordered_set<uint64_t> seenEdges;
        seenEdges.reserve(conns.size());
        for (const auto &c : conns)
        {
            if (inDegree.find(c.fromNodeId) == inDegree.end() ||
                inDegree.find(c.toNodeId) == inDegree.end())
            {
                continue;
            }
            const uint64_t edgeKey = (static_cast<uint64_t>(c.fromNodeId) << 32) |
                                     static_cast<uint64_t>(c.toNodeId);
            if (seenEdges.insert(edgeKey).second)
            {
                adj[c.fromNodeId].push_back(c.toNodeId);
                ++inDegree[c.toNodeId];
            }
        }

        std::deque<NodeId> ready;
        for (NodeId nid : insertionOrder_)
        {
            const auto it = inDegree.find(nid);
            if (it != inDegree.end() && it->second == 0)
            {
                ready.push_back(nid);
            }
        }

        while (!ready.empty())
        {
            const NodeId u = ready.front();
            ready.pop_front();
            outOrder.push_back(u);

            if (const auto adjIt = adj.find(u); adjIt != adj.end())
            {
                for (NodeId v : adjIt->second)
                {
                    if (--inDegree[v] == 0)
                    {
                        ready.push_back(v);
                    }
                }
            }
        }

        return outOrder.size() == inDegree.size();
    }

    std::shared_ptr<AudioGraph::RenderPlan> AudioGraph::buildRenderPlanLocked(
        const std::vector<NodeId> &order,
        int &outTotalLatency) const
    {
        auto plan = std::make_shared<RenderPlan>();
        const int blockCap = std::max(maxBlockSize_, 1024);
        plan->maxBlockSize = blockCap;
        plan->steps.resize(order.size());

        std::unordered_map<NodeId, int> nodeToStep;
        nodeToStep.reserve(order.size());
        for (std::size_t i = 0; i < order.size(); ++i)
        {
            nodeToStep[order[i]] = static_cast<int>(i);
        }

        // Compute required channel count per step
        std::vector<int> stepChannels(order.size(), 2);
        for (std::size_t i = 0; i < order.size(); ++i)
        {
            const auto &node = nodesById_.at(order[i]);
            int ch = 2;
            if (node->processor != nullptr)
            {
                ch = std::max({ch, node->processor->getNumInputChannels(), node->processor->getNumOutputChannels()});
            }
            stepChannels[i] = ch;
        }
        for (const auto &c : connections_)
        {
            if (c.fromIsMidi || c.toIsMidi)
            {
                continue;
            }
            const auto fromIt = nodeToStep.find(c.fromNodeId);
            const auto toIt = nodeToStep.find(c.toNodeId);
            if (fromIt == nodeToStep.end() || toIt == nodeToStep.end())
            {
                continue;
            }
            stepChannels[static_cast<std::size_t>(fromIt->second)] =
                std::max(stepChannels[static_cast<std::size_t>(fromIt->second)], c.fromChannel + 1);
            stepChannels[static_cast<std::size_t>(toIt->second)] =
                std::max(stepChannels[static_cast<std::size_t>(toIt->second)], c.toChannel + 1);
        }

        int maxHostChannels = 2;
        for (std::size_t i = 0; i < order.size(); ++i)
        {
            const auto &node = nodesById_.at(order[i]);
            auto &step = plan->steps[i];
            step.nodeId = node->nodeId;
            step.kind = node->kind;
            step.processor = node->processor;
            step.audioBuf.resize(stepChannels[i], blockCap);
            step.midiBuf.reserve(256);

            if (step.kind == NodeKind::AudioInput || step.kind == NodeKind::AudioOutput)
            {
                maxHostChannels = std::max(maxHostChannels, stepChannels[i]);
            }
            if (step.kind == NodeKind::AudioOutput)
            {
                plan->audioOutputSteps.push_back(static_cast<int>(i));
            }
            else if (step.kind == NodeKind::MidiOutput)
            {
                plan->midiOutputSteps.push_back(static_cast<int>(i));
            }
        }
        plan->chunkScratch.resize(maxHostChannels, blockCap);
        plan->chunkMidiScratch.reserve(256);

        // Group incoming audio/MIDI connections per destination step
        std::vector<std::vector<Connection>> incomingAudio(order.size());
        std::vector<std::vector<int>> incomingMidi(order.size());
        for (const auto &c : connections_)
        {
            const auto fromIt = nodeToStep.find(c.fromNodeId);
            const auto toIt = nodeToStep.find(c.toNodeId);
            if (fromIt == nodeToStep.end() || toIt == nodeToStep.end())
            {
                continue;
            }
            const int srcIdx = fromIt->second;
            const int dstIdx = toIt->second;
            if (c.fromIsMidi || c.toIsMidi)
            {
                auto &vec = incomingMidi[static_cast<std::size_t>(dstIdx)];
                if (std::find(vec.begin(), vec.end(), srcIdx) == vec.end())
                {
                    vec.push_back(srcIdx);
                }
            }
            else
            {
                incomingAudio[static_cast<std::size_t>(dstIdx)].push_back(c);
            }
        }

        // Compute cumulative latency and allocate PDC delay lines for parallel paths
        std::vector<int> cumulativeLatency(order.size(), 0);
        for (std::size_t i = 0; i < order.size(); ++i)
        {
            auto &step = plan->steps[i];
            step.midiInputSources = std::move(incomingMidi[i]);

            int arrivalLatency = 0;
            for (const auto &c : incomingAudio[i])
            {
                const int srcIdx = nodeToStep.at(c.fromNodeId);
                arrivalLatency = std::max(arrivalLatency, cumulativeLatency[static_cast<std::size_t>(srcIdx)]);
            }

            for (const auto &c : incomingAudio[i])
            {
                const int srcIdx = nodeToStep.at(c.fromNodeId);
                const int delayNeeded = arrivalLatency - cumulativeLatency[static_cast<std::size_t>(srcIdx)];
                AudioCopyOp op;
                op.srcStepIdx = srcIdx;
                op.srcChannel = c.fromChannel;
                op.dstChannel = c.toChannel;
                if (delayNeeded > 0)
                {
                    op.pdcDelayLineIdx = static_cast<int>(plan->pdcDelays.size());
                    plan->pdcDelays.emplace_back(delayNeeded);
                }
                step.inputCopies.push_back(op);
            }

            const int selfLatency = (step.processor != nullptr)
                                        ? std::max(0, step.processor->getLatencySamples())
                                        : 0;
            cumulativeLatency[i] = arrivalLatency + selfLatency;
        }

        outTotalLatency = 0;
        for (int outIdx : plan->audioOutputSteps)
        {
            outTotalLatency = std::max(outTotalLatency, cumulativeLatency[static_cast<std::size_t>(outIdx)]);
        }

        return plan;
    }

    void AudioGraph::publishPlanLocked(std::shared_ptr<RenderPlan> newPlan, int totalLatency)
    {
        auto oldPlan = std::move(currentPlan_);
        currentPlan_ = std::move(newPlan);
        activePlanPtr_.store(currentPlan_.get(), std::memory_order_seq_cst);
        setLatencySamples(totalLatency);

        if (oldPlan != nullptr)
        {
            const uint64_t cbCount = completedCallbacks_.load(std::memory_order_seq_cst);
            retiredPlans_.push_back(RetiredPlan{std::move(oldPlan), cbCount});
        }
        gcRetiredPlansLocked();
    }

    void AudioGraph::gcRetiredPlansLocked()
    {
        if (retiredPlans_.empty())
        {
            return;
        }
        if (activeReaders_.load(std::memory_order_seq_cst) == 0)
        {
            retiredPlans_.clear();
            return;
        }
        const uint64_t nowCb = completedCallbacks_.load(std::memory_order_acquire);
        retiredPlans_.erase(
            std::remove_if(retiredPlans_.begin(), retiredPlans_.end(),
                           [nowCb](const RetiredPlan &rp) {
                               return nowCb >= rp.retiredAtCallback + 2;
                           }),
            retiredPlans_.end());
    }

    void AudioGraph::prepare(double sampleRate, int maxBlockSize)
    {
        std::lock_guard<std::mutex> lock(mutationMutex_);
        sampleRate_ = sampleRate > 1.0 ? sampleRate : 48000.0;
        maxBlockSize_ = std::max(1, maxBlockSize);
        prepared_ = true;

        for (NodeId nid : insertionOrder_)
        {
            const auto it = nodesById_.find(nid);
            if (it != nodesById_.end() && it->second->processor != nullptr)
            {
                it->second->processor->prepare(sampleRate_, maxBlockSize_);
            }
        }

        std::vector<NodeId> order;
        if (computeTopologicalOrderLocked(connections_, order))
        {
            int totalLatency = 0;
            auto plan = buildRenderPlanLocked(order, totalLatency);
            publishPlanLocked(std::move(plan), totalLatency);
        }
    }

    void AudioGraph::release()
    {
        std::lock_guard<std::mutex> lock(mutationMutex_);
        for (NodeId nid : insertionOrder_)
        {
            const auto it = nodesById_.find(nid);
            if (it != nodesById_.end() && it->second->processor != nullptr)
            {
                it->second->processor->release();
            }
        }
    }

    void AudioGraph::executePlan(RenderPlan &plan, AudioBuffer &audio, MidiBuffer &midi) noexcept
    {
        const int numSamples = audio.getNumSamples();
        const int hostChannels = audio.getNumChannels();
        if (numSamples <= 0)
        {
            return;
        }

        for (auto &step : plan.steps)
        {
            step.audioBuf.setNumSamplesNoAlloc(numSamples);
            step.audioBuf.clear();
            step.midiBuf.clear();

            switch (step.kind)
            {
            case NodeKind::AudioInput:
            {
                const int copyCh = std::min(hostChannels, step.audioBuf.getNumChannels());
                for (int ch = 0; ch < copyCh; ++ch)
                {
                    step.audioBuf.copyFrom(ch, audio.getReadPointer(ch), numSamples);
                }
                break;
            }
            case NodeKind::MidiInput:
            {
                step.midiBuf.insert(step.midiBuf.end(), midi.begin(), midi.end());
                break;
            }
            case NodeKind::Processor:
            {
                for (const auto &op : step.inputCopies)
                {
                    const float *src = plan.steps[static_cast<std::size_t>(op.srcStepIdx)]
                                           .audioBuf.getReadPointer(op.srcChannel);
                    if (op.pdcDelayLineIdx >= 0)
                    {
                        float *dst = step.audioBuf.getWritePointer(op.dstChannel);
                        plan.pdcDelays[static_cast<std::size_t>(op.pdcDelayLineIdx)]
                            .processAndAdd(src, dst, numSamples);
                    }
                    else
                    {
                        step.audioBuf.addFrom(op.dstChannel, src, numSamples);
                    }
                }
                for (int srcIdx : step.midiInputSources)
                {
                    const auto &srcMidi = plan.steps[static_cast<std::size_t>(srcIdx)].midiBuf;
                    step.midiBuf.insert(step.midiBuf.end(), srcMidi.begin(), srcMidi.end());
                }
                if (step.processor != nullptr)
                {
                    step.processor->process(step.audioBuf, step.midiBuf);
                }
                break;
            }
            case NodeKind::AudioOutput:
            {
                for (const auto &op : step.inputCopies)
                {
                    const float *src = plan.steps[static_cast<std::size_t>(op.srcStepIdx)]
                                           .audioBuf.getReadPointer(op.srcChannel);
                    if (op.pdcDelayLineIdx >= 0)
                    {
                        float *dst = step.audioBuf.getWritePointer(op.dstChannel);
                        plan.pdcDelays[static_cast<std::size_t>(op.pdcDelayLineIdx)]
                            .processAndAdd(src, dst, numSamples);
                    }
                    else
                    {
                        step.audioBuf.addFrom(op.dstChannel, src, numSamples);
                    }
                }
                break;
            }
            case NodeKind::MidiOutput:
            {
                for (int srcIdx : step.midiInputSources)
                {
                    const auto &srcMidi = plan.steps[static_cast<std::size_t>(srcIdx)].midiBuf;
                    step.midiBuf.insert(step.midiBuf.end(), srcMidi.begin(), srcMidi.end());
                }
                break;
            }
            }
        }

        audio.clear();
        for (int outIdx : plan.audioOutputSteps)
        {
            const auto &outBuf = plan.steps[static_cast<std::size_t>(outIdx)].audioBuf;
            const int copyCh = std::min(hostChannels, outBuf.getNumChannels());
            for (int ch = 0; ch < copyCh; ++ch)
            {
                audio.addFrom(ch, outBuf.getReadPointer(ch), numSamples);
            }
        }

        midi.clear();
        for (int outIdx : plan.midiOutputSteps)
        {
            const auto &outMidi = plan.steps[static_cast<std::size_t>(outIdx)].midiBuf;
            midi.insert(midi.end(), outMidi.begin(), outMidi.end());
        }
    }

    void AudioGraph::process(AudioBuffer &audio, MidiBuffer &midi)
    {
        const int numSamples = audio.getNumSamples();
        if (numSamples <= 0)
        {
            return;
        }

        activeReaders_.fetch_add(1, std::memory_order_seq_cst);
        RenderPlan *plan = activePlanPtr_.load(std::memory_order_seq_cst);

        if (plan == nullptr || plan->steps.empty())
        {
            audio.clear();
            midi.clear();
            activeReaders_.fetch_sub(1, std::memory_order_release);
            completedCallbacks_.fetch_add(1, std::memory_order_release);
            return;
        }

        if (numSamples <= plan->maxBlockSize)
        {
            executePlan(*plan, audio, midi);
        }
        else
        {
            const int hostCh = audio.getNumChannels();
            const int scratchCh = std::min(hostCh, plan->chunkScratch.getNumChannels());
            MidiBuffer accumulatedOutMidi;

            for (int offset = 0; offset < numSamples; offset += plan->maxBlockSize)
            {
                const int chunkLen = std::min(plan->maxBlockSize, numSamples - offset);
                plan->chunkScratch.setNumSamplesNoAlloc(chunkLen);
                plan->chunkScratch.clear();
                for (int ch = 0; ch < scratchCh; ++ch)
                {
                    plan->chunkScratch.copyFrom(ch, audio.getReadPointer(ch) + offset, chunkLen);
                }

                plan->chunkMidiScratch.clear();
                for (const auto &ev : midi)
                {
                    if (ev.sampleOffset >= offset && ev.sampleOffset < offset + chunkLen)
                    {
                        MidiEvent shifted = ev;
                        shifted.sampleOffset -= offset;
                        plan->chunkMidiScratch.push_back(shifted);
                    }
                }

                executePlan(*plan, plan->chunkScratch, plan->chunkMidiScratch);

                for (int ch = 0; ch < scratchCh; ++ch)
                {
                    float *dst = audio.getWritePointer(ch) + offset;
                    const float *src = plan->chunkScratch.getReadPointer(ch);
                    for (int i = 0; i < chunkLen; ++i)
                    {
                        dst[i] = src[i];
                    }
                }
                for (int ch = scratchCh; ch < hostCh; ++ch)
                {
                    float *dst = audio.getWritePointer(ch) + offset;
                    for (int i = 0; i < chunkLen; ++i)
                    {
                        dst[i] = 0.0f;
                    }
                }
                for (const auto &ev : plan->chunkMidiScratch)
                {
                    MidiEvent shifted = ev;
                    shifted.sampleOffset += offset;
                    accumulatedOutMidi.push_back(shifted);
                }
            }
            midi = std::move(accumulatedOutMidi);
        }

        activeReaders_.fetch_sub(1, std::memory_order_release);
        completedCallbacks_.fetch_add(1, std::memory_order_release);
    }

    AudioGraph::Node *AudioGraph::addNode(std::string id,
                                          std::unique_ptr<AudioProcessor> proc,
                                          NodeKind kind)
    {
        if (id.empty())
        {
            return nullptr;
        }
        if (kind == NodeKind::Processor && proc == nullptr)
        {
            return nullptr;
        }

        std::lock_guard<std::mutex> lock(mutationMutex_);
        const NodeId nid = fnv1a32(id);
        if (nodesById_.find(nid) != nodesById_.end())
        {
            return nullptr;
        }

        if (prepared_ && proc != nullptr)
        {
            proc->prepare(sampleRate_, maxBlockSize_);
        }

        auto node = std::make_shared<Node>();
        node->nodeId = nid;
        node->id = std::move(id);
        node->kind = kind;
        node->processor = std::shared_ptr<AudioProcessor>(std::move(proc));

        Node *raw = node.get();
        nameToId_[node->id] = nid;
        nodesById_[nid] = std::move(node);
        insertionOrder_.push_back(nid);

        std::vector<NodeId> order;
        if (computeTopologicalOrderLocked(connections_, order))
        {
            int totalLatency = 0;
            auto plan = buildRenderPlanLocked(order, totalLatency);
            publishPlanLocked(std::move(plan), totalLatency);
        }
        return raw;
    }

    bool AudioGraph::removeNode(NodeId nodeId)
    {
        std::lock_guard<std::mutex> lock(mutationMutex_);
        const auto it = nodesById_.find(nodeId);
        if (it == nodesById_.end())
        {
            return false;
        }

        nameToId_.erase(it->second->id);
        nodesById_.erase(it);
        insertionOrder_.erase(
            std::remove(insertionOrder_.begin(), insertionOrder_.end(), nodeId),
            insertionOrder_.end());
        connections_.erase(
            std::remove_if(connections_.begin(), connections_.end(),
                           [nodeId](const Connection &c) {
                               return c.fromNodeId == nodeId || c.toNodeId == nodeId;
                           }),
            connections_.end());

        std::vector<NodeId> order;
        if (computeTopologicalOrderLocked(connections_, order))
        {
            int totalLatency = 0;
            auto plan = buildRenderPlanLocked(order, totalLatency);
            publishPlanLocked(std::move(plan), totalLatency);
        }
        return true;
    }

    bool AudioGraph::addConnection(const Connection &con)
    {
        if (con.fromNodeId == con.toNodeId)
        {
            return false;
        }
        if (con.fromIsMidi != con.toIsMidi)
        {
            return false;
        }
        if (!con.fromIsMidi && (con.fromChannel < 0 || con.toChannel < 0))
        {
            return false;
        }

        std::lock_guard<std::mutex> lock(mutationMutex_);
        const auto fromIt = nodesById_.find(con.fromNodeId);
        const auto toIt = nodesById_.find(con.toNodeId);
        if (fromIt == nodesById_.end() || toIt == nodesById_.end())
        {
            return false;
        }

        if (std::find(connections_.begin(), connections_.end(), con) != connections_.end())
        {
            return false;
        }

        // Validate DAG acyclicity via Kahn's topological sort before committing
        auto candidateConns = connections_;
        candidateConns.push_back(con);

        std::vector<NodeId> order;
        if (!computeTopologicalOrderLocked(candidateConns, order))
        {
            return false; // Cycle detected
        }

        connections_ = std::move(candidateConns);
        int totalLatency = 0;
        auto plan = buildRenderPlanLocked(order, totalLatency);
        publishPlanLocked(std::move(plan), totalLatency);
        return true;
    }

    bool AudioGraph::removeConnection(const Connection &con)
    {
        std::lock_guard<std::mutex> lock(mutationMutex_);
        const auto it = std::find(connections_.begin(), connections_.end(), con);
        if (it == connections_.end())
        {
            return false;
        }
        connections_.erase(it);

        std::vector<NodeId> order;
        if (computeTopologicalOrderLocked(connections_, order))
        {
            int totalLatency = 0;
            auto plan = buildRenderPlanLocked(order, totalLatency);
            publishPlanLocked(std::move(plan), totalLatency);
        }
        return true;
    }

    void AudioGraph::clear()
    {
        std::lock_guard<std::mutex> lock(mutationMutex_);
        nodesById_.clear();
        nameToId_.clear();
        insertionOrder_.clear();
        connections_.clear();
        publishPlanLocked(std::make_shared<RenderPlan>(), 0);
    }

    void AudioGraph::rebuildPlan()
    {
        std::lock_guard<std::mutex> lock(mutationMutex_);
        std::vector<NodeId> order;
        if (computeTopologicalOrderLocked(connections_, order))
        {
            int totalLatency = 0;
            auto plan = buildRenderPlanLocked(order, totalLatency);
            publishPlanLocked(std::move(plan), totalLatency);
        }
    }

    AudioGraph::Node *AudioGraph::getNode(NodeId nodeId) const
    {
        std::lock_guard<std::mutex> lock(mutationMutex_);
        const auto it = nodesById_.find(nodeId);
        return (it != nodesById_.end()) ? it->second.get() : nullptr;
    }

    AudioGraph::Node *AudioGraph::getNodeById(std::string_view id) const
    {
        std::lock_guard<std::mutex> lock(mutationMutex_);
        const auto nameIt = nameToId_.find(std::string(id));
        if (nameIt == nameToId_.end())
        {
            return nullptr;
        }
        const auto nodeIt = nodesById_.find(nameIt->second);
        return (nodeIt != nodesById_.end()) ? nodeIt->second.get() : nullptr;
    }

    std::vector<AudioGraph::Node *> AudioGraph::getNodes() const
    {
        std::lock_guard<std::mutex> lock(mutationMutex_);
        std::vector<Node *> out;
        out.reserve(insertionOrder_.size());
        for (NodeId nid : insertionOrder_)
        {
            if (const auto it = nodesById_.find(nid); it != nodesById_.end())
            {
                out.push_back(it->second.get());
            }
        }
        return out;
    }

    std::vector<AudioGraph::Connection> AudioGraph::getConnections() const
    {
        std::lock_guard<std::mutex> lock(mutationMutex_);
        return connections_;
    }

    bool AudioGraph::setChildParameter(std::string_view nodeId,
                                       std::string_view paramName,
                                       float normalizedValue)
    {
        if (nodeId.empty())
        {
            return false;
        }

        // Support dotted path traversal (e.g. "subGraph.childNode")
        const std::size_t dot = nodeId.find('.');
        std::shared_ptr<AudioProcessor> targetProc;
        std::string_view remainder;
        {
            std::lock_guard<std::mutex> lock(mutationMutex_);
            const std::string head(dot == std::string_view::npos ? nodeId : nodeId.substr(0, dot));
            const auto nameIt = nameToId_.find(head);
            if (nameIt == nameToId_.end())
            {
                return false;
            }
            const auto nodeIt = nodesById_.find(nameIt->second);
            if (nodeIt == nodesById_.end() || nodeIt->second->processor == nullptr)
            {
                return false;
            }
            targetProc = nodeIt->second->processor;
            if (dot != std::string_view::npos)
            {
                remainder = nodeId.substr(dot + 1);
            }
        }

        if (dot != std::string_view::npos)
        {
            return targetProc->setChildParameter(remainder, paramName, normalizedValue);
        }
        return targetProc->setParameterByName(paramName, normalizedValue);
    }
} // namespace ducks::native
