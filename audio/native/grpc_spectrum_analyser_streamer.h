#pragma once

#include <grpcpp/grpcpp.h>

#include "audio/native/grpc_audio_streamer.h"
#include "audio/proto/v1/audio/audio.grpc.pb.h"

namespace ducks::native
{
    class GrpcSpectrumAnalyserStreamer final : public ducks::GrpcAudioStreamer
    {
    public:
        explicit GrpcSpectrumAnalyserStreamer(
            grpc::ServerWriter<audio::proto::v1::audio::SpectrumAnalyserResponse> *writer);

        void streamAudio(float *buffer) override;

    private:
        grpc::ServerWriter<audio::proto::v1::audio::SpectrumAnalyserResponse> *writer_ = nullptr;
    };
} // namespace ducks::native
