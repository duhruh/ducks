#pragma once

namespace ducks
{
    class AudioStreamer
    {
    public:
        virtual ~AudioStreamer() = default;
        virtual void streamAudio(float *buffer) = 0;
    };
} // namespace ducks
