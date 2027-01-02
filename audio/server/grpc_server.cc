#include "audio/server/grpc_server.h"

#include <chrono>
#include <queue>

#include <grpcpp/ext/proto_server_reflection_plugin.h>
#include <grpcpp/health_check_service_interface.h>
#include "spdlog/spdlog.h"

#include "audio/server/grpc_spectrum_analyser_streamer.h"

namespace ducks::native
{
    void NativeServiceImpl::setEngine(std::shared_ptr<NativeEngine> engine)
    {
        engine_ = std::move(engine);
    }

    std::string NativeServiceImpl::resolveMidiDeviceId(const audio::proto::v1::audio::MidiDevice &device)
    {
        return device.identifier().empty() ? device.name() : device.identifier();
    }

    grpc::Status NativeServiceImpl::Start([[maybe_unused]] grpc::ServerContext *context,
                                          const audio::proto::v1::audio::StartRequest *request,
                                          audio::proto::v1::audio::StartResponse *response)
    {
        if (engine_ == nullptr)
        {
            return grpc::Status(grpc::FAILED_PRECONDITION, "Audio engine is not initialized");
        }
        const auto error = engine_->Start(request->needed().inputs(), request->needed().outputs());
        if (!error.empty())
        {
            response->mutable_error()->set_reason(error);
            return grpc::Status(grpc::INTERNAL, error);
        }
        return grpc::Status::OK;
    }

    void NativeServiceImpl::populateDevice(const Device &device,
                                           audio::proto::v1::audio::Device *out,
                                           audio::proto::v1::audio::Device::IO io,
                                           std::string_view type) const
    {
        out->set_name(device.name);
        out->set_defaultbuffersize(device.defaultBufferSize);
        out->set_type(type.data(), type.size());
        out->set_io(io);

        for (const auto &n : device.inputChannelNames)
        {
            out->add_inputchannelnames(n);
        }
        for (const auto &n : device.outputChannelNames)
        {
            out->add_outputchannelnames(n);
        }
        for (double sr : device.availableSampleRates)
        {
            out->add_samplerates(sr);
        }
        for (int bs : device.availableBufferSizes)
        {
            out->add_buffersizes(bs);
        }
    }

    void NativeServiceImpl::generateAudioDeviceForType(
        const audio::proto::v1::audio::ListAudioDevicesRequest *request,
        audio::proto::v1::audio::ListAudioDevicesResponse *response,
        const std::vector<Device> &devices,
        audio::proto::v1::audio::Device::IO io,
        std::string_view type) const
    {
        for (const auto &d : devices)
        {
            if (request->has_filter() && !request->filter().name().empty() &&
                d.name != request->filter().name())
            {
                continue;
            }
            populateDevice(d, response->add_devices(), io, type);
        }
    }

    bool NativeServiceImpl::shouldSkipType(const audio::proto::v1::audio::ListAudioDevicesRequest *request,
                                           const DeviceType &type) const
    {
        if (!request->has_filter())
        {
            return false;
        }
        return !request->filter().type().empty() && type.name != request->filter().type();
    }

    grpc::Status NativeServiceImpl::ListAudioDevices([[maybe_unused]] grpc::ServerContext *context,
                                                     const audio::proto::v1::audio::ListAudioDevicesRequest *request,
                                                     audio::proto::v1::audio::ListAudioDevicesResponse *response)
    {
        if (engine_ == nullptr)
        {
            return grpc::Status(grpc::FAILED_PRECONDITION, "Audio engine is not initialized");
        }
        const std::string typeFilter = request->has_filter() ? request->filter().type() : std::string{};
        const auto devices = engine_->ListAudioDevices(typeFilter);
        for (const auto &type : devices)
        {
            if (shouldSkipType(request, type))
            {
                continue;
            }

            const bool both = request->has_filter() &&
                              request->filter().io() == audio::proto::v1::audio::AudioDeviceFilter::UNIMPLEMENTED;

            if (!request->has_filter() || both ||
                request->filter().io() == audio::proto::v1::audio::AudioDeviceFilter::OUTPUT)
            {
                generateAudioDeviceForType(request, response, type.outputs,
                                           audio::proto::v1::audio::Device::OUTPUT,
                                           type.name);
            }
            if (!request->has_filter() || both ||
                request->filter().io() == audio::proto::v1::audio::AudioDeviceFilter::INPUT)
            {
                generateAudioDeviceForType(request, response, type.inputs,
                                           audio::proto::v1::audio::Device::INPUT,
                                           type.name);
            }
        }
        return grpc::Status::OK;
    }

    grpc::Status NativeServiceImpl::ListPlugins([[maybe_unused]] grpc::ServerContext *context,
                                                const audio::proto::v1::audio::ListPluginsRequest *request,
                                                audio::proto::v1::audio::ListPluginsResponse *response)
    {
        if (engine_ == nullptr)
        {
            return grpc::Status(grpc::FAILED_PRECONDITION, "Audio engine is not initialized");
        }
        const bool forceRescan = request != nullptr && request->forcerescan();
        const auto plugins = engine_->getPluginListCopy(forceRescan);
        for (const auto &plugin : plugins)
        {
            populatePlugin(response->add_plugins(), plugin);
        }
        return grpc::Status::OK;
    }

    void NativeServiceImpl::populatePlugin(audio::proto::v1::audio::Plugin *p,
                                           const PluginDescription &pd) const
    {
        p->set_name(pd.name);
        p->set_descriptivename(pd.descriptiveName);
        p->set_pluginformatname(pd.pluginFormatName);
        p->set_category(pd.category);
        p->set_manufacturername(pd.manufacturerName);
        p->set_version(pd.version);
        p->set_fileoridentifier(pd.fileOrIdentifier);
        p->set_id(pd.uniqueId);
        p->set_isinstrument(pd.isInstrument);
        p->set_numinputchannels(pd.numInputChannels);
        p->set_numoutputchannels(pd.numOutputChannels);
        p->set_hassharedcontainer(pd.hasSharedContainer);
    }

    grpc::Status NativeServiceImpl::DescribePlugin([[maybe_unused]] grpc::ServerContext *context,
                                                   const audio::proto::v1::audio::DescribePluginRequest *request,
                                                   audio::proto::v1::audio::DescribePluginResponse *response)
    {
        if (engine_ == nullptr)
        {
            return grpc::Status(grpc::FAILED_PRECONDITION, "Audio engine is not initialized");
        }
        const auto name = request->name();
        if (name.empty())
        {
            return grpc::Status(grpc::INVALID_ARGUMENT, "Plugin name must not be empty");
        }
        const auto plugin = engine_->getPlugin(name);
        if (!plugin)
        {
            return grpc::Status(grpc::NOT_FOUND, "Plugin not found: " + name);
        }
        auto instance = engine_->getPluginInstance(name, 48000.0, 1024);
        if (instance == nullptr)
        {
            return grpc::Status(grpc::INTERNAL, "Failed to instantiate plugin: " + name);
        }

        auto *pluginToAdd = response->mutable_plugin();
        pluginToAdd->set_acceptsmidi(instance->acceptsMidi());
        pluginToAdd->set_producesmidi(instance->producesMidi());
        populatePlugin(pluginToAdd, *plugin);

        for (const auto &param : instance->getParameters())
        {
            auto *paramToAdd = pluginToAdd->add_parameters();
            paramToAdd->set_name(param.name);
            paramToAdd->set_value(param.value);
            paramToAdd->set_defaultvalue(param.defaultValue);
            paramToAdd->set_label(param.label);
            paramToAdd->set_numsteps(param.numSteps);
            paramToAdd->set_isdiscrete(param.isDiscrete);
            paramToAdd->set_isboolean(param.isBoolean);
            paramToAdd->set_isorientationinverted(param.isOrientationInverted);
            paramToAdd->set_isautomatable(param.isAutomatable);
            paramToAdd->set_ismetaparameter(param.isMetaParameter);
        }
        return grpc::Status::OK;
    }

    grpc::Status NativeServiceImpl::SetAudioDevice([[maybe_unused]] grpc::ServerContext *context,
                                                   const audio::proto::v1::audio::SetAudioDeviceRequest *request,
                                                   audio::proto::v1::audio::SetAudioDeviceResponse *response)
    {
        if (engine_ == nullptr)
        {
            return grpc::Status(grpc::FAILED_PRECONDITION, "Audio engine is not initialized");
        }
        const auto type = !request->input().type().empty() ? request->input().type() : request->output().type();
        const auto input = request->input().name();
        const auto output = request->output().name();
        const double sampleRate = request->input().samplerate() > 0
                                      ? static_cast<double>(request->input().samplerate())
                                      : static_cast<double>(request->output().samplerate());
        const int bufferSize = request->input().buffersize() > 0
                                   ? request->input().buffersize()
                                   : request->output().buffersize();
        if (type.empty() && sampleRate <= 0.0 && bufferSize <= 0)
        {
            return grpc::Status(grpc::INVALID_ARGUMENT, "Audio device type must not be empty");
        }
        const auto error = engine_->setAudioDevice(type, input, output, sampleRate, bufferSize);
        if (!error.empty())
        {
            response->mutable_error()->set_reason(error);
            return grpc::Status(grpc::INTERNAL, error);
        }
        return grpc::Status::OK;
    }

    grpc::Status NativeServiceImpl::CurrentAudioDevice([[maybe_unused]] grpc::ServerContext *context,
                                                       [[maybe_unused]] const audio::proto::v1::audio::CurrentAudioDeviceRequest *request,
                                                       audio::proto::v1::audio::CurrentAudioDeviceResponse *response)
    {
        if (engine_ == nullptr)
        {
            return grpc::Status(grpc::FAILED_PRECONDITION, "Audio engine is not initialized");
        }
        const auto device = engine_->CurrentAudioDeviceInfo();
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
        return grpc::Status::OK;
    }

    grpc::Status NativeServiceImpl::CreateGraph([[maybe_unused]] grpc::ServerContext *context,
                                                const audio::proto::v1::audio::CreateGraphRequest *request,
                                                audio::proto::v1::audio::CreateGraphResponse *response)
    {
        if (engine_ == nullptr)
        {
            return grpc::Status(grpc::FAILED_PRECONDITION, "Audio engine is not initialized");
        }
        if (request->graph().id().empty())
        {
            return grpc::Status(grpc::INVALID_ARGUMENT, "Graph ID must not be empty");
        }
        if (!engine_->CreateGraph(request->graph()))
        {
            return grpc::Status(grpc::INTERNAL, "Failed to create graph");
        }
        response->mutable_graph()->CopyFrom(request->graph());
        return grpc::Status::OK;
    }

    grpc::Status NativeServiceImpl::ListMidiDevices([[maybe_unused]] grpc::ServerContext *context,
                                                    [[maybe_unused]] const audio::proto::v1::audio::ListMidiDevicesRequest *request,
                                                    audio::proto::v1::audio::ListMidiDevicesResponse *response)
    {
        if (engine_ == nullptr)
        {
            return grpc::Status(grpc::FAILED_PRECONDITION, "Audio engine is not initialized");
        }
        const auto devices = engine_->listMidiDevices();
        for (const auto &device : devices)
        {
            auto *deviceToAdd = response->add_mididevices();
            deviceToAdd->set_identifier(device.identifier);
            deviceToAdd->set_name(device.name);
        }
        return grpc::Status::OK;
    }

    grpc::Status NativeServiceImpl::SetPluginParameter([[maybe_unused]] grpc::ServerContext *context,
                                                       const audio::proto::v1::audio::SetPluginParameterRequest *request,
                                                       [[maybe_unused]] audio::proto::v1::audio::SetPluginParameterResponse *response)
    {
        if (engine_ == nullptr)
        {
            return grpc::Status(grpc::FAILED_PRECONDITION, "Audio engine is not initialized");
        }
        if (request->nodeid().empty() || request->parameter().name().empty())
        {
            return grpc::Status(grpc::INVALID_ARGUMENT, "Node ID and parameter name must not be empty");
        }
        if (!engine_->setNodeParam(request->nodeid(), request->parameter().name(), request->parameter().value()))
        {
            return grpc::Status(grpc::NOT_FOUND, "Node or parameter not found");
        }
        return grpc::Status::OK;
    }

    grpc::Status NativeServiceImpl::AddMidiDevice([[maybe_unused]] grpc::ServerContext *context,
                                                  const audio::proto::v1::audio::AddMidiDeviceRequest *request,
                                                  [[maybe_unused]] audio::proto::v1::audio::AddMidiDeviceResponse *response)
    {
        if (engine_ == nullptr)
        {
            return grpc::Status(grpc::FAILED_PRECONDITION, "Audio engine is not initialized");
        }
        const auto deviceId = resolveMidiDeviceId(request->mididevice());
        if (deviceId.empty())
        {
            return grpc::Status(grpc::INVALID_ARGUMENT, "MIDI device identifier or name must not be empty");
        }
        engine_->addMidiDevice(deviceId);
        return grpc::Status::OK;
    }

    grpc::Status NativeServiceImpl::ToggleMidiDevice([[maybe_unused]] grpc::ServerContext *context,
                                                     const audio::proto::v1::audio::ToggleMidiDeviceRequest *request,
                                                     [[maybe_unused]] audio::proto::v1::audio::ToggleMidiDeviceResponse *response)
    {
        if (engine_ == nullptr)
        {
            return grpc::Status(grpc::FAILED_PRECONDITION, "Audio engine is not initialized");
        }
        const auto deviceId = resolveMidiDeviceId(request->mididevice());
        if (deviceId.empty())
        {
            return grpc::Status(grpc::INVALID_ARGUMENT, "MIDI device identifier or name must not be empty");
        }
        engine_->ToggleMidiDevice(deviceId, request->isenabled());
        return grpc::Status::OK;
    }

    grpc::Status NativeServiceImpl::ListGraphs([[maybe_unused]] grpc::ServerContext *context,
                                               [[maybe_unused]] const audio::proto::v1::audio::ListGraphsRequest *request,
                                               audio::proto::v1::audio::ListGraphsResponse *response)
    {
        if (engine_ == nullptr)
        {
            return grpc::Status(grpc::FAILED_PRECONDITION, "Audio engine is not initialized");
        }
        for (const auto &kv : engine_->ListGraphs())
        {
            response->add_graphs()->CopyFrom(kv.second);
        }
        return grpc::Status::OK;
    }

    grpc::Status NativeServiceImpl::EnableGraph([[maybe_unused]] grpc::ServerContext *context,
                                                const audio::proto::v1::audio::EnableGraphRequest *request,
                                                [[maybe_unused]] audio::proto::v1::audio::EnableGraphResponse *response)
    {
        if (engine_ == nullptr)
        {
            return grpc::Status(grpc::FAILED_PRECONDITION, "Audio engine is not initialized");
        }
        if (request->graph().id().empty())
        {
            return grpc::Status(grpc::INVALID_ARGUMENT, "Graph ID must not be empty");
        }
        std::string error;
        if (!engine_->EnableGraph(request->graph().id(), &error))
        {
            return grpc::Status(grpc::NOT_FOUND, error.empty() ? "Failed to enable graph" : error);
        }
        return grpc::Status::OK;
    }

    grpc::Status NativeServiceImpl::SpectrumAnalyser(
        grpc::ServerContext *context,
        const audio::proto::v1::audio::SpectrumAnalyserRequest *request,
        grpc::ServerWriter<audio::proto::v1::audio::SpectrumAnalyserResponse> *writer)
    {
        if (engine_ == nullptr)
        {
            return grpc::Status(grpc::FAILED_PRECONDITION, "Audio engine is not initialized");
        }
        if (request != nullptr)
        {
            engine_->setSpectrumTapSource(request->sourceid());
        }
        auto slicer = engine_->getSlicer();
        if (slicer == nullptr)
        {
            return grpc::Status(grpc::FAILED_PRECONDITION, "No spectrum analyser is active");
        }
        const uint64_t token =
            slicer->addStreamerWithToken(std::make_unique<GrpcSpectrumAnalyserStreamer>(writer));
        while (!context->IsCancelled())
        {
            std::this_thread::sleep_for(std::chrono::milliseconds(50));
        }
        slicer->removeStreamer(token);
        return grpc::Status::OK;
    }

    grpc::Status NativeServiceImpl::EditPlugin(
        grpc::ServerContext *context,
        const audio::proto::v1::audio::EditPluginRequest *request,
        grpc::ServerWriter<audio::proto::v1::audio::EditPluginResponse> *writer)
    {
        if (engine_ == nullptr)
        {
            return grpc::Status(grpc::FAILED_PRECONDITION, "Audio engine is not initialized");
        }
        if (request->nodeid().empty())
        {
            return grpc::Status(grpc::INVALID_ARGUMENT, "Node ID must not be empty");
        }

        auto session = std::make_shared<EditSession>();
        std::string error;
        if (!engine_->launchPluginEditor(request->nodeid(), request->position(), session, &error))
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

    grpc::Status NativeServiceImpl::GetCurrentGraph([[maybe_unused]] grpc::ServerContext *context,
                                                    [[maybe_unused]] const audio::proto::v1::audio::GetCurrentGraphRequest *request,
                                                    audio::proto::v1::audio::GetCurrentGraphResponse *response)
    {
        if (engine_ == nullptr)
        {
            return grpc::Status(grpc::FAILED_PRECONDITION, "Audio engine is not initialized");
        }
        if (!engine_->GetCurrentGraph(response->mutable_graph()))
        {
            return grpc::Status(grpc::NOT_FOUND, "No graph is currently running");
        }
        return grpc::Status::OK;
    }

    grpc::Status NativeServiceImpl::AddNode([[maybe_unused]] grpc::ServerContext *context,
                                            const audio::proto::v1::audio::AddNodeRequest *request,
                                            [[maybe_unused]] audio::proto::v1::audio::AddNodeResponse *response)
    {
        if (engine_ == nullptr)
        {
            return grpc::Status(grpc::FAILED_PRECONDITION, "Audio engine is not initialized");
        }
        if (request->graph().id().empty() || request->node().id().empty())
        {
            return grpc::Status(grpc::INVALID_ARGUMENT, "Graph ID and node ID must not be empty");
        }
        std::string error;
        if (!engine_->AddNode(request->graph().id(), request->node(), &error))
        {
            return grpc::Status(grpc::NOT_FOUND, error.empty() ? "Failed to add node" : error);
        }
        return grpc::Status::OK;
    }

    grpc::Status NativeServiceImpl::DeleteNode([[maybe_unused]] grpc::ServerContext *context,
                                               const audio::proto::v1::audio::DeleteNodeRequest *request,
                                               [[maybe_unused]] audio::proto::v1::audio::DeleteNodeResponse *response)
    {
        if (engine_ == nullptr)
        {
            return grpc::Status(grpc::FAILED_PRECONDITION, "Audio engine is not initialized");
        }
        if (request->graph().id().empty() || request->node().id().empty())
        {
            return grpc::Status(grpc::INVALID_ARGUMENT, "Graph ID and node ID must not be empty");
        }
        std::string error;
        if (!engine_->DeleteNode(request->graph().id(), request->node(), &error))
        {
            return grpc::Status(grpc::NOT_FOUND, error.empty() ? "Node not found" : error);
        }
        return grpc::Status::OK;
    }

    grpc::Status NativeServiceImpl::AddConnection([[maybe_unused]] grpc::ServerContext *context,
                                                  const audio::proto::v1::audio::AddConnectionRequest *request,
                                                  [[maybe_unused]] audio::proto::v1::audio::AddConnectionResponse *response)
    {
        if (engine_ == nullptr)
        {
            return grpc::Status(grpc::FAILED_PRECONDITION, "Audio engine is not initialized");
        }
        if (request->graph().id().empty())
        {
            return grpc::Status(grpc::INVALID_ARGUMENT, "Graph ID must not be empty");
        }
        std::string error;
        if (!engine_->AddConnection(request->graph().id(), request->connection(), &error))
        {
            return grpc::Status(grpc::FAILED_PRECONDITION, error.empty() ? "Failed to add connection" : error);
        }
        return grpc::Status::OK;
    }

    grpc::Status NativeServiceImpl::DeleteConnection([[maybe_unused]] grpc::ServerContext *context,
                                                     const audio::proto::v1::audio::DeleteConnectionRequest *request,
                                                     [[maybe_unused]] audio::proto::v1::audio::DeleteConnectionResponse *response)
    {
        if (engine_ == nullptr)
        {
            return grpc::Status(grpc::FAILED_PRECONDITION, "Audio engine is not initialized");
        }
        if (request->graph().id().empty())
        {
            return grpc::Status(grpc::INVALID_ARGUMENT, "Graph ID must not be empty");
        }
        std::string error;
        if (!engine_->DeleteConnection(request->graph().id(), request->connection(), &error))
        {
            return grpc::Status(grpc::NOT_FOUND, error.empty() ? "Connection not found" : error);
        }
        return grpc::Status::OK;
    }

    grpc::Status NativeServiceImpl::StopGraph([[maybe_unused]] grpc::ServerContext *context,
                                              [[maybe_unused]] const audio::proto::v1::audio::StopGraphRequest *request,
                                              [[maybe_unused]] audio::proto::v1::audio::StopGraphResponse *response)
    {
        if (engine_ == nullptr)
        {
            return grpc::Status(grpc::FAILED_PRECONDITION, "Audio engine is not initialized");
        }
        engine_->StopGraph();
        return grpc::Status::OK;
    }

    grpc::Status NativeServiceImpl::ListAudioApps([[maybe_unused]] grpc::ServerContext *context,
                                                  [[maybe_unused]] const audio::proto::v1::audio::ListAudioAppsRequest *request,
                                                  audio::proto::v1::audio::ListAudioAppsResponse *response)
    {
        if (engine_ == nullptr)
        {
            return grpc::Status(grpc::FAILED_PRECONDITION, "Audio engine is not initialized");
        }
        for (const auto &app : engine_->ListAudioApps())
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

    grpc::Status NativeServiceImpl::SetMixerState([[maybe_unused]] grpc::ServerContext *context,
                                                  const audio::proto::v1::audio::SetMixerStateRequest *request,
                                                  audio::proto::v1::audio::SetMixerStateResponse *response)
    {
        if (engine_ == nullptr)
        {
            return grpc::Status(grpc::FAILED_PRECONDITION, "Audio engine is not initialized");
        }
        std::string error;
        const bool ok = engine_->SetMixerState(request->state(), &error);
        response->mutable_state()->CopyFrom(engine_->GetMixerState());
        if (!ok && !error.empty())
        {
            response->mutable_error()->set_reason(error);
        }
        return grpc::Status::OK;
    }

    grpc::Status NativeServiceImpl::GetMixerState([[maybe_unused]] grpc::ServerContext *context,
                                                  [[maybe_unused]] const audio::proto::v1::audio::GetMixerStateRequest *request,
                                                  audio::proto::v1::audio::GetMixerStateResponse *response)
    {
        if (engine_ == nullptr)
        {
            return grpc::Status(grpc::FAILED_PRECONDITION, "Audio engine is not initialized");
        }
        response->mutable_state()->CopyFrom(engine_->GetMixerState());
        return grpc::Status::OK;
    }

    grpc::Status NativeServiceImpl::StreamMixerMeters(
        grpc::ServerContext *context,
        [[maybe_unused]] const audio::proto::v1::audio::StreamMixerMetersRequest *request,
        grpc::ServerWriter<audio::proto::v1::audio::MixerMetersResponse> *writer)
    {
        if (engine_ == nullptr)
        {
            return grpc::Status(grpc::FAILED_PRECONDITION, "Audio engine is not initialized");
        }
        while (!context->IsCancelled())
        {
            if (!writer->Write(engine_->GetMixerMeters()))
            {
                break;
            }
            std::this_thread::sleep_for(std::chrono::milliseconds(40));
        }
        return grpc::Status::OK;
    }

    grpc::Status NativeServiceImpl::StreamMidiEvents(
        grpc::ServerContext *context,
        [[maybe_unused]] const audio::proto::v1::audio::StreamMidiEventsRequest *request,
        grpc::ServerWriter<audio::proto::v1::audio::MidiEventResponse> *writer)
    {
        if (engine_ == nullptr)
        {
            return grpc::Status(grpc::FAILED_PRECONDITION, "Audio engine is not initialized");
        }

        auto writeSnapshot = [&](const std::vector<MidiPortStatus> &statuses) -> bool {
            audio::proto::v1::audio::MidiEventResponse snapshot;
            snapshot.set_hasdevicessnapshot(true);
            for (const auto &port : statuses)
            {
                auto *out = snapshot.add_devices();
                out->set_id(port.id);
                out->set_name(port.name);
                out->set_opened(port.opened);
                out->set_error(port.error);
            }
            return writer->Write(snapshot);
        };

        MidiMonitorSession monitor;
        if (!writeSnapshot(monitor.portStatuses()))
        {
            return grpc::Status::OK;
        }

        std::vector<RawMidiPacket> batch;
        batch.reserve(64);
        auto lastRefresh = std::chrono::steady_clock::now();

        while (!context->IsCancelled())
        {
            if (monitor.waitAndDrain(batch, std::chrono::milliseconds(120)))
            {
                for (const auto &pkt : batch)
                {
                    if (context->IsCancelled())
                    {
                        break;
                    }
                    audio::proto::v1::audio::MidiEventResponse msg;
                    msg.set_devicename(pkt.deviceName);
                    msg.set_data(reinterpret_cast<const char *>(pkt.data.data()),
                                 static_cast<std::size_t>(pkt.size));
                    if (!writer->Write(msg))
                    {
                        return grpc::Status::OK;
                    }
                }
            }

            const auto now = std::chrono::steady_clock::now();
            if (now - lastRefresh >= std::chrono::seconds(2))
            {
                lastRefresh = now;
                if (monitor.refreshPorts())
                {
                    if (!writeSnapshot(monitor.portStatuses()))
                    {
                        return grpc::Status::OK;
                    }
                }
            }
        }
        return grpc::Status::OK;
    }

    grpc::Status NativeServiceImpl::GetNodeMeters([[maybe_unused]] grpc::ServerContext *context,
                                                  const audio::proto::v1::audio::GetNodeMetersRequest *request,
                                                  audio::proto::v1::audio::NodeMetersResponse *response)
    {
        if (engine_ == nullptr)
        {
            return grpc::Status(grpc::FAILED_PRECONDITION, "Audio engine is not initialized");
        }
        response->CopyFrom(engine_->GetNodeMeters(request->graphid()));
        return grpc::Status::OK;
    }

    grpc::Status NativeServiceImpl::MicCheckControl([[maybe_unused]] grpc::ServerContext *context,
                                                    const audio::proto::v1::audio::MicCheckRequest *request,
                                                    audio::proto::v1::audio::MicCheckResponse *response)
    {
        if (engine_ == nullptr)
        {
            return grpc::Status(grpc::FAILED_PRECONDITION, "Audio engine is not initialized");
        }
        response->CopyFrom(engine_->MicCheckControl(request->action()));
        return grpc::Status::OK;
    }

    grpc::Status NativeServiceImpl::PlaySoundboardClip([[maybe_unused]] grpc::ServerContext *context,
                                                       const audio::proto::v1::audio::PlaySoundboardClipRequest *request,
                                                       audio::proto::v1::audio::PlaySoundboardClipResponse *response)
    {
        if (engine_ == nullptr)
        {
            return grpc::Status(grpc::FAILED_PRECONDITION, "Audio engine is not initialized");
        }
        std::string error;
        const bool ok = engine_->PlaySoundboardClip(request->clipid(), request->filepath(), request->volume(), &error);
        if (!ok && !error.empty())
        {
            response->mutable_error()->set_reason(error);
        }
        return grpc::Status::OK;
    }

    grpc::Status NativeServiceImpl::StopSoundboardClips([[maybe_unused]] grpc::ServerContext *context,
                                                        const audio::proto::v1::audio::StopSoundboardClipsRequest *request,
                                                        [[maybe_unused]] audio::proto::v1::audio::StopSoundboardClipsResponse *response)
    {
        if (engine_ == nullptr)
        {
            return grpc::Status(grpc::FAILED_PRECONDITION, "Audio engine is not initialized");
        }
        engine_->StopSoundboardClips(request->clipid());
        return grpc::Status::OK;
    }

    grpc::Status NativeServiceImpl::RouteAppToDevice([[maybe_unused]] grpc::ServerContext *context,
                                                     const audio::proto::v1::audio::RouteAppToDeviceRequest *request,
                                                     audio::proto::v1::audio::RouteAppToDeviceResponse *response)
    {
        if (engine_ == nullptr)
        {
            return grpc::Status(grpc::FAILED_PRECONDITION, "Audio engine is not initialized");
        }
        const auto result = engine_->RouteAppToDevice(request->pid(), request->devicename());
        response->set_applied(result.applied);
        response->set_message(result.message);
        return grpc::Status::OK;
    }

    namespace
    {
        void fillNativeSystemDefaultsProto(const ducks::SystemDefaultAudioDevices &defaults,
                                           audio::proto::v1::audio::SystemDefaultAudioDevicesResponse *response)
        {
            response->set_defaultplayback(defaults.defaultPlayback);
            response->set_defaultcommsplayback(defaults.defaultCommsPlayback);
            response->set_defaultrecording(defaults.defaultRecording);
            response->set_defaultcommsrecording(defaults.defaultCommsRecording);
            response->set_supported(defaults.supported);
        }

        bool mapNativeSystemDefaultRole(audio::proto::v1::audio::SystemDefaultAudioRole protoRole,
                                        ducks::SystemDefaultRole *outRole)
        {
            switch (protoRole)
            {
            case audio::proto::v1::audio::SYSTEM_DEFAULT_PLAYBACK:
                *outRole = ducks::SystemDefaultRole::Playback;
                return true;
            case audio::proto::v1::audio::SYSTEM_DEFAULT_COMMS_PLAYBACK:
                *outRole = ducks::SystemDefaultRole::CommsPlayback;
                return true;
            case audio::proto::v1::audio::SYSTEM_DEFAULT_RECORDING:
                *outRole = ducks::SystemDefaultRole::Recording;
                return true;
            case audio::proto::v1::audio::SYSTEM_DEFAULT_COMMS_RECORDING:
                *outRole = ducks::SystemDefaultRole::CommsRecording;
                return true;
            default:
                return false;
            }
        }
    } // namespace

    grpc::Status NativeServiceImpl::GetSystemDefaultAudioDevices(
        [[maybe_unused]] grpc::ServerContext *context,
        [[maybe_unused]] const audio::proto::v1::audio::GetSystemDefaultAudioDevicesRequest *request,
        audio::proto::v1::audio::SystemDefaultAudioDevicesResponse *response)
    {
        if (engine_ == nullptr)
        {
            return grpc::Status(grpc::FAILED_PRECONDITION, "Audio engine is not initialized");
        }
        fillNativeSystemDefaultsProto(engine_->GetSystemDefaultAudioDevices(), response);
        return grpc::Status::OK;
    }

    grpc::Status NativeServiceImpl::SetSystemDefaultAudioDevice(
        [[maybe_unused]] grpc::ServerContext *context,
        const audio::proto::v1::audio::SetSystemDefaultAudioDeviceRequest *request,
        audio::proto::v1::audio::SetSystemDefaultAudioDeviceResponse *response)
    {
        if (engine_ == nullptr)
        {
            return grpc::Status(grpc::FAILED_PRECONDITION, "Audio engine is not initialized");
        }
        ducks::SystemDefaultRole role{};
        if (!mapNativeSystemDefaultRole(request->role(), &role))
        {
            response->set_applied(false);
            response->set_message("Invalid system default audio role.");
            fillNativeSystemDefaultsProto(engine_->GetSystemDefaultAudioDevices(), response->mutable_defaults());
            return grpc::Status::OK;
        }
        const auto result = engine_->SetSystemDefaultAudioDevice(role, request->devicename());
        response->set_applied(result.applied);
        response->set_message(result.message);
        fillNativeSystemDefaultsProto(engine_->GetSystemDefaultAudioDevices(), response->mutable_defaults());
        return grpc::Status::OK;
    }

    grpc::Status NativeServiceImpl::GetVirtualDriverStatus([[maybe_unused]] grpc::ServerContext *context,
                                                           [[maybe_unused]] const audio::proto::v1::audio::GetVirtualDriverStatusRequest *request,
                                                           audio::proto::v1::audio::GetVirtualDriverStatusResponse *response)
    {
        if (engine_ == nullptr)
        {
            return grpc::Status(grpc::FAILED_PRECONDITION, "Audio engine is not initialized");
        }
        const auto status = engine_->GetVirtualDriverStatus();
        response->set_driverinstalled(status.driverInstalled);
        response->set_sharedmemoryprefix(status.sharedMemoryPrefix);
        for (const auto &dev : status.detectedVirtualDevices)
        {
            response->add_detectedvirtualdevices(dev);
        }
        return grpc::Status::OK;
    }

    GrpcServerRunner::~GrpcServerRunner()
    {
        shutdown();
    }

    void GrpcServerRunner::setEngine(std::shared_ptr<NativeEngine> engine)
    {
        service_.setEngine(std::move(engine));
    }

    void GrpcServerRunner::setConfig(std::shared_ptr<ducks::Config> config)
    {
        cfg_ = std::move(config);
    }

    void GrpcServerRunner::start()
    {
        shuttingDown_.store(false, std::memory_order_release);
        thread_ = std::thread([this]() { run(); });
    }

    void GrpcServerRunner::shutdown()
    {
        shuttingDown_.store(true, std::memory_order_release);
        {
            std::lock_guard<std::mutex> lock(serverMutex_);
            if (server_ != nullptr)
            {
                spdlog::info("Shutting down native gRPC server");
                server_->Shutdown();
            }
        }
        if (thread_.joinable())
        {
            thread_.join();
        }
    }

    void GrpcServerRunner::run()
    {
        if (cfg_ == nullptr)
        {
            spdlog::error("Cannot start gRPC thread: config is null");
            return;
        }

        const std::string host = cfg_->serverHost();
        spdlog::info("Starting native gRPC thread on {}", host);

        grpc::EnableDefaultHealthCheckService(true);
        grpc::reflection::InitProtoReflectionServerBuilderPlugin();
        grpc::ServerBuilder builder;
        builder.AddListeningPort(host, grpc::InsecureServerCredentials());
        builder.RegisterService(&service_);

        auto builtServer = builder.BuildAndStart();
        if (builtServer == nullptr)
        {
            spdlog::error("Failed to start native gRPC server on {}", host);
            return;
        }

        grpc::Server *serverPtr = nullptr;
        bool shouldShutdownImmediately = false;
        {
            std::lock_guard<std::mutex> lock(serverMutex_);
            if (shuttingDown_.load(std::memory_order_acquire))
            {
                shouldShutdownImmediately = true;
            }
            server_ = std::move(builtServer);
            serverPtr = server_.get();
        }

        if (shouldShutdownImmediately)
        {
            serverPtr->Shutdown();
        }
        else
        {
            // Keep exact readiness string watched by ui/src/services/ProcessRunner.ts
            spdlog::info("Server listening on {}", host);
        }

        serverPtr->Wait();

        {
            std::lock_guard<std::mutex> lock(serverMutex_);
            server_.reset();
        }
        spdlog::info("Native gRPC thread stopped");
    }
} // namespace ducks::native
