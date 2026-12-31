#include "audio/native/mixer/mixer_engine.h"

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
#include <cctype>
#include <chrono>
#include <cmath>
#include <cstring>

#include "spdlog/spdlog.h"

namespace ducks::native
{
    namespace
    {
        constexpr float kSilenceDb = -100.0f;
        constexpr int kInitialScratchFrames = 4096;

        std::string toLowerAscii(std::string_view input)
        {
            std::string out;
            out.reserve(input.size());
            for (const char ch : input)
            {
                out.push_back(static_cast<char>(std::tolower(static_cast<unsigned char>(ch))));
            }
            return out;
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

    MixerEngine::MixerEngine()
        : activeTopology_(std::make_shared<MixerTopology>()),
          stripLeft_(kInitialScratchFrames, 0.0f),
          stripRight_(kInitialScratchFrames, 0.0f),
          spectrumTapLeft_(kInitialScratchFrames, 0.0f),
          spectrumTapRight_(kInitialScratchFrames, 0.0f)
    {
        busLeft_.resize(kMaxBuses, std::vector<float>(kInitialScratchFrames, 0.0f));
        busRight_.resize(kMaxBuses, std::vector<float>(kInitialScratchFrames, 0.0f));
    }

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

    void MixerEngine::publishTopology(std::shared_ptr<const MixerTopology> next)
    {
        std::shared_ptr<const MixerTopology> prev;
        topoLock_.lock();
        prev = std::move(activeTopology_);
        activeTopology_ = std::move(next);
        topoLock_.unlock();
    }

    std::shared_ptr<const MixerEngine::MixerTopology> MixerEngine::loadTopology() const noexcept
    {
        topoLock_.lock();
        auto snap = activeTopology_;
        topoLock_.unlock();
        return snap;
    }

    void MixerEngine::setGraphFactory(GraphFactory factory)
    {
        std::unique_lock<std::mutex> lock(configMutex_);
        graphFactory_ = std::move(factory);
    }

    void MixerEngine::setSpectrumCallback(SpectrumCallback cb)
    {
        auto next = cb ? std::make_shared<const SpectrumCallback>(std::move(cb))
                       : std::shared_ptr<const SpectrumCallback>{};
        std::shared_ptr<const SpectrumCallback> prev;
        topoLock_.lock();
        prev = std::move(spectrumCallback_);
        spectrumCallback_ = std::move(next);
        topoLock_.unlock();
    }

    void MixerEngine::setSpectrumTapSource(std::string sourceId)
    {
        auto next = std::make_shared<const std::string>(std::move(sourceId));
        std::shared_ptr<const std::string> prev;
        topoLock_.lock();
        prev = std::move(spectrumTapSource_);
        spectrumTapSource_ = std::move(next);
        topoLock_.unlock();
    }

    bool MixerEngine::playSoundboardClip(std::string_view clipId,
                                         std::string_view filePath,
                                         float volume,
                                         std::string *errorOut)
    {
        return soundboardPlayer_.playClip(
            clipId, filePath, volume, activeSampleRate_.load(std::memory_order_relaxed), errorOut);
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
        std::unique_lock<std::mutex> lock(configMutex_);
        openEndpoints_ = openEndpoints;
    }

    uint32_t MixerEngine::computeRouteMask(const audio::proto::v1::audio::MixerStripConfig &strip,
                                           const std::vector<std::shared_ptr<BusRuntime>> &buses)
    {
        uint32_t mask = 0;
        for (const auto &route : strip.routes())
        {
            for (std::size_t i = 0; i < buses.size() && i < 32; ++i)
            {
                if (buses[i] != nullptr && buses[i]->id == route)
                {
                    mask |= (1u << i);
                    break;
                }
            }
        }
        return mask;
    }

    void MixerEngine::updateStripAtomics(StripRuntime &strip,
                                         const audio::proto::v1::audio::MixerStripConfig &cfg,
                                         const std::vector<std::shared_ptr<BusRuntime>> &buses)
    {
        strip.gainLinear.store(dbToLinear(cfg.gaindb()), std::memory_order_relaxed);
        strip.muted.store(cfg.muted(), std::memory_order_relaxed);
        strip.solo.store(cfg.solo(), std::memory_order_relaxed);
        strip.mono.store(cfg.mono(), std::memory_order_relaxed);
        strip.fxBypass.store(cfg.fxbypass(), std::memory_order_relaxed);
        strip.routeMask.store(computeRouteMask(cfg, buses), std::memory_order_relaxed);
    }

    void MixerEngine::updateBusAtomics(BusRuntime &bus,
                                       const audio::proto::v1::audio::MixerBusConfig &cfg)
    {
        bus.gainLinear.store(dbToLinear(cfg.gaindb()), std::memory_order_relaxed);
        bus.muted.store(cfg.muted(), std::memory_order_relaxed);
    }

    void MixerEngine::openStripSourceLocked(StripRuntime &strip, std::string *errorOut)
    {
        if (strip.deviceInput != nullptr)
        {
            strip.deviceInput->close();
            strip.deviceInput.reset();
        }
        strip.sharedAsioEp.reset();
        if (strip.appCapture != nullptr)
        {
            strip.appCapture->stop();
            strip.appCapture.reset();
        }
        strip.inputRing->reset();

        if (!enabled_ || !openEndpoints_)
        {
            return;
        }

        if (strip.sourceKind == audio::proto::v1::audio::MIXER_SOURCE_DEVICE && !strip.deviceName.empty())
        {
            // ASIO devices are opened once via a shared full-duplex master stream in
            // syncSharedAsioEndpointsLocked() so input strips and output buses share
            // the same hardware ASIO driver without hitting ASIO's single-client lock.
            if (isAsioDeviceType(strip.deviceType))
            {
                return;
            }
            auto ep = std::make_unique<DeviceInputEndpoint>();
            std::string err;
            if (ep->open(strip.deviceType,
                         strip.deviceName,
                         activeSampleRate_.load(std::memory_order_relaxed),
                         strip.inputRing,
                         &err))
            {
                strip.deviceInput = std::move(ep);
            }
            else if (errorOut != nullptr && !err.empty())
            {
                if (!errorOut->empty())
                {
                    *errorOut += "; ";
                }
                *errorOut += strip.name + ": " + err;
            }
        }
        else if (strip.sourceKind == audio::proto::v1::audio::MIXER_SOURCE_APP && strip.appPid != 0)
        {
            auto cap = std::make_unique<ducks::WasapiAppCapture>();
            std::string err;
            if (cap->start(strip.appPid,
                           activeSampleRate_.load(std::memory_order_relaxed),
                           strip.inputRing,
                           &err))
            {
                strip.appCapture = std::move(cap);
            }
            else if (errorOut != nullptr && !err.empty())
            {
                if (!errorOut->empty())
                {
                    *errorOut += "; ";
                }
                *errorOut += strip.name + ": " + err;
            }
        }
    }

    void MixerEngine::openBusOutputLocked(BusRuntime &bus, std::string *errorOut)
    {
        if (bus.deviceOutput != nullptr)
        {
            bus.deviceOutput->close();
            bus.deviceOutput.reset();
        }
        bus.sharedAsioEp.reset();
        bus.outputRing->reset();

        if (!enabled_ || !openEndpoints_ || bus.deviceName.empty())
        {
            return;
        }

        if (isAsioDeviceType(bus.deviceType))
        {
            return;
        }

        auto ep = std::make_unique<DeviceOutputEndpoint>();
        std::string err;
        if (ep->open(bus.deviceType, bus.deviceName, bus.outputRing, &err))
        {
            bus.deviceOutput = std::move(ep);
        }
        else if (errorOut != nullptr && !err.empty())
        {
            if (!errorOut->empty())
            {
                *errorOut += "; ";
            }
            *errorOut += bus.name + ": " + err;
        }
    }

    void MixerEngine::syncSharedAsioEndpointsLocked(
        const std::vector<std::shared_ptr<StripRuntime>> &strips,
        const std::vector<std::shared_ptr<BusRuntime>> &buses,
        std::string *errorOut,
        std::vector<std::shared_ptr<SharedAsioDuplexEndpoint>> &endpointsToClose)
    {
        struct DesiredAsioGroup
        {
            std::string canonicalName;
            std::vector<std::shared_ptr<StripRuntime>> strips;
            std::vector<std::shared_ptr<BusRuntime>> buses;
            std::vector<std::shared_ptr<ducks::StereoRingBuffer>> inputRings;
            std::vector<std::shared_ptr<ducks::StereoRingBuffer>> outputRings;
        };

        for (const auto &strip : strips)
        {
            if (strip != nullptr)
            {
                strip->sharedAsioEp.reset();
            }
        }
        for (const auto &bus : buses)
        {
            if (bus != nullptr)
            {
                bus->sharedAsioEp.reset();
            }
        }

        std::unordered_map<std::string, DesiredAsioGroup> desired;
        if (enabled_ && openEndpoints_)
        {
            for (const auto &strip : strips)
            {
                if (strip == nullptr)
                {
                    continue;
                }
                if (strip->sourceKind == audio::proto::v1::audio::MIXER_SOURCE_DEVICE &&
                    isAsioDeviceType(strip->deviceType) &&
                    !strip->deviceName.empty())
                {
                    const std::string key = toLowerAscii(strip->deviceName);
                    auto &group = desired[key];
                    if (group.canonicalName.empty())
                    {
                        group.canonicalName = strip->deviceName;
                    }
                    group.strips.push_back(strip);
                    group.inputRings.push_back(strip->inputRing);
                }
            }

            for (const auto &bus : buses)
            {
                if (bus == nullptr)
                {
                    continue;
                }
                if (isAsioDeviceType(bus->deviceType) && !bus->deviceName.empty())
                {
                    const std::string key = toLowerAscii(bus->deviceName);
                    auto &group = desired[key];
                    if (group.canonicalName.empty())
                    {
                        group.canonicalName = bus->deviceName;
                    }
                    group.buses.push_back(bus);
                    group.outputRings.push_back(bus->outputRing);
                }
            }
        }

        // Detach and defer closing any previously open shared ASIO streams no longer referenced
        // so Pa_StopStream never runs while holding configMutex_.
        for (auto it = sharedAsioEndpoints_.begin(); it != sharedAsioEndpoints_.end();)
        {
            if (desired.find(it->first) == desired.end())
            {
                if (it->second != nullptr)
                {
                    it->second->setRenderClockCallback({});
                    it->second->setAttachments({}, {});
                    endpointsToClose.push_back(std::move(it->second));
                }
                if (masterAsioClockKey_ == it->first)
                {
                    masterAsioClockKey_.clear();
                }
                it = sharedAsioEndpoints_.erase(it);
            }
            else
            {
                ++it;
            }
        }

        // Open missing shared ASIO streams and update lock-free attachments on all active ones.
        for (auto &[key, group] : desired)
        {
            auto it = sharedAsioEndpoints_.find(key);
            if (it == sharedAsioEndpoints_.end() || it->second == nullptr || !it->second->isOpen())
            {
                auto ep = std::make_shared<SharedAsioDuplexEndpoint>();
                std::string err;
                if (!ep->open(group.canonicalName, preferredSampleRate_, &err, preferredBufferSize_))
                {
                    if (errorOut != nullptr && !err.empty())
                    {
                        if (!errorOut->empty())
                        {
                            *errorOut += "; ";
                        }
                        *errorOut += "ASIO(" + group.canonicalName + "): " + err;
                    }
                    continue;
                }
                it = sharedAsioEndpoints_.insert_or_assign(key, std::move(ep)).first;
            }

            it->second->setAttachments(std::move(group.inputRings), std::move(group.outputRings));
            for (const auto &strip : group.strips)
            {
                strip->sharedAsioEp = it->second;
            }
            for (const auto &bus : group.buses)
            {
                bus->sharedAsioEp = it->second;
            }
        }

        // Designate one open shared ASIO stream as the Mixer's synchronous master clock
        // so ASIO input -> FX -> ASIO output runs 1:1 lockstep with zero clock drift or underruns.
        std::string nextMasterKey;
        if (!masterAsioClockKey_.empty())
        {
            const auto it = sharedAsioEndpoints_.find(masterAsioClockKey_);
            if (it != sharedAsioEndpoints_.end() && it->second != nullptr && it->second->isOpen())
            {
                nextMasterKey = masterAsioClockKey_;
            }
        }
        if (nextMasterKey.empty())
        {
            for (const auto &[key, ep] : sharedAsioEndpoints_)
            {
                if (ep != nullptr && ep->isOpen())
                {
                    nextMasterKey = key;
                    break;
                }
            }
        }

        double nextRate = kMixerSampleRate;
        if (!nextMasterKey.empty())
        {
            nextRate = sharedAsioEndpoints_[nextMasterKey]->actualSampleRate();
            if (nextRate <= 0.0)
            {
                nextRate = kMixerSampleRate;
            }
        }
        activeSampleRate_.store(nextRate, std::memory_order_release);

        for (auto &[key, ep] : sharedAsioEndpoints_)
        {
            if (ep == nullptr)
            {
                continue;
            }
            ep->setMixerSampleRate(nextRate);
            if (key == nextMasterKey)
            {
                ep->setRenderClockCallback([this](int numFrames, double sr) {
                    renderBlockFromAsioClock(numFrames, sr);
                });
            }
            else
            {
                ep->setRenderClockCallback({});
            }
        }
        masterAsioClockKey_ = nextMasterKey;
    }

    std::shared_ptr<AudioProcessor> MixerEngine::createStripGraphLocked(std::string_view graphId,
                                                                        double sampleRate) const
    {
        if (graphId.empty() || !graphFactory_)
        {
            return nullptr;
        }
        const double sr = sampleRate > 0.0 ? sampleRate : kMixerSampleRate;
        auto graph = graphFactory_(graphId, sr, kMixerBlockSize);
        if (graph != nullptr)
        {
            graph->prepare(sr, kMixerBlockSize);
        }
        return std::shared_ptr<AudioProcessor>(std::move(graph));
    }

    bool MixerEngine::tryFastUpdateLocked(const audio::proto::v1::audio::MixerState &state)
    {
        auto curTopo = loadTopology();
        if (curTopo == nullptr || enabled_ != state.enabled())
        {
            return false;
        }

        const std::size_t numBuses = std::min(static_cast<std::size_t>(state.buses_size()), kMaxBuses);
        const std::size_t numStrips = std::min(static_cast<std::size_t>(state.strips_size()), kMaxStrips);
        if (curTopo->buses.size() != numBuses || curTopo->strips.size() != numStrips)
        {
            return false;
        }

        for (std::size_t i = 0; i < numBuses; ++i)
        {
            const auto &cfg = state.buses(static_cast<int>(i));
            const auto &bus = curTopo->buses[i];
            if (bus == nullptr ||
                bus->id != cfg.id() ||
                bus->deviceType != cfg.devicetype() ||
                bus->deviceName != cfg.devicename())
            {
                return false;
            }
        }

        for (std::size_t i = 0; i < numStrips; ++i)
        {
            const auto &cfg = state.strips(static_cast<int>(i));
            const auto &strip = curTopo->strips[i];
            if (strip == nullptr ||
                strip->id != cfg.id() ||
                strip->sourceKind != cfg.sourcekind() ||
                strip->deviceType != cfg.devicetype() ||
                strip->deviceName != cfg.devicename() ||
                strip->appPid != cfg.apppid() ||
                strip->graphId != cfg.graphid())
            {
                return false;
            }
        }

        // Only gain/mute/solo/mono/fxBypass/routes/labels changed: update atomics in-place.
        // Zero audio-thread contention, zero endpoint churn, zero dropped blocks!
        for (std::size_t i = 0; i < numBuses; ++i)
        {
            updateBusAtomics(*curTopo->buses[i], state.buses(static_cast<int>(i)));
        }
        for (std::size_t i = 0; i < numStrips; ++i)
        {
            updateStripAtomics(*curTopo->strips[i], state.strips(static_cast<int>(i)), curTopo->buses);
        }

        lastState_.CopyFrom(state);
        return true;
    }

    bool MixerEngine::tryFastUpdate(const audio::proto::v1::audio::MixerState &state)
    {
        std::unique_lock<std::mutex> lock(configMutex_);
        return tryFastUpdateLocked(state);
    }

    bool MixerEngine::applyState(const audio::proto::v1::audio::MixerState &state, std::string *errorOut)
    {
        if (errorOut != nullptr)
        {
            errorOut->clear();
        }

        std::vector<std::shared_ptr<SharedAsioDuplexEndpoint>> endpointsToClose;
        std::vector<std::shared_ptr<StripRuntime>> retiredStrips;
        std::vector<std::shared_ptr<BusRuntime>> retiredBuses;
        bool useSoftwareClockThread = false;

        {
            std::unique_lock<std::mutex> lock(configMutex_);
            if (tryFastUpdateLocked(state))
            {
                return true;
            }

            auto prevTopo = loadTopology();
            const bool wasEnabled = enabled_;
            const double prevRate = activeSampleRate_.load(std::memory_order_relaxed);
            enabled_ = state.enabled();

            auto nextTopo = std::make_shared<MixerTopology>();
            nextTopo->enabled = enabled_;

            // Build buses (reusing unchanged BusRuntime instances to avoid reopening output devices).
            std::vector<bool> prevBusUsed(prevTopo ? prevTopo->buses.size() : 0, false);
            nextTopo->buses.reserve(std::min(static_cast<std::size_t>(state.buses_size()), kMaxBuses));
            for (int i = 0; i < state.buses_size() && nextTopo->buses.size() < kMaxBuses; ++i)
            {
                const auto &cfg = state.buses(i);
                std::shared_ptr<BusRuntime> reuse;
                if (prevTopo != nullptr)
                {
                    for (std::size_t k = 0; k < prevTopo->buses.size(); ++k)
                    {
                        if (!prevBusUsed[k] && prevTopo->buses[k] != nullptr && prevTopo->buses[k]->id == cfg.id())
                        {
                            const auto &cand = prevTopo->buses[k];
                            const bool sameDevice = (cand->deviceType == cfg.devicetype() &&
                                                     cand->deviceName == cfg.devicename() &&
                                                     wasEnabled == enabled_);
                            if (sameDevice)
                            {
                                prevBusUsed[k] = true;
                                reuse = cand;
                            }
                            break;
                        }
                    }
                }

                if (reuse != nullptr)
                {
                    updateBusAtomics(*reuse, cfg);
                    nextTopo->buses.push_back(std::move(reuse));
                }
                else
                {
                    auto bus = std::make_shared<BusRuntime>();
                    bus->id = cfg.id();
                    bus->name = cfg.name();
                    bus->deviceType = cfg.devicetype();
                    bus->deviceName = cfg.devicename();
                    updateBusAtomics(*bus, cfg);
                    openBusOutputLocked(*bus, errorOut);
                    nextTopo->buses.push_back(std::move(bus));
                }
            }

            if (prevTopo != nullptr)
            {
                for (std::size_t k = 0; k < prevTopo->buses.size(); ++k)
                {
                    if (!prevBusUsed[k] && prevTopo->buses[k] != nullptr)
                    {
                        retiredBuses.push_back(prevTopo->buses[k]);
                    }
                }
            }

            // Build strips (reusing unchanged StripRuntime instances so rings/FX/smoothedGain stay glitch-free).
            std::vector<bool> prevStripUsed(prevTopo ? prevTopo->strips.size() : 0, false);
            nextTopo->strips.reserve(std::min(static_cast<std::size_t>(state.strips_size()), kMaxStrips));
            for (int i = 0; i < state.strips_size() && nextTopo->strips.size() < kMaxStrips; ++i)
            {
                const auto &cfg = state.strips(i);
                std::shared_ptr<StripRuntime> reuse;
                if (prevTopo != nullptr)
                {
                    for (std::size_t k = 0; k < prevTopo->strips.size(); ++k)
                    {
                        if (!prevStripUsed[k] && prevTopo->strips[k] != nullptr && prevTopo->strips[k]->id == cfg.id())
                        {
                            const auto &cand = prevTopo->strips[k];
                            const bool sameSource = (cand->sourceKind == cfg.sourcekind() &&
                                                     cand->deviceType == cfg.devicetype() &&
                                                     cand->deviceName == cfg.devicename() &&
                                                     cand->appPid == cfg.apppid() &&
                                                     wasEnabled == enabled_);
                            const bool sameGraph = (cand->graphId == cfg.graphid());
                            if (sameSource && sameGraph)
                            {
                                prevStripUsed[k] = true;
                                reuse = cand;
                            }
                            break;
                        }
                    }
                }

                if (reuse != nullptr)
                {
                    updateStripAtomics(*reuse, cfg, nextTopo->buses);
                    nextTopo->strips.push_back(std::move(reuse));
                }
                else
                {
                    auto strip = std::make_shared<StripRuntime>();
                    strip->id = cfg.id();
                    strip->name = cfg.name();
                    strip->sourceKind = cfg.sourcekind();
                    strip->deviceType = cfg.devicetype();
                    strip->deviceName = cfg.devicename();
                    strip->appPid = cfg.apppid();
                    strip->graphId = cfg.graphid();
                    updateStripAtomics(*strip, cfg, nextTopo->buses);
                    strip->fxGraph = createStripGraphLocked(strip->graphId, prevRate);
                    openStripSourceLocked(*strip, errorOut);
                    nextTopo->strips.push_back(std::move(strip));
                }
            }

            if (prevTopo != nullptr)
            {
                for (std::size_t k = 0; k < prevTopo->strips.size(); ++k)
                {
                    if (!prevStripUsed[k] && prevTopo->strips[k] != nullptr)
                    {
                        retiredStrips.push_back(prevTopo->strips[k]);
                    }
                }
            }

            syncSharedAsioEndpointsLocked(nextTopo->strips, nextTopo->buses, errorOut, endpointsToClose);
            const double nextRate = activeSampleRate_.load(std::memory_order_relaxed);
            nextTopo->sampleRate = nextRate;

            // If the master ASIO clock sample rate differs from what an inline FX graph was prepared at,
            // create fresh FX graph instances prepared at exact nextRate so biquads/RNNoise match hardware rate.
            if (std::abs(nextRate - prevRate) > 1.0)
            {
                for (auto &strip : nextTopo->strips)
                {
                    if (strip != nullptr && !strip->graphId.empty())
                    {
                        strip->fxGraph = createStripGraphLocked(strip->graphId, nextRate);
                    }
                }
            }

            lastState_.CopyFrom(state);
            publishTopology(std::move(nextTopo));

            // Only run the software timer thread when enabled and NOT already clocked by an ASIO master stream.
            useSoftwareClockThread = enabled_ && openEndpoints_ && masterAsioClockKey_.empty();
            if (useSoftwareClockThread)
            {
                startThreadLocked();
            }
        }

        // Stop software thread and close retired endpoints outside configMutex_ to prevent any deadlock.
        if (!useSoftwareClockThread)
        {
            stopThread();
        }
        for (auto &ep : endpointsToClose)
        {
            if (ep != nullptr)
            {
                ep->close();
            }
        }
        for (auto &oldStrip : retiredStrips)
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
            }
        }
        for (auto &oldBus : retiredBuses)
        {
            if (oldBus != nullptr && oldBus->deviceOutput != nullptr)
            {
                oldBus->deviceOutput->close();
            }
        }

        return errorOut == nullptr || errorOut->empty();
    }

    audio::proto::v1::audio::MixerState MixerEngine::getState() const
    {
        std::unique_lock<std::mutex> lock(configMutex_);
        audio::proto::v1::audio::MixerState out;
        out.CopyFrom(lastState_);
        out.set_enabled(enabled_);
        return out;
    }

    bool MixerEngine::isEnabled() const
    {
        std::unique_lock<std::mutex> lock(configMutex_);
        return enabled_;
    }

    std::size_t MixerEngine::sharedAsioEndpointCount() const
    {
        std::unique_lock<std::mutex> lock(configMutex_);
        return sharedAsioEndpoints_.size();
    }

    std::optional<CurrentDeviceInfo> MixerEngine::activeMasterDeviceInfo() const
    {
        std::unique_lock<std::mutex> lock(configMutex_);
        if (!enabled_)
        {
            return std::nullopt;
        }

        if (!masterAsioClockKey_.empty())
        {
            const auto it = sharedAsioEndpoints_.find(masterAsioClockKey_);
            if (it != sharedAsioEndpoints_.end() && it->second != nullptr && it->second->isOpen())
            {
                const auto &ep = *it->second;
                CurrentDeviceInfo info;
                info.type = std::string(kDeviceTypeAsio);
                info.name = ep.deviceName();
                info.inputDeviceName = ep.deviceName();
                info.outputDeviceName = ep.deviceName();
                info.sampleRate = ep.actualSampleRate();
                info.bufferSize = ep.actualBlockSize();
                info.sampleRates = {44100.0, 48000.0, 96000.0};
                info.bufferSizes = {64, 128, 256, 512, 1024};
                return info;
            }
        }

        auto topo = loadTopology();
        if (topo == nullptr)
        {
            return std::nullopt;
        }

        CurrentDeviceInfo info;
        info.type = std::string(kDeviceTypeWasapiShared);
        info.sampleRate = activeSampleRate_.load(std::memory_order_relaxed);
        info.bufferSize = kMixerBlockSize;
        info.sampleRates = {44100.0, 48000.0, 96000.0};
        info.bufferSizes = {64, 128, 256, 512, 1024};
        for (const auto &s : topo->strips)
        {
            if (s != nullptr && s->sourceKind == audio::proto::v1::audio::MIXER_SOURCE_DEVICE && !s->deviceName.empty())
            {
                info.type = s->deviceType.empty() ? std::string(kDeviceTypeWasapiShared) : s->deviceType;
                info.inputDeviceName = s->deviceName;
                break;
            }
        }
        for (const auto &b : topo->buses)
        {
            if (b != nullptr && !b->deviceName.empty())
            {
                info.outputDeviceName = b->deviceName;
                break;
            }
        }
        info.name = !info.outputDeviceName.empty() ? info.outputDeviceName : info.inputDeviceName;
        if (info.name.empty())
        {
            return std::nullopt;
        }
        return info;
    }

    bool MixerEngine::setPreferredAudioSetup(double sampleRate, int bufferSize, std::string *errorOut)
    {
        audio::proto::v1::audio::MixerState stateCopy;
        bool needReopen = false;
        std::vector<std::shared_ptr<SharedAsioDuplexEndpoint>> endpointsToClose;
        {
            std::unique_lock<std::mutex> lock(configMutex_);
            if (sampleRate > 0.0)
            {
                preferredSampleRate_ = sampleRate;
            }
            if (bufferSize >= 0)
            {
                preferredBufferSize_ = bufferSize;
            }
            if (enabled_ && !sharedAsioEndpoints_.empty())
            {
                needReopen = true;
                stateCopy.CopyFrom(lastState_);
                for (auto &[_, ep] : sharedAsioEndpoints_)
                {
                    if (ep != nullptr)
                    {
                        ep->setRenderClockCallback({});
                        ep->setAttachments({}, {});
                        endpointsToClose.push_back(std::move(ep));
                    }
                }
                sharedAsioEndpoints_.clear();
                masterAsioClockKey_.clear();
            }
        }

        for (auto &ep : endpointsToClose)
        {
            if (ep != nullptr)
            {
                ep->close();
            }
        }

        if (needReopen)
        {
            // Force structural re-apply so SharedAsioDuplexEndpoint reopens at the new sample rate / buffer size.
            {
                std::unique_lock<std::mutex> lock(configMutex_);
                enabled_ = false;
            }
            return applyState(stateCopy, errorOut);
        }
        return true;
    }

    audio::proto::v1::audio::MixerMetersResponse MixerEngine::getMeters() const
    {
        // 100% lock-free snapshot read — never blocks or drops blocks on the real-time audio thread!
        auto topo = loadTopology();
        audio::proto::v1::audio::MixerMetersResponse out;
        if (topo == nullptr)
        {
            return out;
        }
        for (const auto &strip : topo->strips)
        {
            if (strip == nullptr)
            {
                continue;
            }
            auto *m = out.add_strips();
            m->set_id(strip->id);
            m->set_peakleftdb(strip->peakLeftDb.load(std::memory_order_relaxed));
            m->set_peakrightdb(strip->peakRightDb.load(std::memory_order_relaxed));
            m->set_active(strip->active.load(std::memory_order_relaxed));
        }
        for (const auto &bus : topo->buses)
        {
            if (bus == nullptr)
            {
                continue;
            }
            auto *m = out.add_buses();
            m->set_id(bus->id);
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
        auto topo = loadTopology();
        if (topo == nullptr)
        {
            return;
        }
        for (const auto &strip : topo->strips)
        {
            if (strip == nullptr || strip->graphId != graphId || strip->fxGraph == nullptr)
            {
                continue;
            }
            strip->fxGraph->setChildParameter(nodeId, paramName, value);
        }
    }

    void MixerEngine::rebuildGraphUsers(std::string_view graphId)
    {
        std::unique_lock<std::mutex> lock(configMutex_);
        auto prevTopo = loadTopology();
        if (prevTopo == nullptr)
        {
            return;
        }

        bool anyMatch = false;
        for (const auto &strip : prevTopo->strips)
        {
            if (strip != nullptr && strip->graphId == graphId)
            {
                anyMatch = true;
                break;
            }
        }
        if (!anyMatch)
        {
            return;
        }

        const double sr = activeSampleRate_.load(std::memory_order_relaxed);
        auto nextTopo = std::make_shared<MixerTopology>(*prevTopo);
        for (auto &strip : nextTopo->strips)
        {
            if (strip != nullptr && strip->graphId == graphId)
            {
                // Clone strip runtime with a freshly built FX graph while keeping its open endpoint & ring.
                auto cloned = std::make_shared<StripRuntime>();
                cloned->id = strip->id;
                cloned->name = strip->name;
                cloned->sourceKind = strip->sourceKind;
                cloned->deviceType = strip->deviceType;
                cloned->deviceName = strip->deviceName;
                cloned->appPid = strip->appPid;
                cloned->graphId = strip->graphId;
                cloned->inputRing = strip->inputRing;
                cloned->deviceInput = std::move(strip->deviceInput);
                cloned->sharedAsioEp = strip->sharedAsioEp;
                cloned->appCapture = std::move(strip->appCapture);
                cloned->gainLinear.store(strip->gainLinear.load(std::memory_order_relaxed), std::memory_order_relaxed);
                cloned->muted.store(strip->muted.load(std::memory_order_relaxed), std::memory_order_relaxed);
                cloned->solo.store(strip->solo.load(std::memory_order_relaxed), std::memory_order_relaxed);
                cloned->mono.store(strip->mono.load(std::memory_order_relaxed), std::memory_order_relaxed);
                cloned->fxBypass.store(strip->fxBypass.load(std::memory_order_relaxed), std::memory_order_relaxed);
                cloned->routeMask.store(strip->routeMask.load(std::memory_order_relaxed), std::memory_order_relaxed);
                cloned->smoothedGain = strip->smoothedGain;
                cloned->smoothedGainInitialized = strip->smoothedGainInitialized;
                cloned->fxGraph = createStripGraphLocked(graphId, sr);
                strip = std::move(cloned);
            }
        }
        publishTopology(std::move(nextTopo));
    }

    void MixerEngine::renderBlock(int numFrames)
    {
        if (numFrames <= 0)
        {
            return;
        }
        renderBlockImpl(numFrames, activeSampleRate_.load(std::memory_order_relaxed));
    }

    void MixerEngine::renderBlockFromAsioClock(int numFrames, double sampleRate)
    {
        if (numFrames <= 0)
        {
            return;
        }
        const double sr = sampleRate > 0.0 ? sampleRate : activeSampleRate_.load(std::memory_order_relaxed);
        renderBlockImpl(numFrames, sr);
    }

    void MixerEngine::renderBlockImpl(int numFrames, double sampleRate)
    {
        std::lock_guard<std::mutex> renderLock(renderMutex_);

        // 10-nanosecond atomic snapshot load: zero contention with SetMixerState / getMeters!
        auto topo = loadTopology();
        if (topo == nullptr || topo->buses.empty())
        {
            return;
        }

        const double sr = sampleRate > 0.0 ? sampleRate : (topo->sampleRate > 0.0 ? topo->sampleRate : kMixerSampleRate);
        // ~15 ms exponential smoother eliminates zipper noise and clicks during fader drags / mutes.
        const float smoothAlpha = 1.0f - std::exp(-1.0f / (0.015f * static_cast<float>(sr)));

        const std::size_t nFrames = static_cast<std::size_t>(numFrames);
        if (stripLeft_.size() < nFrames)
        {
            stripLeft_.resize(nFrames, 0.0f);
            stripRight_.resize(nFrames, 0.0f);
        }
        if (busLeft_.size() < topo->buses.size())
        {
            busLeft_.resize(topo->buses.size());
            busRight_.resize(topo->buses.size());
        }
        for (std::size_t b = 0; b < topo->buses.size(); ++b)
        {
            if (busLeft_[b].size() < nFrames)
            {
                busLeft_[b].resize(nFrames, 0.0f);
                busRight_[b].resize(nFrames, 0.0f);
            }
            std::memset(busLeft_[b].data(), 0, sizeof(float) * nFrames);
            std::memset(busRight_[b].data(), 0, sizeof(float) * nFrames);
        }
        if (fxBuffer_.getNumChannels() != 2 || fxBufferCapacity_ < numFrames)
        {
            fxBufferCapacity_ = std::max(kInitialScratchFrames, numFrames);
            fxBuffer_.resize(2, fxBufferCapacity_);
        }
        fxBuffer_.setNumSamplesNoAlloc(numFrames);

        std::shared_ptr<const SpectrumCallback> cb;
        std::shared_ptr<const std::string> tapSourcePtr;
        topoLock_.lock();
        cb = spectrumCallback_;
        tapSourcePtr = spectrumTapSource_;
        topoLock_.unlock();

        const std::string_view tapSource = tapSourcePtr != nullptr ? std::string_view(*tapSourcePtr) : std::string_view{};
        const bool wantExplicitStrip = tapSource.rfind("strip:", 0) == 0;
        const std::string_view wantedStripId = wantExplicitStrip ? tapSource.substr(6) : std::string_view{};
        const bool wantExplicitBus = tapSource.rfind("bus:", 0) == 0;
        const std::string_view wantedBusId = wantExplicitBus ? tapSource.substr(4) : std::string_view{};
        const bool wantAutoTap = tapSource.empty() || tapSource == "auto";

        bool capturedStripTap = false;
        if (cb != nullptr && *cb && spectrumTapLeft_.size() < nFrames)
        {
            spectrumTapLeft_.resize(nFrames, 0.0f);
            spectrumTapRight_.resize(nFrames, 0.0f);
        }

        bool anySolo = false;
        for (const auto &strip : topo->strips)
        {
            if (strip != nullptr && strip->solo.load(std::memory_order_relaxed))
            {
                anySolo = true;
                break;
            }
        }

        for (const auto &strip : topo->strips)
        {
            if (strip == nullptr)
            {
                continue;
            }

            int framesRead = 0;
            bool soundboardActive = false;
            if (strip->sourceKind == audio::proto::v1::audio::MIXER_SOURCE_SOUNDBOARD)
            {
                std::memset(stripLeft_.data(), 0, sizeof(float) * nFrames);
                std::memset(stripRight_.data(), 0, sizeof(float) * nFrames);
                soundboardActive = soundboardPlayer_.hasActiveClips();
                soundboardPlayer_.renderBlock(stripLeft_.data(), stripRight_.data(), numFrames);
            }
            else
            {
                framesRead = strip->inputRing->pop(stripLeft_.data(), stripRight_.data(), numFrames);
            }

            if (strip->mono.load(std::memory_order_relaxed))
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
                fxBuffer_.copyFrom(0, stripLeft_.data(), numFrames);
                fxBuffer_.copyFrom(1, stripRight_.data(), numFrames);
                emptyMidi_.clear();
                strip->fxGraph->process(fxBuffer_, emptyMidi_);
                std::memcpy(stripLeft_.data(), fxBuffer_.getReadPointer(0), sizeof(float) * nFrames);
                std::memcpy(stripRight_.data(), fxBuffer_.getReadPointer(1), sizeof(float) * nFrames);
            }

            const bool isMuted = strip->muted.load(std::memory_order_relaxed);
            const bool isSolo = strip->solo.load(std::memory_order_relaxed);
            const bool audible = !isMuted && (!anySolo || isSolo);
            const float targetGain = audible ? strip->gainLinear.load(std::memory_order_relaxed) : 0.0f;

            if (!strip->smoothedGainInitialized)
            {
                strip->smoothedGain = targetGain;
                strip->smoothedGainInitialized = true;
            }
            float curGain = strip->smoothedGain;

            float peakL = 0.0f;
            float peakR = 0.0f;
            bool anySignal = false;
            for (int i = 0; i < numFrames; ++i)
            {
                curGain += smoothAlpha * (targetGain - curGain);
                const float sl = stripLeft_[static_cast<std::size_t>(i)] * curGain;
                const float srSample = stripRight_[static_cast<std::size_t>(i)] * curGain;
                stripLeft_[static_cast<std::size_t>(i)] = sl;
                stripRight_[static_cast<std::size_t>(i)] = srSample;
                peakL = std::max(peakL, std::fabs(sl));
                peakR = std::max(peakR, std::fabs(srSample));
                if (curGain > 1e-6f)
                {
                    anySignal = true;
                }
            }
            if (std::fabs(curGain - targetGain) < 1e-6f)
            {
                curGain = targetGain;
            }
            strip->smoothedGain = curGain;

            strip->peakLeftDb.store(linearToDb(peakL), std::memory_order_relaxed);
            strip->peakRightDb.store(linearToDb(peakR), std::memory_order_relaxed);
            const bool sharedAsioOpen = (strip->sharedAsioEp != nullptr && strip->sharedAsioEp->isOpen());
            const bool stripActive = (strip->deviceInput != nullptr && strip->deviceInput->isOpen()) ||
                                     sharedAsioOpen ||
                                     (strip->appCapture != nullptr && strip->appCapture->isRunning()) ||
                                     soundboardActive ||
                                     framesRead > 0;
            strip->active.store(stripActive, std::memory_order_relaxed);

            // Capture post-FX strip audio when this strip is selected as the spectrum tap,
            // or in "auto" mode for the primary hardware mic strip (even if not routed to A1).
            if (cb != nullptr && *cb && !capturedStripTap)
            {
                const bool matchesExplicit = wantExplicitStrip && strip->id == wantedStripId;
                const bool matchesAutoMic = wantAutoTap &&
                                            strip->sourceKind == audio::proto::v1::audio::MIXER_SOURCE_DEVICE &&
                                            !strip->deviceName.empty();
                if (matchesExplicit || matchesAutoMic)
                {
                    std::memcpy(spectrumTapLeft_.data(), stripLeft_.data(), sizeof(float) * nFrames);
                    std::memcpy(spectrumTapRight_.data(), stripRight_.data(), sizeof(float) * nFrames);
                    capturedStripTap = true;
                }
            }

            if (!anySignal && targetGain == 0.0f)
            {
                continue;
            }

            const uint32_t mask = strip->routeMask.load(std::memory_order_relaxed);
            for (std::size_t b = 0; b < topo->buses.size() && b < 32; ++b)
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

        for (std::size_t b = 0; b < topo->buses.size(); ++b)
        {
            const auto &bus = topo->buses[b];
            if (bus == nullptr)
            {
                continue;
            }
            const bool isMuted = bus->muted.load(std::memory_order_relaxed);
            const float targetBusGain = isMuted ? 0.0f : bus->gainLinear.load(std::memory_order_relaxed);

            if (!bus->smoothedGainInitialized)
            {
                bus->smoothedGain = targetBusGain;
                bus->smoothedGainInitialized = true;
            }
            float curBusGain = bus->smoothedGain;

            float peakL = 0.0f;
            float peakR = 0.0f;
            for (int i = 0; i < numFrames; ++i)
            {
                curBusGain += smoothAlpha * (targetBusGain - curBusGain);
                const float l = softLimit(busLeft_[b][static_cast<std::size_t>(i)] * curBusGain);
                const float r = softLimit(busRight_[b][static_cast<std::size_t>(i)] * curBusGain);
                busLeft_[b][static_cast<std::size_t>(i)] = l;
                busRight_[b][static_cast<std::size_t>(i)] = r;
                peakL = std::max(peakL, std::fabs(l));
                peakR = std::max(peakR, std::fabs(r));
            }
            if (std::fabs(curBusGain - targetBusGain) < 1e-6f)
            {
                curBusGain = targetBusGain;
            }
            bus->smoothedGain = curBusGain;

            bus->peakLeftDb.store(linearToDb(peakL), std::memory_order_relaxed);
            bus->peakRightDb.store(linearToDb(peakR), std::memory_order_relaxed);
            const bool sharedAsioOpen = (bus->sharedAsioEp != nullptr && bus->sharedAsioEp->isOpen());
            const bool busActive = (bus->deviceOutput != nullptr && bus->deviceOutput->isOpen()) ||
                                   sharedAsioOpen;
            bus->active.store(busActive, std::memory_order_relaxed);

            const double outRate = (bus->deviceOutput != nullptr)
                                       ? bus->deviceOutput->actualSampleRate()
                                       : (sharedAsioOpen ? bus->sharedAsioEp->actualSampleRate() : sr);
            bus->outputRing->pushResampled(busLeft_[b].data(), busRight_[b].data(), numFrames, sr, outRate);
        }

        if (cb != nullptr && *cb)
        {
            if (capturedStripTap)
            {
                (*cb)(spectrumTapLeft_.data(), spectrumTapRight_.data(), numFrames);
            }
            else
            {
                std::size_t tapIdx = 0;
                bool found = false;
                if (wantExplicitBus)
                {
                    for (std::size_t b = 0; b < topo->buses.size(); ++b)
                    {
                        if (topo->buses[b] != nullptr && topo->buses[b]->id == wantedBusId)
                        {
                            tapIdx = b;
                            found = true;
                            break;
                        }
                    }
                }
                if (!found)
                {
                    // Auto bus fallback prefers B1 (Mic Out) then A1 (Monitor).
                    for (std::size_t b = 0; b < topo->buses.size(); ++b)
                    {
                        if (topo->buses[b] != nullptr && topo->buses[b]->id == "B1")
                        {
                            tapIdx = b;
                            found = true;
                            break;
                        }
                    }
                }
                if (!found)
                {
                    for (std::size_t b = 0; b < topo->buses.size(); ++b)
                    {
                        if (topo->buses[b] != nullptr && topo->buses[b]->id == "A1")
                        {
                            tapIdx = b;
                            break;
                        }
                    }
                }
                (*cb)(busLeft_[tapIdx].data(), busRight_[tapIdx].data(), numFrames);
            }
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
        std::vector<std::shared_ptr<SharedAsioDuplexEndpoint>> endpointsToClose;
        std::shared_ptr<const MixerTopology> prevTopo;
        {
            std::unique_lock<std::mutex> lock(configMutex_);
            enabled_ = false;
            masterAsioClockKey_.clear();
            prevTopo = loadTopology();
            publishTopology(std::make_shared<MixerTopology>());

            for (auto &[_, ep] : sharedAsioEndpoints_)
            {
                if (ep != nullptr)
                {
                    ep->setRenderClockCallback({});
                    ep->setAttachments({}, {});
                    endpointsToClose.push_back(std::move(ep));
                }
            }
            sharedAsioEndpoints_.clear();
        }

        for (auto &ep : endpointsToClose)
        {
            if (ep != nullptr)
            {
                ep->close();
            }
        }

        // Wait for any in-flight renderBlockImpl to finish before closing strip/bus resources.
        {
            std::lock_guard<std::mutex> renderLock(renderMutex_);
            if (prevTopo != nullptr)
            {
                for (const auto &strip : prevTopo->strips)
                {
                    if (strip != nullptr)
                    {
                        if (strip->deviceInput != nullptr)
                        {
                            strip->deviceInput->close();
                        }
                        if (strip->appCapture != nullptr)
                        {
                            strip->appCapture->stop();
                        }
                        if (strip->fxGraph != nullptr)
                        {
                            strip->fxGraph->release();
                        }
                    }
                }
                for (const auto &bus : prevTopo->buses)
                {
                    if (bus != nullptr && bus->deviceOutput != nullptr)
                    {
                        bus->deviceOutput->close();
                    }
                }
            }
        }
    }

    bool MixerEngine::pushTestInput(std::string_view stripId, const float *left, const float *right, int numFrames)
    {
        auto topo = loadTopology();
        if (topo == nullptr)
        {
            return false;
        }
        for (const auto &strip : topo->strips)
        {
            if (strip != nullptr && strip->id == stripId)
            {
                strip->inputRing->pushResampled(left, right, numFrames, kMixerSampleRate, kMixerSampleRate);
                return true;
            }
        }
        return false;
    }

    int MixerEngine::popTestBusOutput(std::string_view busId, float *left, float *right, int numFrames)
    {
        auto topo = loadTopology();
        if (topo == nullptr)
        {
            return 0;
        }
        for (const auto &bus : topo->buses)
        {
            if (bus != nullptr && bus->id == busId)
            {
                return bus->outputRing->pop(left, right, numFrames);
            }
        }
        return 0;
    }
} // namespace ducks::native
