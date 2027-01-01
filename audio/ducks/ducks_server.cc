#include "ducks_server.h"

#include <chrono>
#include <thread>

#include "spdlog/spdlog.h"

#include "grpc_spectrum_analyser_streamer.h"
#include "plugin_window.h"

namespace ducks
{
    DucksServiceImpl::DucksServiceImpl() = default;

    void DucksServiceImpl::setDucks(std::shared_ptr<Ducks> d)
    {
        this->duck = std::move(d);
    }

    std::string DucksServiceImpl::resolveMidiDeviceId(const audio::proto::v1::audio::MidiDevice &device)
    {
        return device.identifier().empty() ? device.name() : device.identifier();
    }

    grpc::Status DucksServiceImpl::Start([[maybe_unused]] grpc::ServerContext *context,
                                         const audio::proto::v1::audio::StartRequest *request,
                                         audio::proto::v1::audio::StartResponse *response)
    {
        if (duck == nullptr)
        {
            return grpc::Status(grpc::FAILED_PRECONDITION, "Audio engine is not initialized");
        }

        const auto error = duck->Start(request->needed().inputs(), request->needed().outputs());
        if (!error.empty())
        {
            response->mutable_error()->set_reason(error);
            return grpc::Status(grpc::INTERNAL, error);
        }
        return grpc::Status::OK;
    }

    void DucksServiceImpl::populateDevice(const ducks::Device &device,
                                          audio::proto::v1::audio::Device *out,
                                          audio::proto::v1::audio::Device::IO io,
                                          std::string_view type) const
    {
        out->set_name(device.name.toStdString());
        out->set_defaultbuffersize(device.defaultBufferSize);
        out->set_type(type.data(), type.size());
        out->set_io(io);

        for (const auto &n : device.inputChannelNames)
        {
            out->add_inputchannelnames(n.toStdString());
        }
        for (const auto &n : device.outputChannelNames)
        {
            out->add_outputchannelnames(n.toStdString());
        }
        for (double n : device.availableSampleRate)
        {
            out->add_samplerates(n);
        }
        for (int n : device.availableBufferSizes)
        {
            out->add_buffersizes(n);
        }
    }

    void DucksServiceImpl::generateAudioDeviceForType(
        const audio::proto::v1::audio::ListAudioDevicesRequest *request,
        audio::proto::v1::audio::ListAudioDevicesResponse *response,
        const std::vector<ducks::Device> &devices,
        audio::proto::v1::audio::Device::IO io,
        std::string_view type) const
    {
        for (const auto &d : devices)
        {
            if (request->has_filter() && !request->filter().name().empty() &&
                d.name.toStdString() != request->filter().name())
            {
                continue;
            }
            populateDevice(d, response->add_devices(), io, type);
        }
    }

    bool DucksServiceImpl::shouldSkipType(const audio::proto::v1::audio::ListAudioDevicesRequest *request,
                                          const ducks::DeviceType &type) const
    {
        if (!request->has_filter())
        {
            return false;
        }
        return !request->filter().type().empty() && type.name.toStdString() != request->filter().type();
    }

    grpc::Status DucksServiceImpl::ListAudioDevices([[maybe_unused]] grpc::ServerContext *context,
                                                    const audio::proto::v1::audio::ListAudioDevicesRequest *request,
                                                    audio::proto::v1::audio::ListAudioDevicesResponse *response)
    {
        if (duck == nullptr)
        {
            return grpc::Status(grpc::FAILED_PRECONDITION, "Audio engine is not initialized");
        }

        const std::string typeFilter = request->has_filter() ? request->filter().type() : std::string{};
        const auto devices = duck->ListAudioDevices(typeFilter);
        for (const auto &type : devices)
        {
            if (shouldSkipType(request, type))
            {
                spdlog::debug("skipping type {0}", type.name.toStdString());
                continue;
            }

            const bool both = request->has_filter() &&
                              request->filter().io() == audio::proto::v1::audio::AudioDeviceFilter::UNIMPLEMENTED;

            if (!request->has_filter() || both ||
                request->filter().io() == audio::proto::v1::audio::AudioDeviceFilter::OUTPUT)
            {
                generateAudioDeviceForType(request, response, type.outputs,
                                           audio::proto::v1::audio::Device::OUTPUT,
                                           type.name.toStdString());
            }

            if (!request->has_filter() || both ||
                request->filter().io() == audio::proto::v1::audio::AudioDeviceFilter::INPUT)
            {
                generateAudioDeviceForType(request, response, type.inputs,
                                           audio::proto::v1::audio::Device::INPUT,
                                           type.name.toStdString());
            }
        }
        return grpc::Status::OK;
    }

    grpc::Status DucksServiceImpl::ListPlugins([[maybe_unused]] grpc::ServerContext *context,
                                               const audio::proto::v1::audio::ListPluginsRequest *request,
                                               audio::proto::v1::audio::ListPluginsResponse *response)
    {
        if (duck == nullptr)
        {
            return grpc::Status(grpc::FAILED_PRECONDITION, "Audio engine is not initialized");
        }

        const bool forceRescan = request != nullptr && request->forcerescan();
        const auto plugins = duck->getPluginListCopy(forceRescan);
        for (const auto &plugin : plugins)
        {
            populatePlugin(response->add_plugins(), plugin);
        }
        return grpc::Status::OK;
    }

    void DucksServiceImpl::populatePlugin(audio::proto::v1::audio::Plugin *p, const juce::PluginDescription &pd) const
    {
        p->set_name(pd.name.toStdString());
        p->set_descriptivename(pd.descriptiveName.toStdString());
        p->set_pluginformatname(pd.pluginFormatName.toStdString());
        p->set_category(pd.category.toStdString());
        p->set_manufacturername(pd.manufacturerName.toStdString());
        p->set_version(pd.version.toStdString());
        p->set_fileoridentifier(pd.fileOrIdentifier.toStdString());
        p->set_id(pd.uniqueId);
        p->set_isinstrument(pd.isInstrument);
        p->set_numinputchannels(pd.numInputChannels);
        p->set_numoutputchannels(pd.numOutputChannels);
        p->set_hassharedcontainer(pd.hasSharedContainer);
    }

    grpc::Status DucksServiceImpl::DescribePlugin([[maybe_unused]] grpc::ServerContext *context,
                                                  const audio::proto::v1::audio::DescribePluginRequest *request,
                                                  audio::proto::v1::audio::DescribePluginResponse *response)
    {
        if (duck == nullptr)
        {
            return grpc::Status(grpc::FAILED_PRECONDITION, "Audio engine is not initialized");
        }

        const auto name = request->name();
        if (name.empty())
        {
            return grpc::Status(grpc::INVALID_ARGUMENT, "Plugin name must not be empty");
        }

        const auto plugin = duck->getPlugin(name);
        if (!plugin)
        {
            return grpc::Status(grpc::NOT_FOUND, "Plugin not found: " + name);
        }

        auto instance = duck->getPluginInstance(name, 48000, 1024);
        if (instance == nullptr)
        {
            return grpc::Status(grpc::INTERNAL, "Failed to instantiate plugin: " + name);
        }

        auto *pluginToAdd = response->mutable_plugin();
        pluginToAdd->set_acceptsmidi(instance->acceptsMidi());
        pluginToAdd->set_producesmidi(instance->producesMidi());
        populatePlugin(pluginToAdd, *plugin);

        for (auto *in : instance->getParameters())
        {
            if (in == nullptr)
            {
                continue;
            }
            auto *paramToAdd = pluginToAdd->add_parameters();
            paramToAdd->set_name(in->getName(ducks::Ducks::kaudioProcessorMaximumStringLength).toStdString());
            paramToAdd->set_defaultvalue(in->getDefaultValue());
            paramToAdd->set_label(in->getLabel().toStdString());
            paramToAdd->set_numsteps(in->getNumSteps());
            paramToAdd->set_isdiscrete(in->isDiscrete());
            paramToAdd->set_isboolean(in->isBoolean());
            paramToAdd->set_isorientationinverted(in->isOrientationInverted());
            paramToAdd->set_isautomatable(in->isAutomatable());
            paramToAdd->set_ismetaparameter(in->isMetaParameter());
        }
        return grpc::Status::OK;
    }

    grpc::Status DucksServiceImpl::SetAudioDevice([[maybe_unused]] grpc::ServerContext *context,
                                                  const audio::proto::v1::audio::SetAudioDeviceRequest *request,
                                                  audio::proto::v1::audio::SetAudioDeviceResponse *response)
    {
        if (duck == nullptr)
        {
            return grpc::Status(grpc::FAILED_PRECONDITION, "Audio engine is not initialized");
        }

        const auto type = !request->input().type().empty() ? request->input().type() : request->output().type();
        const auto input = request->input().name();
        const auto output = request->output().name();
        if (type.empty())
        {
            return grpc::Status(grpc::INVALID_ARGUMENT, "Audio device type must not be empty");
        }

        const auto error = duck->setAudioDevice(type, input, output);
        if (!error.empty())
        {
            response->mutable_error()->set_reason(error);
            return grpc::Status(grpc::INTERNAL, error);
        }
        return grpc::Status::OK;
    }

    grpc::Status DucksServiceImpl::CurrentAudioDevice([[maybe_unused]] grpc::ServerContext *context,
                                                      [[maybe_unused]] const audio::proto::v1::audio::CurrentAudioDeviceRequest *request,
                                                      audio::proto::v1::audio::CurrentAudioDeviceResponse *response)
    {
        if (duck == nullptr)
        {
            return grpc::Status(grpc::FAILED_PRECONDITION, "Audio engine is not initialized");
        }

        const auto device = duck->CurrentAudioDeviceInfo();
        if (!device)
        {
            return grpc::Status(grpc::FAILED_PRECONDITION, "No audio device is currently selected");
        }

        auto *deviceToAdd = response->mutable_device();
        deviceToAdd->set_type(device->type);
        deviceToAdd->set_name(device->name);
        deviceToAdd->set_inputdevicename(device->inputDeviceName);
        deviceToAdd->set_outputdevicename(device->outputDeviceName);
        deviceToAdd->set_samplerate(static_cast<int32_t>(device->sampleRate));
        deviceToAdd->set_buffersize(device->bufferSize);

        for (double sr : device->sampleRates)
        {
            deviceToAdd->add_samplerates(sr);
        }
        for (int bs : device->bufferSizes)
        {
            deviceToAdd->add_buffersizes(bs);
        }
        for (const auto &ch : device->inputChannelNames)
        {
            deviceToAdd->add_inputchannelnames(ch);
        }
        for (const auto &ch : device->outputChannelNames)
        {
            deviceToAdd->add_outputchannelnames(ch);
        }
        return grpc::Status::OK;
    }

    grpc::Status DucksServiceImpl::CreateGraph([[maybe_unused]] grpc::ServerContext *context,
                                               const audio::proto::v1::audio::CreateGraphRequest *request,
                                               audio::proto::v1::audio::CreateGraphResponse *response)
    {
        if (duck == nullptr)
        {
            return grpc::Status(grpc::FAILED_PRECONDITION, "Audio engine is not initialized");
        }
        if (request->graph().id().empty())
        {
            return grpc::Status(grpc::INVALID_ARGUMENT, "Graph ID must not be empty");
        }
        if (!duck->CreateGraph(request->graph()))
        {
            return grpc::Status(grpc::INTERNAL, "Failed to create graph");
        }
        response->mutable_graph()->CopyFrom(request->graph());
        return grpc::Status::OK;
    }

    grpc::Status DucksServiceImpl::ListMidiDevices([[maybe_unused]] grpc::ServerContext *context,
                                                   [[maybe_unused]] const audio::proto::v1::audio::ListMidiDevicesRequest *request,
                                                   audio::proto::v1::audio::ListMidiDevicesResponse *response)
    {
        if (duck == nullptr)
        {
            return grpc::Status(grpc::FAILED_PRECONDITION, "Audio engine is not initialized");
        }

        const auto devices = duck->listMidiDevices();
        for (const auto &device : devices)
        {
            auto *deviceToAdd = response->add_mididevices();
            deviceToAdd->set_identifier(device.identifier.toStdString());
            deviceToAdd->set_name(device.name.toStdString());
        }
        return grpc::Status::OK;
    }

    grpc::Status DucksServiceImpl::SetPluginParameter([[maybe_unused]] grpc::ServerContext *context,
                                                      const audio::proto::v1::audio::SetPluginParameterRequest *request,
                                                      [[maybe_unused]] audio::proto::v1::audio::SetPluginParameterResponse *response)
    {
        if (duck == nullptr)
        {
            return grpc::Status(grpc::FAILED_PRECONDITION, "Audio engine is not initialized");
        }
        if (request->nodeid().empty() || request->parameter().name().empty())
        {
            return grpc::Status(grpc::INVALID_ARGUMENT, "Node ID and parameter name must not be empty");
        }
        if (!duck->setNodeParam(request->nodeid(), request->parameter().name(), request->parameter().value()))
        {
            return grpc::Status(grpc::NOT_FOUND, "Node or parameter not found");
        }
        return grpc::Status::OK;
    }

    grpc::Status DucksServiceImpl::AddMidiDevice([[maybe_unused]] grpc::ServerContext *context,
                                                 const audio::proto::v1::audio::AddMidiDeviceRequest *request,
                                                 [[maybe_unused]] audio::proto::v1::audio::AddMidiDeviceResponse *response)
    {
        if (duck == nullptr)
        {
            return grpc::Status(grpc::FAILED_PRECONDITION, "Audio engine is not initialized");
        }
        const auto deviceId = resolveMidiDeviceId(request->mididevice());
        if (deviceId.empty())
        {
            return grpc::Status(grpc::INVALID_ARGUMENT, "MIDI device identifier or name must not be empty");
        }
        duck->addMidiDevice(deviceId);
        return grpc::Status::OK;
    }

    grpc::Status DucksServiceImpl::ToggleMidiDevice([[maybe_unused]] grpc::ServerContext *context,
                                                    const audio::proto::v1::audio::ToggleMidiDeviceRequest *request,
                                                    [[maybe_unused]] audio::proto::v1::audio::ToggleMidiDeviceResponse *response)
    {
        if (duck == nullptr)
        {
            return grpc::Status(grpc::FAILED_PRECONDITION, "Audio engine is not initialized");
        }
        const auto deviceId = resolveMidiDeviceId(request->mididevice());
        if (deviceId.empty())
        {
            return grpc::Status(grpc::INVALID_ARGUMENT, "MIDI device identifier or name must not be empty");
        }
        duck->ToggleMidiDevice(deviceId, request->isenabled());
        return grpc::Status::OK;
    }

    grpc::Status DucksServiceImpl::StreamMidiEvents(
        [[maybe_unused]] grpc::ServerContext *context,
        [[maybe_unused]] const audio::proto::v1::audio::StreamMidiEventsRequest *request,
        [[maybe_unused]] grpc::ServerWriter<audio::proto::v1::audio::MidiEventResponse> *writer)
    {
        return grpc::Status(grpc::StatusCode::UNIMPLEMENTED,
                            "Native MIDI streaming is available in Native Ducks Engine");
    }

    grpc::Status DucksServiceImpl::ListGraphs([[maybe_unused]] grpc::ServerContext *context,
                                              [[maybe_unused]] const audio::proto::v1::audio::ListGraphsRequest *request,
                                              audio::proto::v1::audio::ListGraphsResponse *response)
    {
        if (duck == nullptr)
        {
            return grpc::Status(grpc::FAILED_PRECONDITION, "Audio engine is not initialized");
        }
        for (const auto &kv : duck->ListGraphs())
        {
            response->add_graphs()->CopyFrom(kv.second);
        }
        return grpc::Status::OK;
    }

    grpc::Status DucksServiceImpl::EnableGraph([[maybe_unused]] grpc::ServerContext *context,
                                               const audio::proto::v1::audio::EnableGraphRequest *request,
                                               [[maybe_unused]] audio::proto::v1::audio::EnableGraphResponse *response)
    {
        if (duck == nullptr)
        {
            return grpc::Status(grpc::FAILED_PRECONDITION, "Audio engine is not initialized");
        }
        if (request->graph().id().empty())
        {
            return grpc::Status(grpc::INVALID_ARGUMENT, "Graph ID must not be empty");
        }
        std::string error;
        if (!duck->EnableGraph(request->graph().id(), &error))
        {
            return grpc::Status(grpc::NOT_FOUND, error.empty() ? "Failed to enable graph" : error);
        }
        return grpc::Status::OK;
    }

    grpc::Status DucksServiceImpl::SpectrumAnalyser(
        grpc::ServerContext *context,
        [[maybe_unused]] const audio::proto::v1::audio::SpectrumAnalyserRequest *request,
        grpc::ServerWriter<audio::proto::v1::audio::SpectrumAnalyserResponse> *writer)
    {
        if (duck == nullptr)
        {
            return grpc::Status(grpc::FAILED_PRECONDITION, "Audio engine is not initialized");
        }

        auto slicer = duck->getSlicer();
        if (slicer == nullptr)
        {
            spdlog::error("No spectrum analyser slicer available");
            return grpc::Status(grpc::FAILED_PRECONDITION, "No spectrum analyser is active");
        }

        slicer->addStreamer(std::make_unique<GrpcSpectrumAnalyserStreamer>(writer));

        while (!context->IsCancelled())
        {
            std::this_thread::sleep_for(std::chrono::milliseconds(100));
        }
        slicer->removeAllStreamers();
        return grpc::Status::OK;
    }

    grpc::Status DucksServiceImpl::EditPlugin(
        grpc::ServerContext *context,
        const audio::proto::v1::audio::EditPluginRequest *request,
        grpc::ServerWriter<audio::proto::v1::audio::EditPluginResponse> *writer)
    {
        if (duck == nullptr)
        {
            return grpc::Status(grpc::FAILED_PRECONDITION, "Audio engine is not initialized");
        }
        if (request->nodeid().empty())
        {
            return grpc::Status(grpc::INVALID_ARGUMENT, "Node ID must not be empty");
        }

        auto session = std::make_shared<EditSession>();
        std::string error;
        if (!duck->launchPluginEditor(request->nodeid(), request->position(), session, &error))
        {
            return grpc::Status(grpc::NOT_FOUND, error.empty() ? "Node not found" : error);
        }

        while (!context->IsCancelled())
        {
            std::queue<audio::proto::v1::audio::EditPluginResponse> localQueue;
            bool shouldExit = false;
            {
                std::unique_lock<std::mutex> lock(session->mutex);
                session->cv.wait_for(lock, std::chrono::milliseconds(100), [&session]() {
                    return !session->pendingUpdates.empty() || session->cancelled || session->closed;
                });
                std::swap(localQueue, session->pendingUpdates);
                if (session->cancelled || (session->closed && localQueue.empty()))
                {
                    shouldExit = true;
                }
            }

            while (!localQueue.empty())
            {
                if (!writer->Write(localQueue.front()))
                {
                    session->cancel();
                    return grpc::Status::OK;
                }
                localQueue.pop();
            }

            if (shouldExit)
            {
                break;
            }
        }

        session->cancel();
        return grpc::Status::OK;
    }

    grpc::Status DucksServiceImpl::GetCurrentGraph([[maybe_unused]] grpc::ServerContext *context,
                                                   [[maybe_unused]] const audio::proto::v1::audio::GetCurrentGraphRequest *request,
                                                   audio::proto::v1::audio::GetCurrentGraphResponse *response)
    {
        if (duck == nullptr)
        {
            return grpc::Status(grpc::FAILED_PRECONDITION, "Audio engine is not initialized");
        }
        if (!duck->GetCurrentGraph(response->mutable_graph()))
        {
            return grpc::Status(grpc::NOT_FOUND, "No graph is currently running");
        }
        return grpc::Status::OK;
    }

    grpc::Status DucksServiceImpl::AddNode([[maybe_unused]] grpc::ServerContext *context,
                                           const audio::proto::v1::audio::AddNodeRequest *request,
                                           [[maybe_unused]] audio::proto::v1::audio::AddNodeResponse *response)
    {
        if (duck == nullptr)
        {
            return grpc::Status(grpc::FAILED_PRECONDITION, "Audio engine is not initialized");
        }
        if (request->graph().id().empty() || request->node().id().empty())
        {
            return grpc::Status(grpc::INVALID_ARGUMENT, "Graph ID and node ID must not be empty");
        }
        std::string error;
        if (!duck->AddNode(request->graph().id(), request->node(), &error))
        {
            return grpc::Status(grpc::NOT_FOUND, error.empty() ? "Failed to add node" : error);
        }
        return grpc::Status::OK;
    }

    grpc::Status DucksServiceImpl::DeleteNode([[maybe_unused]] grpc::ServerContext *context,
                                              const audio::proto::v1::audio::DeleteNodeRequest *request,
                                              [[maybe_unused]] audio::proto::v1::audio::DeleteNodeResponse *response)
    {
        if (duck == nullptr)
        {
            return grpc::Status(grpc::FAILED_PRECONDITION, "Audio engine is not initialized");
        }
        if (request->graph().id().empty() || request->node().id().empty())
        {
            return grpc::Status(grpc::INVALID_ARGUMENT, "Graph ID and node ID must not be empty");
        }
        std::string error;
        if (!duck->DeleteNode(request->graph().id(), request->node(), &error))
        {
            return grpc::Status(grpc::NOT_FOUND, error.empty() ? "Node not found" : error);
        }
        return grpc::Status::OK;
    }

    grpc::Status DucksServiceImpl::AddConnection([[maybe_unused]] grpc::ServerContext *context,
                                                 const audio::proto::v1::audio::AddConnectionRequest *request,
                                                 [[maybe_unused]] audio::proto::v1::audio::AddConnectionResponse *response)
    {
        if (duck == nullptr)
        {
            return grpc::Status(grpc::FAILED_PRECONDITION, "Audio engine is not initialized");
        }
        if (request->graph().id().empty())
        {
            return grpc::Status(grpc::INVALID_ARGUMENT, "Graph ID must not be empty");
        }
        std::string error;
        if (!duck->AddConnection(request->graph().id(), request->connection(), &error))
        {
            return grpc::Status(grpc::FAILED_PRECONDITION, error.empty() ? "Failed to add connection" : error);
        }
        return grpc::Status::OK;
    }

    grpc::Status DucksServiceImpl::DeleteConnection([[maybe_unused]] grpc::ServerContext *context,
                                                    const audio::proto::v1::audio::DeleteConnectionRequest *request,
                                                    [[maybe_unused]] audio::proto::v1::audio::DeleteConnectionResponse *response)
    {
        if (duck == nullptr)
        {
            return grpc::Status(grpc::FAILED_PRECONDITION, "Audio engine is not initialized");
        }
        if (request->graph().id().empty())
        {
            return grpc::Status(grpc::INVALID_ARGUMENT, "Graph ID must not be empty");
        }
        std::string error;
        if (!duck->DeleteConnection(request->graph().id(), request->connection(), &error))
        {
            return grpc::Status(grpc::NOT_FOUND, error.empty() ? "Connection not found" : error);
        }
        return grpc::Status::OK;
    }

    grpc::Status DucksServiceImpl::StopGraph([[maybe_unused]] grpc::ServerContext *context,
                                             [[maybe_unused]] const audio::proto::v1::audio::StopGraphRequest *request,
                                             [[maybe_unused]] audio::proto::v1::audio::StopGraphResponse *response)
    {
        if (duck == nullptr)
        {
            return grpc::Status(grpc::FAILED_PRECONDITION, "Audio engine is not initialized");
        }
        duck->StopGraph();
        return grpc::Status::OK;
    }

    grpc::Status DucksServiceImpl::ListAudioApps(
        [[maybe_unused]] grpc::ServerContext *context,
        [[maybe_unused]] const audio::proto::v1::audio::ListAudioAppsRequest *request,
        audio::proto::v1::audio::ListAudioAppsResponse *response)
    {
        if (duck == nullptr)
        {
            return grpc::Status(grpc::FAILED_PRECONDITION, "Audio engine is not initialized");
        }
        const auto apps = duck->ListAudioApps();
        for (const auto &app : apps)
        {
            auto *out = response->add_apps();
            out->set_pid(app.pid);
            out->set_processname(app.processName);
            out->set_displayname(app.displayName);
            out->set_currentoutputdevice(app.currentOutputDevice);
            out->set_persistedoutputdevice(app.persistedOutputDevice);
        }
        return grpc::Status::OK;
    }

    grpc::Status DucksServiceImpl::SetMixerState(
        [[maybe_unused]] grpc::ServerContext *context,
        const audio::proto::v1::audio::SetMixerStateRequest *request,
        audio::proto::v1::audio::SetMixerStateResponse *response)
    {
        if (duck == nullptr)
        {
            return grpc::Status(grpc::FAILED_PRECONDITION, "Audio engine is not initialized");
        }
        std::string error;
        const bool ok = duck->SetMixerState(request->state(), &error);
        response->mutable_state()->CopyFrom(duck->GetMixerState());
        if (!ok && !error.empty())
        {
            response->mutable_error()->set_reason(error);
        }
        return grpc::Status::OK;
    }

    grpc::Status DucksServiceImpl::GetMixerState(
        [[maybe_unused]] grpc::ServerContext *context,
        [[maybe_unused]] const audio::proto::v1::audio::GetMixerStateRequest *request,
        audio::proto::v1::audio::GetMixerStateResponse *response)
    {
        if (duck == nullptr)
        {
            return grpc::Status(grpc::FAILED_PRECONDITION, "Audio engine is not initialized");
        }
        response->mutable_state()->CopyFrom(duck->GetMixerState());
        return grpc::Status::OK;
    }

    grpc::Status DucksServiceImpl::StreamMixerMeters(
        grpc::ServerContext *context,
        [[maybe_unused]] const audio::proto::v1::audio::StreamMixerMetersRequest *request,
        grpc::ServerWriter<audio::proto::v1::audio::MixerMetersResponse> *writer)
    {
        if (duck == nullptr)
        {
            return grpc::Status(grpc::FAILED_PRECONDITION, "Audio engine is not initialized");
        }
        while (!context->IsCancelled())
        {
            const auto meters = duck->GetMixerMeters();
            if (!writer->Write(meters))
            {
                break;
            }
            std::this_thread::sleep_for(std::chrono::milliseconds(40));
        }
        return grpc::Status::OK;
    }

    grpc::Status DucksServiceImpl::GetNodeMeters(
        [[maybe_unused]] grpc::ServerContext *context,
        const audio::proto::v1::audio::GetNodeMetersRequest *request,
        audio::proto::v1::audio::NodeMetersResponse *response)
    {
        if (duck == nullptr)
        {
            return grpc::Status(grpc::FAILED_PRECONDITION, "Audio engine is not initialized");
        }
        response->CopyFrom(duck->GetNodeMeters(request->graphid()));
        return grpc::Status::OK;
    }

    grpc::Status DucksServiceImpl::MicCheckControl(
        [[maybe_unused]] grpc::ServerContext *context,
        const audio::proto::v1::audio::MicCheckRequest *request,
        audio::proto::v1::audio::MicCheckResponse *response)
    {
        if (duck == nullptr)
        {
            return grpc::Status(grpc::FAILED_PRECONDITION, "Audio engine is not initialized");
        }
        response->CopyFrom(duck->MicCheckControl(request->action()));
        return grpc::Status::OK;
    }

    grpc::Status DucksServiceImpl::PlaySoundboardClip(
        [[maybe_unused]] grpc::ServerContext *context,
        const audio::proto::v1::audio::PlaySoundboardClipRequest *request,
        audio::proto::v1::audio::PlaySoundboardClipResponse *response)
    {
        if (duck == nullptr)
        {
            return grpc::Status(grpc::FAILED_PRECONDITION, "Audio engine is not initialized");
        }
        std::string error;
        const bool ok = duck->PlaySoundboardClip(request->clipid(), request->filepath(), request->volume(), &error);
        if (!ok && !error.empty())
        {
            response->mutable_error()->set_reason(error);
        }
        return grpc::Status::OK;
    }

    grpc::Status DucksServiceImpl::StopSoundboardClips(
        [[maybe_unused]] grpc::ServerContext *context,
        const audio::proto::v1::audio::StopSoundboardClipsRequest *request,
        [[maybe_unused]] audio::proto::v1::audio::StopSoundboardClipsResponse *response)
    {
        if (duck == nullptr)
        {
            return grpc::Status(grpc::FAILED_PRECONDITION, "Audio engine is not initialized");
        }
        duck->StopSoundboardClips(request->clipid());
        return grpc::Status::OK;
    }

    grpc::Status DucksServiceImpl::RouteAppToDevice(
        [[maybe_unused]] grpc::ServerContext *context,
        const audio::proto::v1::audio::RouteAppToDeviceRequest *request,
        audio::proto::v1::audio::RouteAppToDeviceResponse *response)
    {
        if (duck == nullptr)
        {
            return grpc::Status(grpc::FAILED_PRECONDITION, "Audio engine is not initialized");
        }
        const auto result = duck->RouteAppToDevice(request->pid(), request->devicename());
        response->set_applied(result.applied);
        response->set_message(result.message);
        return grpc::Status::OK;
    }

    namespace
    {
        void fillSystemDefaultsProto(const SystemDefaultAudioDevices &defaults,
                                     audio::proto::v1::audio::SystemDefaultAudioDevicesResponse *response)
        {
            response->set_defaultplayback(defaults.defaultPlayback);
            response->set_defaultcommsplayback(defaults.defaultCommsPlayback);
            response->set_defaultrecording(defaults.defaultRecording);
            response->set_defaultcommsrecording(defaults.defaultCommsRecording);
            response->set_supported(defaults.supported);
        }

        bool mapSystemDefaultRole(audio::proto::v1::audio::SystemDefaultAudioRole protoRole,
                                  SystemDefaultRole *outRole)
        {
            switch (protoRole)
            {
            case audio::proto::v1::audio::SYSTEM_DEFAULT_PLAYBACK:
                *outRole = SystemDefaultRole::Playback;
                return true;
            case audio::proto::v1::audio::SYSTEM_DEFAULT_COMMS_PLAYBACK:
                *outRole = SystemDefaultRole::CommsPlayback;
                return true;
            case audio::proto::v1::audio::SYSTEM_DEFAULT_RECORDING:
                *outRole = SystemDefaultRole::Recording;
                return true;
            case audio::proto::v1::audio::SYSTEM_DEFAULT_COMMS_RECORDING:
                *outRole = SystemDefaultRole::CommsRecording;
                return true;
            default:
                return false;
            }
        }
    } // namespace

    grpc::Status DucksServiceImpl::GetSystemDefaultAudioDevices(
        [[maybe_unused]] grpc::ServerContext *context,
        [[maybe_unused]] const audio::proto::v1::audio::GetSystemDefaultAudioDevicesRequest *request,
        audio::proto::v1::audio::SystemDefaultAudioDevicesResponse *response)
    {
        if (duck == nullptr)
        {
            return grpc::Status(grpc::FAILED_PRECONDITION, "Audio engine is not initialized");
        }
        fillSystemDefaultsProto(duck->GetSystemDefaultAudioDevices(), response);
        return grpc::Status::OK;
    }

    grpc::Status DucksServiceImpl::SetSystemDefaultAudioDevice(
        [[maybe_unused]] grpc::ServerContext *context,
        const audio::proto::v1::audio::SetSystemDefaultAudioDeviceRequest *request,
        audio::proto::v1::audio::SetSystemDefaultAudioDeviceResponse *response)
    {
        if (duck == nullptr)
        {
            return grpc::Status(grpc::FAILED_PRECONDITION, "Audio engine is not initialized");
        }
        SystemDefaultRole role{};
        if (!mapSystemDefaultRole(request->role(), &role))
        {
            response->set_applied(false);
            response->set_message("Invalid system default audio role.");
            fillSystemDefaultsProto(duck->GetSystemDefaultAudioDevices(), response->mutable_defaults());
            return grpc::Status::OK;
        }
        const auto result = duck->SetSystemDefaultAudioDevice(role, request->devicename());
        response->set_applied(result.applied);
        response->set_message(result.message);
        fillSystemDefaultsProto(duck->GetSystemDefaultAudioDevices(), response->mutable_defaults());
        return grpc::Status::OK;
    }

    grpc::Status DucksServiceImpl::GetVirtualDriverStatus(
        [[maybe_unused]] grpc::ServerContext *context,
        [[maybe_unused]] const audio::proto::v1::audio::GetVirtualDriverStatusRequest *request,
        audio::proto::v1::audio::GetVirtualDriverStatusResponse *response)
    {
        if (duck == nullptr)
        {
            return grpc::Status(grpc::FAILED_PRECONDITION, "Audio engine is not initialized");
        }
        const auto status = duck->GetVirtualDriverStatus();
        response->set_driverinstalled(status.driverInstalled);
        response->set_sharedmemoryprefix(status.sharedMemoryPrefix);
        for (const auto &dev : status.detectedVirtualDevices)
        {
            response->add_detectedvirtualdevices(dev);
        }
        return grpc::Status::OK;
    }
} // namespace ducks
