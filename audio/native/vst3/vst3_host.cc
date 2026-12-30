#include "audio/native/vst3/vst3_host.h"

#include <algorithm>
#include <cmath>
#include <cstring>
#include <mutex>

#include "pluginterfaces/base/funknownimpl.h"
#include "pluginterfaces/gui/iplugview.h"
#include "pluginterfaces/vst/ivstevents.h"
#include "pluginterfaces/vst/vstspeaker.h"
#include "public.sdk/source/common/memorystream.h"
#include "public.sdk/source/vst/hosting/connectionproxy.h"
#include "public.sdk/source/vst/hosting/hostclasses.h"
#include "public.sdk/source/vst/utility/stringconvert.h"
#include "spdlog/spdlog.h"

#include "audio/native/vst3/vst3_state.h"

namespace ducks::native
{
    namespace
    {
        Steinberg::Vst::HostApplication &getHostApplication()
        {
            static Steinberg::IPtr<Steinberg::Vst::HostApplication> app =
                Steinberg::owned(new Steinberg::Vst::HostApplication());
            static std::once_flag once;
            std::call_once(once, [&]() {
                Steinberg::Vst::PluginContextFactory::instance().setPluginContext(app.get());
            });
            return *app;
        }

        [[nodiscard]] std::string convertVstString128(const Steinberg::Vst::String128 &src,
                                                      size_t maxLen = 0)
        {
            std::string utf8 = Steinberg::Vst::StringConvert::convert(src, 128);
            if (maxLen > 0 && utf8.size() > maxLen)
            {
                utf8.resize(maxLen);
            }
            return utf8;
        }
    } // namespace

    class Vst3Processor::ComponentHandlerImpl final
        : public Steinberg::U::Implements<
              Steinberg::U::Directly<Steinberg::Vst::IComponentHandler,
                                     Steinberg::Vst::IComponentHandler2>>
    {
    public:
        explicit ComponentHandlerImpl(Vst3Processor *owner) noexcept : owner_(owner) {}

        void detach() noexcept
        {
            std::lock_guard<std::mutex> lock(ownerMutex_);
            owner_ = nullptr;
        }

        Steinberg::tresult PLUGIN_API beginEdit(Steinberg::Vst::ParamID /*id*/) override
        {
            return Steinberg::kResultOk;
        }

        Steinberg::tresult PLUGIN_API performEdit(Steinberg::Vst::ParamID id,
                                                  Steinberg::Vst::ParamValue valueNormalized) override
        {
            std::lock_guard<std::mutex> lock(ownerMutex_);
            if (owner_ != nullptr)
            {
                owner_->enqueueParameterChange(id, valueNormalized);
            }
            return Steinberg::kResultOk;
        }

        Steinberg::tresult PLUGIN_API endEdit(Steinberg::Vst::ParamID /*id*/) override
        {
            return Steinberg::kResultOk;
        }

        Steinberg::tresult PLUGIN_API restartComponent(Steinberg::int32 flags) override
        {
            std::lock_guard<std::mutex> lock(ownerMutex_);
            if (owner_ != nullptr)
            {
                owner_->onRestartComponent(flags);
            }
            return Steinberg::kResultOk;
        }

        // IComponentHandler2
        Steinberg::tresult PLUGIN_API setDirty(Steinberg::TBool /*state*/) override
        {
            return Steinberg::kResultOk;
        }

        Steinberg::tresult PLUGIN_API requestOpenEditor(Steinberg::FIDString /*name*/) override
        {
            return Steinberg::kResultOk;
        }

        Steinberg::tresult PLUGIN_API startGroupEdit() override
        {
            return Steinberg::kResultOk;
        }

        Steinberg::tresult PLUGIN_API finishGroupEdit() override
        {
            return Steinberg::kResultOk;
        }

    private:
        std::mutex ownerMutex_;
        Vst3Processor *owner_ = nullptr;
    };

    Vst3Processor::Vst3Processor(VST3::Hosting::Module::Ptr module,
                                 const PluginDescription &description)
        : module_(std::move(module)),
          description_(description)
    {
        pendingParams_.reserve(256);
        drainedParams_.reserve(256);
        for (auto &ch : midiCcMap_)
        {
            ch.fill(Steinberg::Vst::kNoParamId);
        }
    }

    Vst3Processor::~Vst3Processor()
    {
        if (componentHandler_)
        {
            componentHandler_->detach();
        }

        stopProcessingAndDeactivate();
        processData_.unprepare();

        if (controller_)
        {
            controller_->setComponentHandler(nullptr);
        }

        midiMapping_.reset();
        audioProcessor_.reset();
        controller_.reset();
        component_.reset();
        provider_.reset();
        componentHandler_.reset();
        // module_ is released last by member destruction.
    }

    std::unique_ptr<Vst3Processor> Vst3Processor::create(
        VST3::Hosting::Module::Ptr module,
        const VST3::Hosting::ClassInfo &classInfo,
        const PluginDescription &description,
        std::string *errorOut)
    {
        if (!module)
        {
            if (errorOut != nullptr)
            {
                *errorOut = "VST3 module is null";
            }
            return nullptr;
        }

        auto &hostApp = getHostApplication();
        module->getFactory().setHostContext(&hostApp);

        auto proc = std::unique_ptr<Vst3Processor>(new Vst3Processor(std::move(module), description));
        proc->provider_ = Steinberg::owned(
            new Steinberg::Vst::PlugProvider(proc->module_->getFactory(), classInfo, true));

        const bool initialized = proc->provider_->initialize();
        proc->component_ = proc->provider_->getComponentPtr();
        proc->controller_ = proc->provider_->getControllerPtr();

        if (!proc->component_)
        {
            if (errorOut != nullptr)
            {
                *errorOut = "Failed to instantiate VST3 component: " + description.name;
            }
            return nullptr;
        }

        if (!initialized)
        {
            spdlog::warn("VST3 PlugProvider::initialize() reported non-fatal connection warning for '{}'",
                         description.name);
        }

        proc->audioProcessor_ = Steinberg::U::cast<Steinberg::Vst::IAudioProcessor>(proc->component_);
        if (!proc->audioProcessor_)
        {
            if (errorOut != nullptr)
            {
                *errorOut = "VST3 component does not implement IAudioProcessor: " + description.name;
            }
            return nullptr;
        }

        proc->isSingleComponent_ =
            Steinberg::FUnknownPtr<Steinberg::Vst::IEditController>(proc->component_).getInterface() != nullptr;

        if (proc->controller_)
        {
            proc->componentHandler_ = Steinberg::owned(new ComponentHandlerImpl(proc.get()));
            proc->controller_->setComponentHandler(proc->componentHandler_.get());
            proc->midiMapping_ = Steinberg::U::cast<Steinberg::Vst::IMidiMapping>(proc->controller_);

            if (!proc->isSingleComponent_)
            {
                Steinberg::MemoryStream syncStream;
                if (proc->component_->getState(&syncStream) == Steinberg::kResultOk &&
                    syncStream.getSize() > 0)
                {
                    syncStream.seek(0, Steinberg::IBStream::kIBSeekSet, nullptr);
                    proc->controller_->setComponentState(&syncStream);
                }
            }
        }

        proc->queryBusConfiguration();
        proc->refreshMidiMappingTable();
        return proc;
    }

    std::string Vst3Processor::getName() const
    {
        return description_.name;
    }

    void Vst3Processor::queryBusConfiguration()
    {
        if (!component_)
        {
            return;
        }

        const Steinberg::int32 inBuses =
            component_->getBusCount(Steinberg::Vst::kAudio, Steinberg::Vst::kInput);
        const Steinberg::int32 outBuses =
            component_->getBusCount(Steinberg::Vst::kAudio, Steinberg::Vst::kOutput);

        if (inBuses > 0)
        {
            Steinberg::Vst::BusInfo info{};
            if (component_->getBusInfo(Steinberg::Vst::kAudio, Steinberg::Vst::kInput, 0, info) ==
                Steinberg::kResultOk)
            {
                numInputChannels_ = std::max(0, static_cast<int>(info.channelCount));
            }
        }
        else
        {
            numInputChannels_ = 0;
        }

        if (outBuses > 0)
        {
            Steinberg::Vst::BusInfo info{};
            if (component_->getBusInfo(Steinberg::Vst::kAudio, Steinberg::Vst::kOutput, 0, info) ==
                Steinberg::kResultOk)
            {
                numOutputChannels_ = std::max(0, static_cast<int>(info.channelCount));
            }
        }
        else
        {
            numOutputChannels_ = 0;
        }

        description_.numInputChannels = numInputChannels_;
        description_.numOutputChannels = numOutputChannels_;

        acceptsMidi_ = component_->getBusCount(Steinberg::Vst::kEvent, Steinberg::Vst::kInput) > 0;
        producesMidi_ = component_->getBusCount(Steinberg::Vst::kEvent, Steinberg::Vst::kOutput) > 0;
    }

    void Vst3Processor::refreshMidiMappingTable()
    {
        hasMidiMapping_ = false;
        for (auto &ch : midiCcMap_)
        {
            ch.fill(Steinberg::Vst::kNoParamId);
        }

        if (!midiMapping_)
        {
            return;
        }

        for (Steinberg::int16 ch = 0; ch < 16; ++ch)
        {
            for (Steinberg::Vst::CtrlNumber ctrl = 0; ctrl < Steinberg::Vst::kCountCtrlNumber; ++ctrl)
            {
                Steinberg::Vst::ParamID pid = Steinberg::Vst::kNoParamId;
                if (midiMapping_->getMidiControllerAssignment(0, ch, ctrl, pid) == Steinberg::kResultTrue &&
                    pid != Steinberg::Vst::kNoParamId)
                {
                    midiCcMap_[static_cast<size_t>(ch)][static_cast<size_t>(ctrl)] = pid;
                    hasMidiMapping_ = true;
                }
            }
        }
    }

    void Vst3Processor::stopProcessingAndDeactivate()
    {
        if (isProcessing_ && audioProcessor_)
        {
            audioProcessor_->setProcessing(false);
            isProcessing_ = false;
        }
        if (isActive_ && component_)
        {
            component_->setActive(false);
            isActive_ = false;
        }
    }

    void Vst3Processor::prepare(double sampleRate, int maxBlockSize)
    {
        if (!component_ || !audioProcessor_)
        {
            return;
        }

        stopProcessingAndDeactivate();

        sampleRate_ = sampleRate > 0.0 ? sampleRate : 48000.0;
        maxBlockSize_ = maxBlockSize > 0 ? maxBlockSize : 512;

        const Steinberg::int32 inBuses =
            component_->getBusCount(Steinberg::Vst::kAudio, Steinberg::Vst::kInput);
        const Steinberg::int32 outBuses =
            component_->getBusCount(Steinberg::Vst::kAudio, Steinberg::Vst::kOutput);

        // Negotiate stereo first on main audio buses, gracefully falling back to mono
        // or the plugin's own preferred speaker arrangements.
        auto negotiateArrangements = [&](Steinberg::Vst::SpeakerArrangement mainArr) -> bool {
            std::vector<Steinberg::Vst::SpeakerArrangement> inArrs(static_cast<size_t>(inBuses),
                                                                   Steinberg::Vst::SpeakerArr::kStereo);
            std::vector<Steinberg::Vst::SpeakerArrangement> outArrs(static_cast<size_t>(outBuses),
                                                                    Steinberg::Vst::SpeakerArr::kStereo);
            for (Steinberg::int32 i = 0; i < inBuses; ++i)
            {
                Steinberg::Vst::SpeakerArrangement cur = mainArr;
                if (i > 0)
                {
                    audioProcessor_->getBusArrangement(Steinberg::Vst::kInput, i, cur);
                }
                inArrs[static_cast<size_t>(i)] = (i == 0) ? mainArr : cur;
            }
            for (Steinberg::int32 i = 0; i < outBuses; ++i)
            {
                Steinberg::Vst::SpeakerArrangement cur = mainArr;
                if (i > 0)
                {
                    audioProcessor_->getBusArrangement(Steinberg::Vst::kOutput, i, cur);
                }
                outArrs[static_cast<size_t>(i)] = (i == 0) ? mainArr : cur;
            }
            return audioProcessor_->setBusArrangements(
                       inBuses > 0 ? inArrs.data() : nullptr, inBuses,
                       outBuses > 0 ? outArrs.data() : nullptr, outBuses) == Steinberg::kResultTrue;
        };

        if (!negotiateArrangements(Steinberg::Vst::SpeakerArr::kStereo))
        {
            if (!negotiateArrangements(Steinberg::Vst::SpeakerArr::kMono))
            {
                spdlog::debug("VST3 '{}' kept its default bus arrangements", description_.name);
            }
        }

        // Activate main audio buses and deactivate aux audio buses.
        for (Steinberg::int32 i = 0; i < inBuses; ++i)
        {
            component_->activateBus(Steinberg::Vst::kAudio, Steinberg::Vst::kInput, i, i == 0);
        }
        for (Steinberg::int32 i = 0; i < outBuses; ++i)
        {
            component_->activateBus(Steinberg::Vst::kAudio, Steinberg::Vst::kOutput, i, i == 0);
        }

        // Activate main event input/output buses if present.
        const Steinberg::int32 eventInBuses =
            component_->getBusCount(Steinberg::Vst::kEvent, Steinberg::Vst::kInput);
        for (Steinberg::int32 i = 0; i < eventInBuses; ++i)
        {
            component_->activateBus(Steinberg::Vst::kEvent, Steinberg::Vst::kInput, i, i == 0);
        }
        const Steinberg::int32 eventOutBuses =
            component_->getBusCount(Steinberg::Vst::kEvent, Steinberg::Vst::kOutput);
        for (Steinberg::int32 i = 0; i < eventOutBuses; ++i)
        {
            component_->activateBus(Steinberg::Vst::kEvent, Steinberg::Vst::kOutput, i, i == 0);
        }

        queryBusConfiguration();

        Steinberg::Vst::ProcessSetup setup{};
        setup.processMode = Steinberg::Vst::kRealtime;
        setup.symbolicSampleSize = Steinberg::Vst::kSample32;
        setup.maxSamplesPerBlock = maxBlockSize_;
        setup.sampleRate = sampleRate_;

        const auto setupRes = audioProcessor_->setupProcessing(setup);
        if (setupRes != Steinberg::kResultOk && setupRes != Steinberg::kNotImplemented)
        {
            spdlog::error("VST3 '{}' setupProcessing failed (result={})", description_.name, setupRes);
        }

        const auto activeRes = component_->setActive(true);
        if (activeRes == Steinberg::kResultOk || activeRes == Steinberg::kNotImplemented)
        {
            isActive_ = true;
        }
        else
        {
            spdlog::error("VST3 '{}' setActive(true) failed (result={})", description_.name, activeRes);
        }

        setLatencySamples(static_cast<int>(audioProcessor_->getLatencySamples()));

        const auto procRes = audioProcessor_->setProcessing(true);
        if (procRes == Steinberg::kResultOk || procRes == Steinberg::kNotImplemented)
        {
            isProcessing_ = true;
        }
        else
        {
            spdlog::warn("VST3 '{}' setProcessing(true) returned {}", description_.name, procRes);
            isProcessing_ = true;
        }

        // Prepare bus pointer arrays without allocating per-channel sample buffers.
        processData_.prepare(*component_, 0, Steinberg::Vst::kSample32);
        zeroChannel_.assign(static_cast<size_t>(maxBlockSize_), 0.0f);
        sinkChannel_.assign(static_cast<size_t>(maxBlockSize_), 0.0f);

        const Steinberg::int32 paramCount = controller_ ? controller_->getParameterCount() : 0;
        inputParamChanges_.setMaxParameters(std::max<Steinberg::int32>(256, paramCount));
        outputParamChanges_.setMaxParameters(256);
        inputEvents_.setMaxSize(256);
        outputEvents_.setMaxSize(256);

        refreshMidiMappingTable();
    }

    void Vst3Processor::release()
    {
        stopProcessingAndDeactivate();
    }

    void Vst3Processor::process(AudioBuffer &audio, MidiBuffer &midi)
    {
        if (!audioProcessor_ || !isProcessing_)
        {
            return;
        }

        const int totalSamples = audio.getNumSamples();
        if (totalSamples <= 0)
        {
            return;
        }

        const int hostChannels = audio.getNumChannels();
        const int blockCap = std::max(1, maxBlockSize_);

        for (int offset = 0; offset < totalSamples; offset += blockCap)
        {
            const int chunkSamples = std::min(blockCap, totalSamples - offset);

            inputParamChanges_.clearQueue();
            outputParamChanges_.clearQueue();
            inputEvents_.clear();
            outputEvents_.clear();

            // Drain queued parameter updates on the first slice (non-blocking).
            if (offset == 0)
            {
                drainedParams_.clear();
                {
                    std::unique_lock<std::mutex> lock(paramQueueMutex_, std::try_to_lock);
                    if (lock.owns_lock() && !pendingParams_.empty())
                    {
                        drainedParams_.swap(pendingParams_);
                    }
                }
                for (const auto &change : drainedParams_)
                {
                    Steinberg::int32 queueIdx = 0;
                    if (auto *q = inputParamChanges_.addParameterData(change.id, queueIdx))
                    {
                        Steinberg::int32 ptIdx = 0;
                        q->addPoint(0, change.value, ptIdx);
                    }
                }
            }

            // Convert incoming MIDI events within this slice to VST3 EventList / ParameterChanges.
            for (const auto &ev : midi)
            {
                if (ev.size <= 0)
                {
                    continue;
                }
                const int relOffset = ev.sampleOffset - offset;
                if (relOffset < 0 || relOffset >= chunkSamples)
                {
                    continue;
                }

                const uint8_t statusByte = ev.data[0];
                const uint8_t status = statusByte & 0xF0u;
                const auto channel = static_cast<Steinberg::int16>(statusByte & 0x0Fu);

                if (status == 0x90u && ev.size >= 3 && (ev.data[2] & 0x7Fu) > 0)
                {
                    Steinberg::Vst::Event vstEv{};
                    vstEv.busIndex = 0;
                    vstEv.sampleOffset = relOffset;
                    vstEv.flags = Steinberg::Vst::Event::kIsLive;
                    vstEv.type = Steinberg::Vst::Event::kNoteOnEvent;
                    vstEv.noteOn.channel = channel;
                    vstEv.noteOn.pitch = static_cast<Steinberg::int16>(ev.data[1] & 0x7Fu);
                    vstEv.noteOn.tuning = 0.0f;
                    vstEv.noteOn.velocity = static_cast<float>(ev.data[2] & 0x7Fu) / 127.0f;
                    vstEv.noteOn.length = 0;
                    vstEv.noteOn.noteId = -1;
                    inputEvents_.addEvent(vstEv);
                }
                else if (status == 0x80u || (status == 0x90u && ev.size >= 3 && (ev.data[2] & 0x7Fu) == 0))
                {
                    Steinberg::Vst::Event vstEv{};
                    vstEv.busIndex = 0;
                    vstEv.sampleOffset = relOffset;
                    vstEv.flags = Steinberg::Vst::Event::kIsLive;
                    vstEv.type = Steinberg::Vst::Event::kNoteOffEvent;
                    vstEv.noteOff.channel = channel;
                    vstEv.noteOff.pitch = static_cast<Steinberg::int16>(ev.data[1] & 0x7Fu);
                    vstEv.noteOff.velocity =
                        (status == 0x80u && ev.size >= 3)
                            ? static_cast<float>(ev.data[2] & 0x7Fu) / 127.0f
                            : 0.0f;
                    vstEv.noteOff.noteId = -1;
                    vstEv.noteOff.tuning = 0.0f;
                    inputEvents_.addEvent(vstEv);
                }
                else if (status == 0xA0u && ev.size >= 3)
                {
                    Steinberg::Vst::Event vstEv{};
                    vstEv.busIndex = 0;
                    vstEv.sampleOffset = relOffset;
                    vstEv.flags = Steinberg::Vst::Event::kIsLive;
                    vstEv.type = Steinberg::Vst::Event::kPolyPressureEvent;
                    vstEv.polyPressure.channel = channel;
                    vstEv.polyPressure.pitch = static_cast<Steinberg::int16>(ev.data[1] & 0x7Fu);
                    vstEv.polyPressure.pressure = static_cast<float>(ev.data[2] & 0x7Fu) / 127.0f;
                    vstEv.polyPressure.noteId = -1;
                    inputEvents_.addEvent(vstEv);
                }
                else if (hasMidiMapping_)
                {
                    Steinberg::Vst::ParamID mappedPid = Steinberg::Vst::kNoParamId;
                    double normalizedVal = 0.0;

                    if (status == 0xB0u && ev.size >= 3)
                    {
                        const uint8_t cc = ev.data[1] & 0x7Fu;
                        mappedPid = midiCcMap_[static_cast<size_t>(channel)][cc];
                        normalizedVal = static_cast<double>(ev.data[2] & 0x7Fu) / 127.0;
                    }
                    else if (status == 0xD0u && ev.size >= 2)
                    {
                        mappedPid = midiCcMap_[static_cast<size_t>(channel)][Steinberg::Vst::kAfterTouch];
                        normalizedVal = static_cast<double>(ev.data[1] & 0x7Fu) / 127.0;
                    }
                    else if (status == 0xE0u && ev.size >= 3)
                    {
                        mappedPid = midiCcMap_[static_cast<size_t>(channel)][Steinberg::Vst::kPitchBend];
                        const int bend14 =
                            ((static_cast<int>(ev.data[2] & 0x7Fu)) << 7) |
                            static_cast<int>(ev.data[1] & 0x7Fu);
                        normalizedVal = static_cast<double>(bend14) / 16383.0;
                    }

                    if (mappedPid != Steinberg::Vst::kNoParamId)
                    {
                        Steinberg::int32 queueIdx = 0;
                        if (auto *q = inputParamChanges_.addParameterData(mappedPid, queueIdx))
                        {
                            Steinberg::int32 ptIdx = 0;
                            q->addPoint(relOffset, normalizedVal, ptIdx);
                        }
                    }
                }
            }

            // Populate ProcessContext.
            std::memset(&processContext_, 0, sizeof(processContext_));
            processContext_.state = Steinberg::Vst::ProcessContext::kPlaying |
                                    Steinberg::Vst::ProcessContext::kContTimeValid |
                                    Steinberg::Vst::ProcessContext::kTempoValid |
                                    Steinberg::Vst::ProcessContext::kTimeSigValid |
                                    Steinberg::Vst::ProcessContext::kProjectTimeMusicValid;
            processContext_.sampleRate = sampleRate_;
            processContext_.projectTimeSamples = continuousTimeSamples_;
            processContext_.continousTimeSamples = continuousTimeSamples_;
            processContext_.tempo = 120.0;
            processContext_.timeSigNumerator = 4;
            processContext_.timeSigDenominator = 4;
            processContext_.projectTimeMusic =
                (static_cast<double>(continuousTimeSamples_) / sampleRate_) *
                (processContext_.tempo / 60.0);

            // Bind input audio buses.
            for (Steinberg::int32 bus = 0; bus < processData_.numInputs; ++bus)
            {
                auto &busBuf = processData_.inputs[bus];
                busBuf.silenceFlags = (bus == 0) ? 0u : Steinberg::Vst::HostProcessData::kAllChannelsSilent;
                for (Steinberg::int32 ch = 0; ch < busBuf.numChannels; ++ch)
                {
                    float *ptr = (bus == 0 && ch < hostChannels)
                                     ? (audio.getWritePointer(ch) + offset)
                                     : zeroChannel_.data();
                    processData_.setChannelBuffer(Steinberg::Vst::kInput, bus, ch, ptr);
                }
            }

            // Bind output audio buses.
            for (Steinberg::int32 bus = 0; bus < processData_.numOutputs; ++bus)
            {
                auto &busBuf = processData_.outputs[bus];
                busBuf.silenceFlags = 0u;
                for (Steinberg::int32 ch = 0; ch < busBuf.numChannels; ++ch)
                {
                    float *ptr = (bus == 0 && ch < hostChannels)
                                     ? (audio.getWritePointer(ch) + offset)
                                     : sinkChannel_.data();
                    processData_.setChannelBuffer(Steinberg::Vst::kOutput, bus, ch, ptr);
                }
            }

            processData_.processMode = Steinberg::Vst::kRealtime;
            processData_.symbolicSampleSize = Steinberg::Vst::kSample32;
            processData_.numSamples = chunkSamples;
            processData_.inputParameterChanges = &inputParamChanges_;
            processData_.outputParameterChanges = &outputParamChanges_;
            processData_.inputEvents = &inputEvents_;
            processData_.outputEvents = &outputEvents_;
            processData_.processContext = &processContext_;

            audioProcessor_->process(processData_);

            // Mirror mono plugin output to second channel when running inside a stereo host buffer.
            if (numOutputChannels_ == 1 && hostChannels >= 2)
            {
                std::memcpy(audio.getWritePointer(1) + offset,
                            audio.getReadPointer(0) + offset,
                            static_cast<size_t>(chunkSamples) * sizeof(float));
            }

            continuousTimeSamples_ += chunkSamples;
        }
    }

    std::vector<PluginParameterInfo> Vst3Processor::getParameters() const
    {
        std::vector<PluginParameterInfo> result;
        if (!controller_)
        {
            return result;
        }

        const Steinberg::int32 count = controller_->getParameterCount();
        result.reserve(static_cast<size_t>(std::max<Steinberg::int32>(0, count)));

        for (Steinberg::int32 i = 0; i < count; ++i)
        {
            Steinberg::Vst::ParameterInfo info{};
            if (controller_->getParameterInfo(i, info) != Steinberg::kResultOk)
            {
                continue;
            }

            PluginParameterInfo param;
            param.name = convertVstString128(info.title, kMaxParameterNameLength);
            param.value = static_cast<float>(controller_->getParamNormalized(info.id));
            param.defaultValue = static_cast<float>(info.defaultNormalizedValue);
            param.label = convertVstString128(info.units);
            param.numSteps = info.stepCount > 0 ? static_cast<int>(info.stepCount + 1) : 0;
            param.isDiscrete = info.stepCount > 0;
            param.isBoolean = info.stepCount == 1;
            param.isAutomatable = (info.flags & Steinberg::Vst::ParameterInfo::kCanAutomate) != 0;
            param.paramId = info.id;
            result.push_back(std::move(param));
        }
        return result;
    }

    bool Vst3Processor::setParameterByName(std::string_view name, float normalizedValue)
    {
        if (!controller_ || name.empty())
        {
            return false;
        }

        const double clamped = static_cast<double>(std::clamp(normalizedValue, 0.0f, 1.0f));
        const Steinberg::int32 count = controller_->getParameterCount();

        Steinberg::Vst::ParamID fallbackId = Steinberg::Vst::kNoParamId;
        for (Steinberg::int32 i = 0; i < count; ++i)
        {
            Steinberg::Vst::ParameterInfo info{};
            if (controller_->getParameterInfo(i, info) != Steinberg::kResultOk)
            {
                continue;
            }

            const std::string title = convertVstString128(info.title, kMaxParameterNameLength);
            if (title == name)
            {
                controller_->setParamNormalized(info.id, clamped);
                enqueueParameterChange(info.id, clamped);
                return true;
            }
            if (fallbackId == Steinberg::Vst::kNoParamId)
            {
                const std::string shortTitle = convertVstString128(info.shortTitle, kMaxParameterNameLength);
                if (shortTitle == name)
                {
                    fallbackId = info.id;
                }
            }
        }

        if (fallbackId != Steinberg::Vst::kNoParamId)
        {
            controller_->setParamNormalized(fallbackId, clamped);
            enqueueParameterChange(fallbackId, clamped);
            return true;
        }
        return false;
    }

    void Vst3Processor::enqueueParameterChange(Steinberg::Vst::ParamID paramId,
                                               double normalizedValue)
    {
        const double clamped = std::clamp(normalizedValue, 0.0, 1.0);
        std::lock_guard<std::mutex> lock(paramQueueMutex_);
        if (pendingParams_.size() < 4096)
        {
            pendingParams_.push_back(QueuedParamChange{paramId, clamped});
        }
    }

    void Vst3Processor::onRestartComponent(Steinberg::int32 flags)
    {
        if ((flags & Steinberg::Vst::kLatencyChanged) != 0 && audioProcessor_)
        {
            setLatencySamples(static_cast<int>(audioProcessor_->getLatencySamples()));
        }
        if ((flags & Steinberg::Vst::kMidiCCAssignmentChanged) != 0)
        {
            refreshMidiMappingTable();
        }
    }

    std::string Vst3Processor::getStateBase64()
    {
        Vst3StateChunks chunks;

        if (component_)
        {
            Steinberg::MemoryStream compStream;
            if (component_->getState(&compStream) == Steinberg::kResultOk && compStream.getSize() > 0)
            {
                const auto *begin = reinterpret_cast<const uint8_t *>(compStream.getData());
                chunks.componentState.assign(begin, begin + static_cast<size_t>(compStream.getSize()));
            }
        }

        if (controller_)
        {
            Steinberg::MemoryStream ctrlStream;
            if (controller_->getState(&ctrlStream) == Steinberg::kResultOk && ctrlStream.getSize() > 0)
            {
                const auto *begin = reinterpret_cast<const uint8_t *>(ctrlStream.getData());
                chunks.controllerState.assign(begin, begin + static_cast<size_t>(ctrlStream.getSize()));
            }
        }

        return encodeVst3StateBase64(chunks);
    }

    bool Vst3Processor::setStateBase64(std::string_view stateBase64)
    {
        auto decoded = decodeVst3StateBase64(stateBase64);
        if (!decoded)
        {
            return false;
        }

        bool applied = false;
        if (component_ && !decoded->componentState.empty())
        {
            Steinberg::MemoryStream compStream(
                decoded->componentState.data(),
                static_cast<Steinberg::TSize>(decoded->componentState.size()));
            const auto res = component_->setState(&compStream);
            applied = (res == Steinberg::kResultOk || res == Steinberg::kNotImplemented);

            if (controller_)
            {
                compStream.seek(0, Steinberg::IBStream::kIBSeekSet, nullptr);
                controller_->setComponentState(&compStream);
            }
        }

        if (controller_ && !decoded->controllerState.empty())
        {
            Steinberg::MemoryStream ctrlStream(
                decoded->controllerState.data(),
                static_cast<Steinberg::TSize>(decoded->controllerState.size()));
            const auto res = controller_->setState(&ctrlStream);
            applied = applied || (res == Steinberg::kResultOk || res == Steinberg::kNotImplemented);
        }

        return applied || (decoded->componentState.empty() && decoded->controllerState.empty());
    }

    bool Vst3Processor::hasEditor() const
    {
        if (!controller_)
        {
            return false;
        }
        Steinberg::IPtr<Steinberg::IPlugView> view =
            Steinberg::owned(controller_->createView(Steinberg::Vst::ViewType::kEditor));
        return view != nullptr;
    }

    void *Vst3Processor::createVst3PlugView()
    {
        if (!controller_)
        {
            return nullptr;
        }
        return static_cast<void *>(controller_->createView(Steinberg::Vst::ViewType::kEditor));
    }
} // namespace ducks::native
