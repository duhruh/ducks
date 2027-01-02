#pragma once

#include <memory>

#include "audio/engine/audio_streamer.h"

namespace ducks
{
    class AudioStreamable
    {
    public:
        virtual ~AudioStreamable() = default;
        virtual void addStreamer(std::unique_ptr<AudioStreamer> streamer) = 0;
        virtual void removeAllStreamers() = 0;
    };
} // namespace ducks
