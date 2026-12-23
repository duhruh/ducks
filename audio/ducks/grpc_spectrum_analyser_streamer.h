#pragma once

#include <grpcpp/grpcpp.h>

#include "audio/proto/v1/audio/audio.grpc.pb.h"
#include "grpc_audio_streamer.h"

namespace ducks
{
    class GrpcSpectrumAnalyserStreamer final : public GrpcAudioStreamer
    {
    private:
        grpc::ServerWriter<audio::proto::v1::audio::SpectrumAnalyserResponse> *writer;

    public:
        explicit GrpcSpectrumAnalyserStreamer(grpc::ServerWriter<audio::proto::v1::audio::SpectrumAnalyserResponse> *w);
        ~GrpcSpectrumAnalyserStreamer() override = default;

        void streamAudio(float *buffer) override;
    };
} // namespace ducks
