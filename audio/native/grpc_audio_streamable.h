#pragma once

#include <memory>

#include "grpc_audio_streamer.h"

namespace ducks
{
    class GrpcAudioStreamable
    {
    public:
        virtual ~GrpcAudioStreamable() = default;
        virtual void addStreamer(std::unique_ptr<GrpcAudioStreamer> streamer) = 0;
        virtual void removeAllStreamers() = 0;
    };
} // namespace ducks
