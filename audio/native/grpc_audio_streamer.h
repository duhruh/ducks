#pragma once

namespace ducks
{
    class GrpcAudioStreamer
    {
    public:
        virtual ~GrpcAudioStreamer() = default;
        virtual void streamAudio(float *buffer) = 0;
    };
} // namespace ducks
