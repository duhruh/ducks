#pragma once

#include <chrono>
#include <thread>

#include "ducks_server.h"
#include "spdlog/spdlog.h"
#include "utils.h"
#include "grpc_spectrum_analyser_streamer.h"
#include "editor_thread.h"
#include "plugin_window.h"

namespace ducks
{
    // EditorThread et;
    DucksServiceImpl::DucksServiceImpl() {}

    void DucksServiceImpl::setDucks(std::shared_ptr<Ducks> duck)
    {
        this->duck = duck;
    }
    grpc::Status DucksServiceImpl::Start(grpc::ServerContext *context, const audio::proto::v1::audio::StartRequest *request,
                                         audio::proto::v1::audio::StartResponse *response)
    {
        UNUSED(context);
        UNUSED(response);
        auto error = duck->Start(request->needed().inputs(), request->needed().outputs());
        if (error != "")
        {
            auto e = response->mutable_error();
            e->set_reason(error);
        }
        return grpc::Status::OK;
    }

    void DucksServiceImpl::populateDevice(ducks::Device device, audio::proto::v1::audio::Device *out, audio::proto::v1::audio::Device::IO io, std::string type)
    {
        out->set_name(device.name.toStdString());
        out->set_defaultbuffersize(device.defaultBufferSize);
        out->set_type(type);
        out->set_io(io);

        for (auto n : device.inputChannelNames)
        {
            out->add_inputchannelnames(n.toStdString());
        }
        for (auto n : device.outputChannelNames)
        {
            out->add_outputchannelnames(n.toStdString());
        }
        for (auto n : device.availableSampleRate)
        {
            out->add_samplerates(n);
        }
        for (auto n : device.availableBufferSizes)
        {
            out->add_buffersizes(n);
        }
    }

    void DucksServiceImpl::closeAllDevices(std::vector<ducks::DeviceType> devices)
    {
        // for (auto type : devices)
        // {
        //     type.outputs
        //     for (auto d : type.outputs)
        //     {
        //         closeDevice(d);
        //     }
        //     for (auto d : type.inputs)
        //     {
        //         closeDevice(d);
        //     }
        // }
    }

    void DucksServiceImpl::closeDevice(ducks::Device device)
    {
        // after you read the device just delete it so
        // you can read it again later
        // device.ioDevice->close();
        // device.ioDevice->stop();
        // delete device.ioDevice;
    }

    void DucksServiceImpl::generateAudioDeviceForType(
        const audio::proto::v1::audio::ListAudioDevicesRequest *request,
        audio::proto::v1::audio::ListAudioDevicesResponse *response,
        std::vector<ducks::Device> devices,
        audio::proto::v1::audio::Device::IO io,
        std::string type)
    {
        for (auto d : devices)
        {
            if (request->has_filter() && request->filter().name() != "" && d.name.toStdString() != request->filter().name())
            {
                continue;
            }
            auto device = response->add_devices();

            populateDevice(d, device, io, type);
        }
    }
    bool DucksServiceImpl::shouldSkipType(const audio::proto::v1::audio::ListAudioDevicesRequest *request, ducks::DeviceType type)
    {
        if (!request->has_filter())
        {
            return false;
        }
        return (request->filter().type() != "" && type.name.toStdString() != request->filter().type());
    }

    grpc::Status DucksServiceImpl::ListAudioDevices(grpc::ServerContext *context, const audio::proto::v1::audio::ListAudioDevicesRequest *request, audio::proto::v1::audio::ListAudioDevicesResponse *response)
    {
        UNUSED(context);
        // request->filter()
        auto devices = duck->ListAudioDevices();
        for (auto type : devices)
        {
            if (shouldSkipType(request, type))
            {
                spdlog::debug("skipping type {0}", type.name.toStdString());
                continue;
            }

            auto both = (request->has_filter() && (request->filter().io() == audio::proto::v1::audio::AudioDeviceFilter::UNIMPLEMENTED));

            if (!request->has_filter() || both || request->filter().io() == audio::proto::v1::audio::AudioDeviceFilter::OUTPUT)
            {
                generateAudioDeviceForType(request, response,
                                           type.outputs,
                                           audio::proto::v1::audio::Device::OUTPUT,
                                           type.name.toStdString());
            }

            if (!request->has_filter() || both || request->filter().io() == audio::proto::v1::audio::AudioDeviceFilter::INPUT)
            {
                generateAudioDeviceForType(request, response,
                                           type.inputs,
                                           audio::proto::v1::audio::Device::INPUT,
                                           type.name.toStdString());
            }
        }

        closeAllDevices(devices);
        return grpc::Status::OK;
    }

    grpc::Status DucksServiceImpl::ListPlugins(grpc::ServerContext *context, const audio::proto::v1::audio::ListPluginsRequest *request, audio::proto::v1::audio::ListPluginsResponse *response)
    {
        UNUSED(context);
        UNUSED(request);
        auto const &plugins = duck->getPluginList();

        for (int i = 0; i < plugins.size(); i++)
        {
            auto pluginToAdd = response->add_plugins();
            populatePlugin(pluginToAdd, *plugins[i]);
        }

        return grpc::Status::OK;
    }

    void DucksServiceImpl::populatePlugin(audio::proto::v1::audio::Plugin *p, const juce::PluginDescription pd)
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

    grpc::Status DucksServiceImpl::DescribePlugin(grpc::ServerContext *context, const audio::proto::v1::audio::DescribePluginRequest *request, audio::proto::v1::audio::DescribePluginResponse *response)
    {
        UNUSED(context);
        auto name = request->name();
        // TODO: either pull these from the request or
        // maybe we can infer them from the device?
        auto instance = duck->getPluginInstance(name, 48000, 1024);
        auto plugin = duck->getPlugin(name);
        //instance->acceptsMidi();
        // instance->

        auto pluginToAdd = response->mutable_plugin();
        pluginToAdd->set_acceptsmidi(instance->acceptsMidi());
        pluginToAdd->set_producesmidi(instance->producesMidi());
        // instance->getInputChannelName
        populatePlugin(pluginToAdd, plugin);

        for (const auto &in : instance->getParameters())
        {
            auto paramToAdd = pluginToAdd->add_parameters();
            auto n = in->getName(ducks::Ducks::kaudioProcessorMaximumStringLength);
            paramToAdd->set_name(n.toStdString());
            paramToAdd->set_defaultvalue(in->getDefaultValue());
            paramToAdd->set_label(in->getLabel().toStdString());
            paramToAdd->set_numsteps(in->getNumSteps());
            paramToAdd->set_isdiscrete(in->isDiscrete());
            paramToAdd->set_isboolean(in->isBoolean());
            paramToAdd->set_isorientationinverted(in->isOrientationInverted());
            paramToAdd->set_isautomatable(in->isAutomatable());
            paramToAdd->set_ismetaparameter(in->isMetaParameter());
        }

        // juce::MessageManagerLock mmLock;
        // juce::MessageManager::getInstance()->callFunctionOnMessageThread
        // auto editor = instance->createEditor();

        // if (editor == nullptr)
        // {
        //     spdlog::error("could not create editor");
        // }else {
        //     spdlog::info("editor created! {}", editor->isVisible());
        //     editor->addToDesktop(0);
        // }

        // ets.push_back(et);
        return grpc::Status::OK;
    }

    grpc::Status DucksServiceImpl::SetAudioDevice(grpc::ServerContext *context, const audio::proto::v1::audio::SetAudioDeviceRequest *request, audio::proto::v1::audio::SetAudioDeviceResponse *response)
    {
        UNUSED(context);

        auto type = request->input().type();
        auto input = request->input().name();
        auto output = request->output().name();

        auto error = duck->setAudioDevice(type, input, output);
        if (error != "")
        {
            auto e = response->mutable_error();
            e->set_reason(error);
        }

        return grpc::Status::OK;
    }

    grpc::Status DucksServiceImpl::CurrentAudioDevice(grpc::ServerContext *context, const audio::proto::v1::audio::CurrentAudioDeviceRequest *request, audio::proto::v1::audio::CurrentAudioDeviceResponse *response)
    {
        UNUSED(context);
        UNUSED(request);
        auto device = duck->CurrentAudioDevice();
        if (device == nullptr)
        {
            return grpc::Status::OK;
        }
        auto deviceToAdd = response->mutable_device();
        deviceToAdd->set_type(device->getTypeName().toStdString());
        deviceToAdd->set_name(device->getName().toStdString());
        deviceToAdd->set_samplerate(device->getCurrentSampleRate());
        deviceToAdd->set_buffersize(device->getCurrentBufferSizeSamples());

        for (auto i : device->getAvailableSampleRates())
        {
            deviceToAdd->add_samplerates(i);
        }

        for (auto i : device->getAvailableBufferSizes())
        {
            deviceToAdd->add_buffersizes(i);
        }
        return grpc::Status::OK;
    }
    grpc::Status DucksServiceImpl::CreateGraph(grpc::ServerContext *context, const audio::proto::v1::audio::CreateGraphRequest *request, audio::proto::v1::audio::CreateGraphResponse *response)
    {
        UNUSED(context);
        UNUSED(response);
        auto graph = request->graph();
        duck->CreateGraph(graph);
        return grpc::Status::OK;
    }
    grpc::Status DucksServiceImpl::ListMidiDevices(grpc::ServerContext *context, const audio::proto::v1::audio::ListMidiDevicesRequest *request, audio::proto::v1::audio::ListMidiDevicesResponse *response)
    {
        UNUSED(context);
        UNUSED(request);
        auto devices = duck->listMidiDevices();

        for (auto device : devices)
        {
            auto deviceToAdd = response->add_mididevices();
            deviceToAdd->set_identifier(device.identifier.toStdString());
            deviceToAdd->set_name(device.name.toStdString());
        }

        return grpc::Status::OK;
    }

    grpc::Status DucksServiceImpl::SetPluginParameter(grpc::ServerContext *context, const audio::proto::v1::audio::SetPluginParameterRequest *request, audio::proto::v1::audio::SetPluginParameterResponse *response)
    {
        UNUSED(context);
        UNUSED(response);
        duck->setNodeParam(
            request->nodeid(),
            request->parameter().name(),
            request->parameter().value());

        return grpc::Status::OK;
    }

    grpc::Status DucksServiceImpl::AddMidiDevice(grpc::ServerContext *context, const audio::proto::v1::audio::AddMidiDeviceRequest *request, audio::proto::v1::audio::AddMidiDeviceResponse *response)
    {
        UNUSED(context);
        UNUSED(response);

        duck->addMidiDevice(request->mididevice().name());

        return grpc::Status::OK;
    }
    grpc::Status DucksServiceImpl::ToggleMidiDevice(grpc::ServerContext *context, const audio::proto::v1::audio::ToggleMidiDeviceRequest *request, audio::proto::v1::audio::ToggleMidiDeviceResponse *response)
    {
        UNUSED(context);
        UNUSED(response);

        duck->ToggleMidiDevice(request->mididevice().name(), request->isenabled());

        return grpc::Status::OK;
    }

    grpc::Status DucksServiceImpl::ListGraphs(grpc::ServerContext *context, const audio::proto::v1::audio::ListGraphsRequest *request, audio::proto::v1::audio::ListGraphsResponse *response)
    {
        UNUSED(context);
        UNUSED(request);
        for (auto kv : duck->ListGraphs())
        {
            auto g = response->add_graphs();
            g->CopyFrom(kv.second);
        }
        return grpc::Status::OK;
    }

    grpc::Status DucksServiceImpl::EnableGraph(grpc::ServerContext *context, const audio::proto::v1::audio::EnableGraphRequest *request, audio::proto::v1::audio::EnableGraphResponse *response)
    {
        UNUSED(context);
        UNUSED(response);

        duck->EnableGraph(request->graph().id());

        return grpc::Status::OK;
    }

    grpc::Status DucksServiceImpl::SpectrumAnalyser(grpc::ServerContext *context, const audio::proto::v1::audio::SpectrumAnalyserRequest *request, grpc::ServerWriter<audio::proto::v1::audio::SpectrumAnalyserResponse> *writer)
    {
        UNUSED(request);

        auto slicer = duck->getSlicer();
        if (slicer == nullptr)
        {
            spdlog::error("no slicer");
            return grpc::Status::OK;
        }

        slicer->addStreamer(std::make_unique<GrpcSpectrumAnalyserStreamer>(writer));

        while (!context->IsCancelled())
        {
            std::this_thread::sleep_for(std::chrono::milliseconds(200));
        }
        slicer->removeAllStreamers();
        return grpc::Status::OK;
    }

    grpc::Status DucksServiceImpl::EditPlugin(grpc::ServerContext *context, const audio::proto::v1::audio::EditPluginRequest *request, grpc::ServerWriter<audio::proto::v1::audio::EditPluginResponse> *writer)
    {
        // UNUSED(context);
        // UNUSED(response);

        duck->launchPluginEditor(context, writer, request->nodeid(), request->position());

        while (!context->IsCancelled())
        {
            std::this_thread::sleep_for(std::chrono::milliseconds(200));
        }

        return grpc::Status::OK;
    }
    grpc::Status DucksServiceImpl::GetCurrentGraph(grpc::ServerContext *context, const audio::proto::v1::audio::GetCurrentGraphRequest *request, audio::proto::v1::audio::GetCurrentGraphResponse *response)
    {
        UNUSED(context);
        auto graph = response->mutable_graph();
        duck->GetCurrentGraph(graph);
        return grpc::Status::OK;
    }
    grpc::Status DucksServiceImpl::AddNode(grpc::ServerContext *context, const audio::proto::v1::audio::AddNodeRequest *request, audio::proto::v1::audio::AddNodeResponse *response)
    {
        UNUSED(context);
        UNUSED(response);

        duck->AddNode(request->graph().id(), request->node());
        return grpc::Status::OK;
    }
    grpc::Status DucksServiceImpl::DeleteNode(grpc::ServerContext *context, const audio::proto::v1::audio::DeleteNodeRequest *request, audio::proto::v1::audio::DeleteNodeResponse *response)
    {
        UNUSED(context);
        UNUSED(response);
        duck->DeleteNode(request->graph().id(), request->node());
        return grpc::Status::OK;
    }
    grpc::Status DucksServiceImpl::AddConnection(grpc::ServerContext *context, const audio::proto::v1::audio::AddConnectionRequest *request, audio::proto::v1::audio::AddConnectionResponse *response)
    {
        UNUSED(context);
        UNUSED(response);
        duck->AddConnection(request->graph().id(), request->connection());
        return grpc::Status::OK;
    }
    grpc::Status DucksServiceImpl::DeleteConnection(grpc::ServerContext *context, const audio::proto::v1::audio::DeleteConnectionRequest *request, audio::proto::v1::audio::DeleteConnectionResponse *response)
    {
        UNUSED(context);
        UNUSED(response);
        duck->DeleteConnection(request->graph().id(), request->connection());
        return grpc::Status::OK;
    }
    grpc::Status DucksServiceImpl::StopGraph(grpc::ServerContext *context, const audio::proto::v1::audio::StopGraphRequest *request, audio::proto::v1::audio::StopGraphResponse *response)
    {
        UNUSED(context);
        UNUSED(response);
        UNUSED(request);
        duck->StopGraph();
        return grpc::Status::OK;
    }
} // namespace ducks
