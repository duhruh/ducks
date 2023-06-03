#ifndef DUCKS_SERVER_H
#define DUCKS_SERVER_H

#include <memory>

#include <grpcpp/grpcpp.h>
#include <juce_audio_processors/juce_audio_processors.h>

#include "config.h"
#include "audio/proto/v1/audio/audio.grpc.pb.h"
#include "audio/proto/v1/audio/audio.pb.h"
#include "ducks.h"

namespace ducks
{
    class DucksServiceImpl final : public audio::proto::v1::audio::Audio::Service
    {
    private:
        std::shared_ptr<Ducks> duck;

        void closeAllDevices(std::vector<ducks::DeviceType> devices);
        void populateDevice(ducks::Device device, audio::proto::v1::audio::Device *out, audio::proto::v1::audio::Device::IO io, std::string type);
        void populatePlugin(audio::proto::v1::audio::Plugin *p, const juce::PluginDescription pd);
        bool shouldSkipType(const audio::proto::v1::audio::ListAudioDevicesRequest *request, ducks::DeviceType type);
        void generateAudioDeviceForType(const audio::proto::v1::audio::ListAudioDevicesRequest *request, audio::proto::v1::audio::ListAudioDevicesResponse *response, std::vector<ducks::Device> devices, audio::proto::v1::audio::Device::IO io, std::string type);
        void closeDevice(ducks::Device device);

    public:
        DucksServiceImpl();

        void setDucks(std::shared_ptr<Ducks> duck);
        grpc::Status Start(grpc::ServerContext *context, const audio::proto::v1::audio::StartRequest *request, audio::proto::v1::audio::StartResponse *reply) override;
        grpc::Status ListAudioDevices(grpc::ServerContext *context, const audio::proto::v1::audio::ListAudioDevicesRequest *request, audio::proto::v1::audio::ListAudioDevicesResponse *response) override;
        grpc::Status ListPlugins(grpc::ServerContext *context, const audio::proto::v1::audio::ListPluginsRequest *request, audio::proto::v1::audio::ListPluginsResponse *response) override;
        grpc::Status DescribePlugin(grpc::ServerContext *context, const audio::proto::v1::audio::DescribePluginRequest *request, audio::proto::v1::audio::DescribePluginResponse *response) override;
        grpc::Status SetAudioDevice(grpc::ServerContext *context, const audio::proto::v1::audio::SetAudioDeviceRequest *request, audio::proto::v1::audio::SetAudioDeviceResponse *response) override;
        grpc::Status CurrentAudioDevice(grpc::ServerContext *context, const audio::proto::v1::audio::CurrentAudioDeviceRequest *request, audio::proto::v1::audio::CurrentAudioDeviceResponse *response) override;
        grpc::Status CreateGraph(grpc::ServerContext *context, const audio::proto::v1::audio::CreateGraphRequest *request, audio::proto::v1::audio::CreateGraphResponse *response) override;
        grpc::Status ListMidiDevices(grpc::ServerContext *context, const audio::proto::v1::audio::ListMidiDevicesRequest *request, audio::proto::v1::audio::ListMidiDevicesResponse *response) override;
        grpc::Status SetPluginParameter(grpc::ServerContext *context, const audio::proto::v1::audio::SetPluginParameterRequest *request, audio::proto::v1::audio::SetPluginParameterResponse *response) override;
        grpc::Status AddMidiDevice(grpc::ServerContext *context, const audio::proto::v1::audio::AddMidiDeviceRequest *request, audio::proto::v1::audio::AddMidiDeviceResponse *response);
        grpc::Status ToggleMidiDevice(grpc::ServerContext *context, const audio::proto::v1::audio::ToggleMidiDeviceRequest *request, audio::proto::v1::audio::ToggleMidiDeviceResponse *response);
        grpc::Status ListGraphs(grpc::ServerContext *context, const audio::proto::v1::audio::ListGraphsRequest *request, audio::proto::v1::audio::ListGraphsResponse *response);
        grpc::Status EnableGraph(grpc::ServerContext *context, const audio::proto::v1::audio::EnableGraphRequest *request, audio::proto::v1::audio::EnableGraphResponse *response);
        grpc::Status SpectrumAnalyser(grpc::ServerContext *context, const audio::proto::v1::audio::SpectrumAnalyserRequest *request, grpc::ServerWriter<audio::proto::v1::audio::SpectrumAnalyserResponse> *writer);
        grpc::Status EditPlugin(grpc::ServerContext *context, const audio::proto::v1::audio::EditPluginRequest *request, grpc::ServerWriter<audio::proto::v1::audio::EditPluginResponse> *writer);
        grpc::Status GetCurrentGraph(grpc::ServerContext *context, const audio::proto::v1::audio::GetCurrentGraphRequest *request, audio::proto::v1::audio::GetCurrentGraphResponse *response);
        grpc::Status AddNode(grpc::ServerContext *context, const audio::proto::v1::audio::AddNodeRequest *request, audio::proto::v1::audio::AddNodeResponse *response);
        grpc::Status DeleteNode(grpc::ServerContext *context, const audio::proto::v1::audio::DeleteNodeRequest *request, audio::proto::v1::audio::DeleteNodeResponse *response);
        grpc::Status AddConnection(grpc::ServerContext *context, const audio::proto::v1::audio::AddConnectionRequest *request, audio::proto::v1::audio::AddConnectionResponse *response);
        grpc::Status DeleteConnection(grpc::ServerContext *context, const audio::proto::v1::audio::DeleteConnectionRequest *request, audio::proto::v1::audio::DeleteConnectionResponse *response);
        grpc::Status StopGraph(grpc::ServerContext *context, const audio::proto::v1::audio::StopGraphRequest *request, audio::proto::v1::audio::StopGraphResponse *response);
    };
} // namespace ducks
#endif