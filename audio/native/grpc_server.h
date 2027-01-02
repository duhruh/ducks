#pragma once

#include <atomic>
#include <memory>
#include <mutex>
#include <string>
#include <string_view>
#include <thread>
#include <vector>

#include <grpcpp/grpcpp.h>

#include "audio/native/config.h"
#include "audio/native/engine.h"
#include "audio/proto/v1/audio/audio.grpc.pb.h"
#include "audio/proto/v1/audio/audio.pb.h"

namespace ducks::native
{
    class NativeServiceImpl final : public audio::proto::v1::audio::Audio::Service
    {
    public:
        NativeServiceImpl() = default;

        void setEngine(std::shared_ptr<NativeEngine> engine);

        grpc::Status Start(grpc::ServerContext *context, const audio::proto::v1::audio::StartRequest *request, audio::proto::v1::audio::StartResponse *response) override;
        grpc::Status ListAudioDevices(grpc::ServerContext *context, const audio::proto::v1::audio::ListAudioDevicesRequest *request, audio::proto::v1::audio::ListAudioDevicesResponse *response) override;
        grpc::Status ListPlugins(grpc::ServerContext *context, const audio::proto::v1::audio::ListPluginsRequest *request, audio::proto::v1::audio::ListPluginsResponse *response) override;
        grpc::Status DescribePlugin(grpc::ServerContext *context, const audio::proto::v1::audio::DescribePluginRequest *request, audio::proto::v1::audio::DescribePluginResponse *response) override;
        grpc::Status SetAudioDevice(grpc::ServerContext *context, const audio::proto::v1::audio::SetAudioDeviceRequest *request, audio::proto::v1::audio::SetAudioDeviceResponse *response) override;
        grpc::Status CurrentAudioDevice(grpc::ServerContext *context, const audio::proto::v1::audio::CurrentAudioDeviceRequest *request, audio::proto::v1::audio::CurrentAudioDeviceResponse *response) override;
        grpc::Status CreateGraph(grpc::ServerContext *context, const audio::proto::v1::audio::CreateGraphRequest *request, audio::proto::v1::audio::CreateGraphResponse *response) override;
        grpc::Status ListMidiDevices(grpc::ServerContext *context, const audio::proto::v1::audio::ListMidiDevicesRequest *request, audio::proto::v1::audio::ListMidiDevicesResponse *response) override;
        grpc::Status SetPluginParameter(grpc::ServerContext *context, const audio::proto::v1::audio::SetPluginParameterRequest *request, audio::proto::v1::audio::SetPluginParameterResponse *response) override;
        grpc::Status AddMidiDevice(grpc::ServerContext *context, const audio::proto::v1::audio::AddMidiDeviceRequest *request, audio::proto::v1::audio::AddMidiDeviceResponse *response) override;
        grpc::Status ToggleMidiDevice(grpc::ServerContext *context, const audio::proto::v1::audio::ToggleMidiDeviceRequest *request, audio::proto::v1::audio::ToggleMidiDeviceResponse *response) override;
        grpc::Status StreamMidiEvents(grpc::ServerContext *context, const audio::proto::v1::audio::StreamMidiEventsRequest *request, grpc::ServerWriter<audio::proto::v1::audio::MidiEventResponse> *writer) override;
        grpc::Status ListGraphs(grpc::ServerContext *context, const audio::proto::v1::audio::ListGraphsRequest *request, audio::proto::v1::audio::ListGraphsResponse *response) override;
        grpc::Status EnableGraph(grpc::ServerContext *context, const audio::proto::v1::audio::EnableGraphRequest *request, audio::proto::v1::audio::EnableGraphResponse *response) override;
        grpc::Status SpectrumAnalyser(grpc::ServerContext *context, const audio::proto::v1::audio::SpectrumAnalyserRequest *request, grpc::ServerWriter<audio::proto::v1::audio::SpectrumAnalyserResponse> *writer) override;
        grpc::Status EditPlugin(grpc::ServerContext *context, const audio::proto::v1::audio::EditPluginRequest *request, grpc::ServerWriter<audio::proto::v1::audio::EditPluginResponse> *writer) override;
        grpc::Status GetCurrentGraph(grpc::ServerContext *context, const audio::proto::v1::audio::GetCurrentGraphRequest *request, audio::proto::v1::audio::GetCurrentGraphResponse *response) override;
        grpc::Status AddNode(grpc::ServerContext *context, const audio::proto::v1::audio::AddNodeRequest *request, audio::proto::v1::audio::AddNodeResponse *response) override;
        grpc::Status DeleteNode(grpc::ServerContext *context, const audio::proto::v1::audio::DeleteNodeRequest *request, audio::proto::v1::audio::DeleteNodeResponse *response) override;
        grpc::Status AddConnection(grpc::ServerContext *context, const audio::proto::v1::audio::AddConnectionRequest *request, audio::proto::v1::audio::AddConnectionResponse *response) override;
        grpc::Status DeleteConnection(grpc::ServerContext *context, const audio::proto::v1::audio::DeleteConnectionRequest *request, audio::proto::v1::audio::DeleteConnectionResponse *response) override;
        grpc::Status StopGraph(grpc::ServerContext *context, const audio::proto::v1::audio::StopGraphRequest *request, audio::proto::v1::audio::StopGraphResponse *response) override;
        grpc::Status ListAudioApps(grpc::ServerContext *context, const audio::proto::v1::audio::ListAudioAppsRequest *request, audio::proto::v1::audio::ListAudioAppsResponse *response) override;
        grpc::Status SetMixerState(grpc::ServerContext *context, const audio::proto::v1::audio::SetMixerStateRequest *request, audio::proto::v1::audio::SetMixerStateResponse *response) override;
        grpc::Status GetMixerState(grpc::ServerContext *context, const audio::proto::v1::audio::GetMixerStateRequest *request, audio::proto::v1::audio::GetMixerStateResponse *response) override;
        grpc::Status StreamMixerMeters(grpc::ServerContext *context, const audio::proto::v1::audio::StreamMixerMetersRequest *request, grpc::ServerWriter<audio::proto::v1::audio::MixerMetersResponse> *writer) override;
        grpc::Status GetNodeMeters(grpc::ServerContext *context, const audio::proto::v1::audio::GetNodeMetersRequest *request, audio::proto::v1::audio::NodeMetersResponse *response) override;
        grpc::Status MicCheckControl(grpc::ServerContext *context, const audio::proto::v1::audio::MicCheckRequest *request, audio::proto::v1::audio::MicCheckResponse *response) override;
        grpc::Status PlaySoundboardClip(grpc::ServerContext *context, const audio::proto::v1::audio::PlaySoundboardClipRequest *request, audio::proto::v1::audio::PlaySoundboardClipResponse *response) override;
        grpc::Status StopSoundboardClips(grpc::ServerContext *context, const audio::proto::v1::audio::StopSoundboardClipsRequest *request, audio::proto::v1::audio::StopSoundboardClipsResponse *response) override;
        grpc::Status RouteAppToDevice(grpc::ServerContext *context, const audio::proto::v1::audio::RouteAppToDeviceRequest *request, audio::proto::v1::audio::RouteAppToDeviceResponse *response) override;
        grpc::Status GetSystemDefaultAudioDevices(grpc::ServerContext *context, const audio::proto::v1::audio::GetSystemDefaultAudioDevicesRequest *request, audio::proto::v1::audio::SystemDefaultAudioDevicesResponse *response) override;
        grpc::Status SetSystemDefaultAudioDevice(grpc::ServerContext *context, const audio::proto::v1::audio::SetSystemDefaultAudioDeviceRequest *request, audio::proto::v1::audio::SetSystemDefaultAudioDeviceResponse *response) override;
        grpc::Status GetVirtualDriverStatus(grpc::ServerContext *context, const audio::proto::v1::audio::GetVirtualDriverStatusRequest *request, audio::proto::v1::audio::GetVirtualDriverStatusResponse *response) override;

    private:
        void populateDevice(const Device &device,
                            audio::proto::v1::audio::Device *out,
                            audio::proto::v1::audio::Device::IO io,
                            std::string_view type) const;
        void populatePlugin(audio::proto::v1::audio::Plugin *p, const PluginDescription &pd) const;
        [[nodiscard]] bool shouldSkipType(const audio::proto::v1::audio::ListAudioDevicesRequest *request,
                                          const DeviceType &type) const;
        void generateAudioDeviceForType(const audio::proto::v1::audio::ListAudioDevicesRequest *request,
                                        audio::proto::v1::audio::ListAudioDevicesResponse *response,
                                        const std::vector<Device> &devices,
                                        audio::proto::v1::audio::Device::IO io,
                                        std::string_view type) const;
        [[nodiscard]] static std::string resolveMidiDeviceId(const audio::proto::v1::audio::MidiDevice &device);

        std::shared_ptr<NativeEngine> engine_;
    };

    class GrpcServerRunner final
    {
    public:
        GrpcServerRunner() = default;
        ~GrpcServerRunner();

        void setEngine(std::shared_ptr<NativeEngine> engine);
        void setConfig(std::shared_ptr<ducks::Config> config);
        void start();
        void shutdown();

    private:
        void run();

        NativeServiceImpl service_;
        std::shared_ptr<ducks::Config> cfg_;
        std::mutex serverMutex_;
        std::unique_ptr<grpc::Server> server_;
        std::atomic<bool> shuttingDown_{false};
        std::thread thread_;
    };
} // namespace ducks::native
