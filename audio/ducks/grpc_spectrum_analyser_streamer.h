#ifndef DUCK_GRPC_SPECTRUM_ANALYSER_STREAMER_H
#define DUCK_GRPC_SPECTRUM_ANALYSER_STREAMER_H

#include <grpcpp/grpcpp.h>

#include "grpc_audio_streamer.h"
#include "audio/proto/v1/audio/audio.grpc.pb.h"

namespace ducks
{
    class GrpcSpectrumAnalyserStreamer : public GrpcAudioStreamer
    {
    private:
        grpc::ServerWriter<audio::proto::v1::audio::SpectrumAnalyserResponse> *writer;

    public:
        GrpcSpectrumAnalyserStreamer(grpc::ServerWriter<audio::proto::v1::audio::SpectrumAnalyserResponse> *w);

        void streamAudio(float *buffer);
    };
} // namespace ducks
#endif