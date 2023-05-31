#ifndef DUCK_GRPC_AUDIO_STREAMER_H
#define DUCK_GRPC_AUDIO_STREAMER_H

namespace ducks
{
    
    class GrpcAudioStreamer 
    {
    public:
        virtual void streamAudio(float * buffer) = 0;
    };
} // namespace ducks
#endif