#include "mixer_engine.h"

#ifdef _WIN32
#ifndef WIN32_LEAN_AND_MEAN
#define WIN32_LEAN_AND_MEAN
#endif
#ifndef NOMINMAX
#define NOMINMAX
#endif
#include <windows.h>
#include <avrt.h>
#include <mmsystem.h>
#endif

#include <algorithm>
#include <chrono>
#include <cmath>
#include <cstring>

#include "spdlog/spdlog.h"

namespace ducks
{
    namespace
    {
        constexpr float kSilenceDb = -100.0f;

        uint32_t hashNodeId(std::string_view id) noexcept
        {
            constexpr uint32_t kFnvOffsetBasis = 0x811c9dc5u;
            constexpr uint32_t kFnvPrime = 0x01000193u;
            uint32_t hash = kFnvOffsetBasis;
            for (char ch : id)
            {
                hash ^= static_cast<unsigned char>(ch);
                hash *= kFnvPrime;
            }
            return hash;
        }

#ifdef _WIN32
        struct ScopedTimerResolution
        {
            explicit ScopedTimerResolution(UINT ms) : ms_(ms) { timeBeginPeriod(ms_); }
            ~ScopedTimerResolution() { timeEndPeriod(ms_); }
            UINT ms_;
        };

        struct ScopedProAudioThread
        {
            HANDLE taskHandle = nullptr;
            ScopedProAudioThread()
            {
                DWORD taskIndex = 0;
                taskHandle = AvSetMmThreadCharacteristicsW(L"Pro Audio", &taskIndex);
            }
            ~ScopedProAudioThread()
            {
                if (taskHandle != nullptr)
                {
                    AvRevertMmThreadCharacteristics(taskHandle);
                }
            }
        };
#endif
    } // namespace

    MixerEngine::~MixerEngine()
    {
        shutdown();
    }

    float MixerEngine::dbToLinear(float db) noexcept
    {
        if (db <= -60.0f)
        {
            return 0.0f;
        }
        return std::pow(10.0f, db / 20.0f);
    }

    float MixerEngine::linearToDb(float linear) noexcept
    {
        if (linear <= 1e-5f)
        {
            return kSilenceDb;
        }
        return std::max(kSilenceDb, 20.0f * std::log10(linear));
    }

    float MixerEngine::softLimit(float sample) noexcept
    {
        const float absVal = std::fabs(sample);
        if (absVal <= 0.95f)
        {
            return sample;
        }
        const float limited = 0.95f + 0.05f * std::tanh((absVal - 0.95f) / 0.05f);
        return sample < 0.0f ? -std::min(limited, 1.0f) : std::min(limited, 1.0f);
    }

    void MixerEngine::setGraphFactory(GraphFactory factory)
    {
        std::unique_lock<std::mutex> lock(mutex_);
        graphFactory_ = std::move(factory);
    }

    void MixerEngine::setSpectrumCallback(SpectrumCallback cb)
    {
        std::unique_lock<std::mutex> lock(mutex_);
        spectrumCallback_ = std::move(cb);
    }

    bool MixerEngine::playSoundboardClip(std::string_view clipId,
                                         std::string_view filePath,
                                         float volume,
                                         std::string *errorOut)
    {
        return soundboardPlayer_.playClip(clipId, filePath, volume, kMixerSampleRate, errorOut);
    }

    void MixerEngine::playSoundboardTestBuffer(std::string_view clipId,
                                               const float *left,
                                               const float *right,
                                               int numFrames,
                                               float volume)
    {
        soundboardPlayer_.playTestBuffer(clipId, left, right, numFrames, volume);
    }

    void MixerEngine::stopSoundboardClips(std::string_view clipId)
    {
        soundboardPlayer_.stopClip(clipId);
    }

    void MixerEngine::setOpenEndpoints(bool openEndpoints) noexcept
    {
        std::unique_lock<std::mutex> lock(mutex_);
        openEndpoints_ = openEndpoints;
    }

    void MixerEngine::setAllowVirtualBridges(bool allow) noexcept
    {
        std::unique_lock<std::mutex> lock(mutex_);
        allowVirtualBridges_ = allow;
    }

    uint32_t MixerEngine::computeRouteMaskLocked(const audio::proto::v1::audio::MixerStripConfig &strip) const
    {
        uint32_t mask = 0;
        for (const auto &route : strip.routes())
        {
            for (std::size_t i = 0; i < buses_.size() && i < 32; ++i)
            {
                if (buses_[i]->config.id() == route)
                {
                    mask |= (1u << i);
                    break;
                }
            }
        }
        return mask;
    }

    void MixerEngine::updateStripAtomicsLocked(StripRuntime &strip)
    {
        strip.gainLinear.store(dbToLinear(strip.config.gaindb()), std::memory_order_relaxed);
        strip.muted.store(strip.config.muted(), std::memory_order_relaxed);
        strip.solo.store(strip.config.solo(), std::memory_order_relaxed);
        strip.mono.store(strip.config.mono(), std::memory_order_relaxed);
        strip.fxBypass.store(strip.config.fxbypass(), std::memory_order_relaxed);
        strip.routeMask.store(computeRouteMaskLocked(strip.config), std::memory_order_relaxed);
    }

    void MixerEngine::updateBusAtomics(BusRuntime &bus)
    {
        bus.gainLinear.store(dbToLinear(bus.config.gaindb()), std::memory_order_relaxed);
        bus.muted.store(bus.config.muted(), std::memory_order_relaxed);
    }

    void MixerEngine::reopenStripSourceLocked(StripRuntime &strip, std::string *errorOut)
    {
        if (strip.deviceInput != nullptr)
        {
            strip.deviceInput->close();
            strip.deviceInput.reset();
        }
        if (strip.appCapture != nullptr)
        {
            strip.appCapture->stop();
            strip.appCapture.reset();
        }
        if (strip.virtualInput != nullptr)
        {
            strip.virtualInput->close();
            strip.virtualInput.reset();
        }
        strip.inputRing->reset();

        if (!enabled_)
        {
            return;
        }

        const auto kind = strip.config.sourcekind();
        if (kind == audio::proto::v1::audio::MIXER_SOURCE_DEVICE && !strip.config.devicename().empty())
        {
            const bool isVirtualType = (strip.config.devicetype() == kVirtualDeviceType);
            const auto *epInfo = VirtualDriverBridge::findEndpointByName(strip.config.devicename());
            const bool isVirtualRender = isVirtualType ||
                                         (epInfo != nullptr && epInfo->direction == VirtualEndpointDirection::Render);

            if (isVirtualRender && (openEndpoints_ || allowVirtualBridges_))
            {
                const std::string suffix = (epInfo != nullptr) ? epInfo->shmSuffix : strip.config.devicename();
                auto bridge = std::make_unique<VirtualDriverBridge>();
                if (bridge->openOrCreate(suffix))
                {
                    spdlog::info("MixerEngine: attached virtual input bridge '{}' -> '{}{}'",
                                 strip.config.name(),
                                 kSharedMemoryPrefix,
                                 suffix);
                    strip.virtualInput = std::move(bridge);
                }
                else if (errorOut != nullptr)
                {
                    if (!errorOut->empty())
                    {
                        *errorOut += "; ";
                    }
                    *errorOut += strip.config.name() + ": failed to open virtual input bridge " + suffix;
                }
                return;
            }

            if (!openEndpoints_)
            {
                return;
            }

            auto ep = std::make_unique<DeviceInputEndpoint>();
            std::string err;
            if (ep->open(strip.config.devicetype(), strip.config.devicename(), kMixerSampleRate, strip.inputRing, &err))
            {
                strip.deviceInput = std::move(ep);
            }
            else if (errorOut != nullptr && !err.empty())
            {
                if (!errorOut->empty())
                {
                    *errorOut += "; ";
                }
                *errorOut += strip.config.name() + ": " + err;
            }
        }
        else if (kind == audio::proto::v1::audio::MIXER_SOURCE_APP && strip.config.apppid() != 0 && openEndpoints_)
        {
            auto cap = std::make_unique<WasapiAppCapture>();
            std::string err;
            if (cap->start(strip.config.apppid(), kMixerSampleRate, strip.inputRing, &err))
            {
                strip.appCapture = std::move(cap);
            }
            else if (errorOut != nullptr && !err.empty())
            {
                if (!errorOut->empty())
                {
                    *errorOut += "; ";
                }
                *errorOut += strip.config.name() + ": " + err;
            }
        }
    }

    void MixerEngine::reopenBusOutputLocked(BusRuntime &bus, std::string *errorOut)
    {
        if (bus.deviceOutput != nullptr)
        {
            bus.deviceOutput->close();
            bus.deviceOutput.reset();
        }
        if (bus.virtualOutput != nullptr)
        {
            bus.virtualOutput->close();
            bus.virtualOutput.reset();
        }
        bus.outputRing->reset();

        if (!enabled_ || bus.config.devicename().empty())
        {
            return;
        }

        const bool isVirtualType = (bus.config.devicetype() == kVirtualDeviceType);
        const auto *epInfo = VirtualDriverBridge::findEndpointByName(bus.config.devicename());
        const bool isVirtualCapture = isVirtualType ||
                                      (epInfo != nullptr && epInfo->direction == VirtualEndpointDirection::Capture);

        if (isVirtualCapture && (openEndpoints_ || allowVirtualBridges_))
        {
            const std::string suffix = (epInfo != nullptr) ? epInfo->shmSuffix : bus.config.devicename();
            auto bridge = std::make_unique<VirtualDriverBridge>();
            if (bridge->openOrCreate(suffix))
            {
                spdlog::info("MixerEngine: attached virtual output bridge '{}' -> '{}{}'",
                             bus.config.name(),
                             kSharedMemoryPrefix,
                             suffix);
                bus.virtualOutput = std::move(bridge);
            }
            else if (errorOut != nullptr)
            {
                if (!errorOut->empty())
                {
                    *errorOut += "; ";
                }
                *errorOut += bus.config.name() + ": failed to open virtual output bridge " + suffix;
            }
            return;
        }

        if (!openEndpoints_)
        {
            return;
        }

        auto ep = std::make_unique<DeviceOutputEndpoint>();
        std::string err;
        if (ep->open(bus.config.devicetype(), bus.config.devicename(), bus.outputRing, &err))
        {
            bus.deviceOutput = std::move(ep);
        }
        else if (errorOut != nullptr && !err.empty())
        {
            if (!errorOut->empty())
            {
                *errorOut += "; ";
            }
            *errorOut += bus.config.name() + ": " + err;
        }
    }

    void MixerEngine::rebuildStripGraphLocked(StripRuntime &strip)
    {
        strip.fxGraph.reset();
        if (strip.config.graphid().empty() || !graphFactory_)
        {
            return;
        }

        auto graph = graphFactory_(strip.config.graphid(), kMixerSampleRate, kMixerBlockSize);
        if (graph != nullptr)
        {
            graph->enableAllBuses();
            graph->setPlayConfigDetails(2, 2, kMixerSampleRate, kMixerBlockSize);
            graph->prepareToPlay(kMixerSampleRate, kMixerBlockSize);
            strip.fxGraph = std::move(graph);
        }
    }

    bool MixerEngine::applyState(const audio::proto::v1::audio::MixerState &state, std::string *errorOut)
    {
        if (errorOut != nullptr)
        {
            errorOut->clear();
        }

        const bool shouldRunThread = state.enabled();

        std::unique_lock<std::mutex> lock(mutex_);
        const bool wasEnabled = enabled_;
        enabled_ = state.enabled();

        // Diff buses by id so gain/mute edits never reopen output devices.
        std::vector<std::unique_ptr<BusRuntime>> nextBuses;
        nextBuses.reserve(std::min(static_cast<std::size_t>(state.buses_size()), kMaxBuses));
        for (int i = 0; i < state.buses_size() && nextBuses.size() < kMaxBuses; ++i)
        {
            const auto &cfg = state.buses(i);
            std::unique_ptr<BusRuntime> existing;
            for (auto &b : buses_)
            {
                if (b != nullptr && b->config.id() == cfg.id())
                {
                    existing = std::move(b);
                    break;
                }
            }

            if (existing == nullptr)
            {
                existing = std::make_unique<BusRuntime>();
                existing->config = cfg;
                updateBusAtomics(*existing);
                reopenBusOutputLocked(*existing, errorOut);
            }
            else
            {
                const bool deviceChanged = existing->config.devicetype() != cfg.devicetype() ||
                                           existing->config.devicename() != cfg.devicename() ||
                                           wasEnabled != enabled_;
                existing->config = cfg;
                updateBusAtomics(*existing);
                if (deviceChanged)
                {
                    reopenBusOutputLocked(*existing, errorOut);
                }
            }
            nextBuses.push_back(std::move(existing));
        }

        // Explicitly close removed buses.
        for (auto &oldBus : buses_)
        {
            if (oldBus != nullptr)
            {
                if (oldBus->deviceOutput != nullptr)
                {
                    oldBus->deviceOutput->close();
                }
                if (oldBus->virtualOutput != nullptr)
                {
                    oldBus->virtualOutput->close();
                }
            }
        }
        buses_ = std::move(nextBuses);

        // Diff strips by id so gain/mute/solo/mono/routes/fxBypass never glitch audio.
        std::vector<std::unique_ptr<StripRuntime>> nextStrips;
        nextStrips.reserve(std::min(static_cast<std::size_t>(state.strips_size()), kMaxStrips));
        for (int i = 0; i < state.strips_size() && nextStrips.size() < kMaxStrips; ++i)
        {
            const auto &cfg = state.strips(i);
            std::unique_ptr<StripRuntime> existing;
            for (auto &s : strips_)
            {
                if (s != nullptr && s->config.id() == cfg.id())
                {
                    existing = std::move(s);
                    break;
                }
            }

            if (existing == nullptr)
            {
                existing = std::make_unique<StripRuntime>();
                existing->config = cfg;
                updateStripAtomicsLocked(*existing);
                rebuildStripGraphLocked(*existing);
                reopenStripSourceLocked(*existing, errorOut);
            }
            else
            {
                const bool sourceChanged = existing->config.sourcekind() != cfg.sourcekind() ||
                                           existing->config.devicetype() != cfg.devicetype() ||
                                           existing->config.devicename() != cfg.devicename() ||
                                           existing->config.apppid() != cfg.apppid() ||
                                           wasEnabled != enabled_;
                const bool graphChanged = existing->config.graphid() != cfg.graphid();
                existing->config = cfg;
                updateStripAtomicsLocked(*existing);
                if (graphChanged)
                {
                    rebuildStripGraphLocked(*existing);
                }
                if (sourceChanged)
                {
                    reopenStripSourceLocked(*existing, errorOut);
                }
            }
            nextStrips.push_back(std::move(existing));
        }

        // Explicitly close removed strips.
        for (auto &oldStrip : strips_)
        {
            if (oldStrip != nullptr)
            {
                if (oldStrip->deviceInput != nullptr)
                {
                    oldStrip->deviceInput->close();
                }
                if (oldStrip->appCapture != nullptr)
                {
                    oldStrip->appCapture->stop();
                }
                if (oldStrip->virtualInput != nullptr)
                {
                    oldStrip->virtualInput->close();
                }
            }
        }
        strips_ = std::move(nextStrips);

        stripLeft_.assign(kMixerBlockSize, 0.0f);
        stripRight_.assign(kMixerBlockSize, 0.0f);
        busLeft_.assign(buses_.size(), std::vector<float>(kMixerBlockSize, 0.0f));
        busRight_.assign(buses_.size(), std::vector<float>(kMixerBlockSize, 0.0f));

        if (shouldRunThread && openEndpoints_)
        {
            startThreadLocked();
        }
        else
        {
            // Release lock before joining thread if stopping.
            lock.unlock();
            stopThread();
            lock.lock();
        }

        return errorOut == nullptr || errorOut->empty();
    }

    audio::proto::v1::audio::MixerState MixerEngine::getState() const
    {
        std::unique_lock<std::mutex> lock(mutex_);
        audio::proto::v1::audio::MixerState out;
        out.set_enabled(enabled_);
        for (const auto &strip : strips_)
        {
            out.add_strips()->CopyFrom(strip->config);
        }
        for (const auto &bus : buses_)
        {
            out.add_buses()->CopyFrom(bus->config);
        }
        return out;
    }

    audio::proto::v1::audio::MixerMetersResponse MixerEngine::getMeters() const
    {
        std::unique_lock<std::mutex> lock(mutex_);
        audio::proto::v1::audio::MixerMetersResponse out;
        for (const auto &strip : strips_)
        {
            auto *m = out.add_strips();
            m->set_id(strip->config.id());
            m->set_peakleftdb(strip->peakLeftDb.load(std::memory_order_relaxed));
            m->set_peakrightdb(strip->peakRightDb.load(std::memory_order_relaxed));
            m->set_active(strip->active.load(std::memory_order_relaxed));
        }
        for (const auto &bus : buses_)
        {
            auto *m = out.add_buses();
            m->set_id(bus->config.id());
            m->set_peakleftdb(bus->peakLeftDb.load(std::memory_order_relaxed));
            m->set_peakrightdb(bus->peakRightDb.load(std::memory_order_relaxed));
            m->set_active(bus->active.load(std::memory_order_relaxed));
        }
        for (const auto &clip : soundboardPlayer_.getActiveClips())
        {
            auto *c = out.add_activeclips();
            c->set_clipid(clip.clipId);
            c->set_progress(clip.progress);
        }
        return out;
    }

    void MixerEngine::syncGraphNodeParam(std::string_view graphId,
                                         std::string_view nodeId,
                                         std::string_view paramName,
                                         float value)
    {
        std::unique_lock<std::mutex> lock(mutex_);
        const auto juceNodeId = juce::AudioProcessorGraph::NodeID(hashNodeId(nodeId));
        for (auto &strip : strips_)
        {
            if (strip->config.graphid() != graphId || strip->fxGraph == nullptr)
            {
                continue;
            }
            if (auto *node = strip->fxGraph->getNodeForId(juceNodeId); node != nullptr && node->getProcessor() != nullptr)
            {
                for (auto *p : node->getProcessor()->getParameters())
                {
                    if (p != nullptr && p->getName(128).toStdString() == paramName)
                    {
                        p->setValue(value);
                        break;
                    }
                }
            }
        }
    }

    void MixerEngine::rebuildGraphUsers(std::string_view graphId)
    {
        std::unique_lock<std::mutex> lock(mutex_);
        for (auto &strip : strips_)
        {
            if (strip->config.graphid() == graphId)
            {
                rebuildStripGraphLocked(*strip);
            }
        }
    }

    void MixerEngine::renderBlock(int numFrames)
    {
        if (numFrames <= 0)
        {
            return;
        }

        std::unique_lock<std::mutex> lock(mutex_);
        if (buses_.empty())
        {
            return;
        }

        if (static_cast<int>(stripLeft_.size()) < numFrames)
        {
            stripLeft_.resize(static_cast<std::size_t>(numFrames), 0.0f);
            stripRight_.resize(static_cast<std::size_t>(numFrames), 0.0f);
        }
        if (busLeft_.size() != buses_.size())
        {
            busLeft_.resize(buses_.size());
            busRight_.resize(buses_.size());
        }
        for (std::size_t b = 0; b < buses_.size(); ++b)
        {
            busLeft_[b].assign(static_cast<std::size_t>(numFrames), 0.0f);
            busRight_[b].assign(static_cast<std::size_t>(numFrames), 0.0f);
        }
        if (fxBuffer_.getNumSamples() < numFrames)
        {
            fxBuffer_.setSize(2, numFrames, false, true, true);
        }

        bool anySolo = false;
        for (const auto &strip : strips_)
        {
            if (strip->solo.load(std::memory_order_relaxed))
            {
                anySolo = true;
                break;
            }
        }

        for (auto &strip : strips_)
        {
            int framesRead = 0;
            bool soundboardActive = false;
            if (strip->config.sourcekind() == audio::proto::v1::audio::MIXER_SOURCE_SOUNDBOARD)
            {
                std::fill_n(stripLeft_.data(), numFrames, 0.0f);
                std::fill_n(stripRight_.data(), numFrames, 0.0f);
                soundboardActive = soundboardPlayer_.hasActiveClips();
                soundboardPlayer_.renderBlock(stripLeft_.data(), stripRight_.data(), numFrames);
            }
            else if (strip->virtualInput != nullptr && strip->virtualInput->isOpen())
            {
                framesRead = strip->virtualInput->readStereo(stripLeft_.data(), stripRight_.data(), numFrames);
                if (framesRead < numFrames)
                {
                    std::fill_n(stripLeft_.data() + framesRead, numFrames - framesRead, 0.0f);
                    std::fill_n(stripRight_.data() + framesRead, numFrames - framesRead, 0.0f);
                }
            }
            else
            {
                framesRead = strip->inputRing->pop(stripLeft_.data(), stripRight_.data(), numFrames);
            }
            const bool isMono = strip->mono.load(std::memory_order_relaxed);
            if (isMono)
            {
                for (int i = 0; i < numFrames; ++i)
                {
                    const float m = 0.5f * (stripLeft_[static_cast<std::size_t>(i)] +
                                            stripRight_[static_cast<std::size_t>(i)]);
                    stripLeft_[static_cast<std::size_t>(i)] = m;
                    stripRight_[static_cast<std::size_t>(i)] = m;
                }
            }

            if (strip->fxGraph != nullptr && !strip->fxBypass.load(std::memory_order_relaxed))
            {
                std::memcpy(fxBuffer_.getWritePointer(0), stripLeft_.data(), sizeof(float) * static_cast<std::size_t>(numFrames));
                std::memcpy(fxBuffer_.getWritePointer(1), stripRight_.data(), sizeof(float) * static_cast<std::size_t>(numFrames));
                juce::AudioBuffer<float> view(fxBuffer_.getArrayOfWritePointers(), 2, numFrames);
                emptyMidi_.clear();
                strip->fxGraph->processBlock(view, emptyMidi_);
                std::memcpy(stripLeft_.data(), view.getReadPointer(0), sizeof(float) * static_cast<std::size_t>(numFrames));
                std::memcpy(stripRight_.data(), view.getReadPointer(1), sizeof(float) * static_cast<std::size_t>(numFrames));
            }

            const bool isMuted = strip->muted.load(std::memory_order_relaxed);
            const bool isSolo = strip->solo.load(std::memory_order_relaxed);
            const bool audible = !isMuted && (!anySolo || isSolo);
            const float gain = audible ? strip->gainLinear.load(std::memory_order_relaxed) : 0.0f;

            float peakL = 0.0f;
            float peakR = 0.0f;
            for (int i = 0; i < numFrames; ++i)
            {
                const float sl = stripLeft_[static_cast<std::size_t>(i)] * gain;
                const float sr = stripRight_[static_cast<std::size_t>(i)] * gain;
                stripLeft_[static_cast<std::size_t>(i)] = sl;
                stripRight_[static_cast<std::size_t>(i)] = sr;
                peakL = std::max(peakL, std::fabs(sl));
                peakR = std::max(peakR, std::fabs(sr));
            }

            strip->peakLeftDb.store(linearToDb(peakL), std::memory_order_relaxed);
            strip->peakRightDb.store(linearToDb(peakR), std::memory_order_relaxed);
            const bool stripActive = (strip->deviceInput != nullptr && strip->deviceInput->isOpen()) ||
                                     (strip->appCapture != nullptr && strip->appCapture->isRunning()) ||
                                     (strip->virtualInput != nullptr && strip->virtualInput->isOpen()) ||
                                     soundboardActive ||
                                     framesRead > 0;
            strip->active.store(stripActive, std::memory_order_relaxed);

            if (!audible || gain == 0.0f)
            {
                continue;
            }

            const uint32_t mask = strip->routeMask.load(std::memory_order_relaxed);
            for (std::size_t b = 0; b < buses_.size() && b < 32; ++b)
            {
                if ((mask & (1u << b)) == 0)
                {
                    continue;
                }
                for (int i = 0; i < numFrames; ++i)
                {
                    busLeft_[b][static_cast<std::size_t>(i)] += stripLeft_[static_cast<std::size_t>(i)];
                    busRight_[b][static_cast<std::size_t>(i)] += stripRight_[static_cast<std::size_t>(i)];
                }
            }
        }

        for (std::size_t b = 0; b < buses_.size(); ++b)
        {
            auto &bus = *buses_[b];
            const bool isMuted = bus.muted.load(std::memory_order_relaxed);
            const float gain = isMuted ? 0.0f : bus.gainLinear.load(std::memory_order_relaxed);

            float peakL = 0.0f;
            float peakR = 0.0f;
            for (int i = 0; i < numFrames; ++i)
            {
                const float l = softLimit(busLeft_[b][static_cast<std::size_t>(i)] * gain);
                const float r = softLimit(busRight_[b][static_cast<std::size_t>(i)] * gain);
                busLeft_[b][static_cast<std::size_t>(i)] = l;
                busRight_[b][static_cast<std::size_t>(i)] = r;
                peakL = std::max(peakL, std::fabs(l));
                peakR = std::max(peakR, std::fabs(r));
            }

            bus.peakLeftDb.store(linearToDb(peakL), std::memory_order_relaxed);
            bus.peakRightDb.store(linearToDb(peakR), std::memory_order_relaxed);
            const bool virtualOutOpen = (bus.virtualOutput != nullptr && bus.virtualOutput->isOpen());
            bus.active.store((bus.deviceOutput != nullptr && bus.deviceOutput->isOpen()) || virtualOutOpen,
                             std::memory_order_relaxed);

            if (virtualOutOpen)
            {
                bus.virtualOutput->writeStereo(busLeft_[b].data(), busRight_[b].data(), numFrames);
            }

            const double outRate = (bus.deviceOutput != nullptr) ? bus.deviceOutput->actualSampleRate() : kMixerSampleRate;
            bus.outputRing->pushResampled(busLeft_[b].data(), busRight_[b].data(), numFrames, kMixerSampleRate, outRate);
        }

        SpectrumCallback cb;
        std::vector<float> tapLeft;
        std::vector<float> tapRight;
        if (spectrumCallback_)
        {
            std::size_t tapIdx = 0;
            bool foundA1 = false;
            for (std::size_t b = 0; b < buses_.size(); ++b)
            {
                if (buses_[b]->config.id() == "A1")
                {
                    tapIdx = b;
                    foundA1 = true;
                    break;
                }
            }
            if (!foundA1)
            {
                for (std::size_t b = 0; b < buses_.size(); ++b)
                {
                    if (buses_[b]->config.id() == "B1")
                    {
                        tapIdx = b;
                        break;
                    }
                }
            }
            cb = spectrumCallback_;
            tapLeft.assign(busLeft_[tapIdx].begin(), busLeft_[tapIdx].begin() + numFrames);
            tapRight.assign(busRight_[tapIdx].begin(), busRight_[tapIdx].begin() + numFrames);
        }

        lock.unlock();
        if (cb)
        {
            cb(tapLeft.data(), tapRight.data(), numFrames);
        }
    }

    void MixerEngine::startThreadLocked()
    {
        if (mixerThread_.joinable())
        {
            return;
        }
        threadStop_.store(false, std::memory_order_release);
        mixerThread_ = std::thread([this]() {
#ifdef _WIN32
            ScopedTimerResolution timerRes(1);
            ScopedProAudioThread proAudio;
#endif
            const auto blockDuration = std::chrono::nanoseconds(
                static_cast<int64_t>((static_cast<double>(kMixerBlockSize) / kMixerSampleRate) * 1e9));
            auto nextTick = std::chrono::steady_clock::now() + blockDuration;
            while (!threadStop_.load(std::memory_order_acquire))
            {
                renderBlock(kMixerBlockSize);
                std::this_thread::sleep_until(nextTick);
                nextTick += blockDuration;
                const auto now = std::chrono::steady_clock::now();
                if (now > nextTick + blockDuration * 4)
                {
                    nextTick = now + blockDuration;
                }
            }
        });
    }

    void MixerEngine::stopThread()
    {
        threadStop_.store(true, std::memory_order_release);
        if (mixerThread_.joinable())
        {
            mixerThread_.join();
        }
    }

    void MixerEngine::shutdown()
    {
        stopThread();
        std::unique_lock<std::mutex> lock(mutex_);
        enabled_ = false;
        for (auto &strip : strips_)
        {
            if (strip->deviceInput != nullptr)
            {
                strip->deviceInput->close();
            }
            if (strip->appCapture != nullptr)
            {
                strip->appCapture->stop();
            }
            if (strip->virtualInput != nullptr)
            {
                strip->virtualInput->close();
            }
        }
        for (auto &bus : buses_)
        {
            if (bus->deviceOutput != nullptr)
            {
                bus->deviceOutput->close();
            }
            if (bus->virtualOutput != nullptr)
            {
                bus->virtualOutput->close();
            }
        }
        strips_.clear();
        buses_.clear();
    }

    bool MixerEngine::pushTestInput(std::string_view stripId, const float *left, const float *right, int numFrames)
    {
        std::unique_lock<std::mutex> lock(mutex_);
        for (auto &strip : strips_)
        {
            if (strip->config.id() == stripId)
            {
                strip->inputRing->pushResampled(left, right, numFrames, kMixerSampleRate, kMixerSampleRate);
                return true;
            }
        }
        return false;
    }

    int MixerEngine::popTestBusOutput(std::string_view busId, float *left, float *right, int numFrames)
    {
        std::unique_lock<std::mutex> lock(mutex_);
        for (auto &bus : buses_)
        {
            if (bus->config.id() == busId)
            {
                return bus->outputRing->pop(left, right, numFrames);
            }
        }
        return 0;
    }
} // namespace ducks
