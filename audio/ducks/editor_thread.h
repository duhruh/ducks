#ifndef DUCK_EDITOR_THREAD_H
#define DUCK_EDITOR_THREAD_H
#include <memory>

#include <juce_core/juce_core.h>
#include <juce_audio_processors/juce_audio_processors.h>

#include "plugin_window.h"
#include "audio/proto/v1/audio/audio.pb.h"
#include "audio/proto/v1/audio/audio.grpc.pb.h"

namespace ducks
{
    class EditorThread : public juce::ThreadPoolJob
    {
    private:
        juce::OwnedArray<PluginWindow> &activeWindowList;
        juce::AudioProcessorGraph::Node *node;
        audio::proto::v1::audio::AudioProcessorGraph::Node &protoNode;
        juce::Point<int> defaultPosition;
        grpc::ServerContext *context;
        grpc::ServerWriter<audio::proto::v1::audio::EditPluginResponse> *writer;

    public:
        EditorThread(juce::AudioProcessorGraph::Node *n, juce::OwnedArray<PluginWindow> &windowlist, audio::proto::v1::audio::AudioProcessorGraph::Node &p, juce::Point<int> pos, grpc::ServerContext *c, grpc::ServerWriter<audio::proto::v1::audio::EditPluginResponse> *w);
        ~EditorThread();
        juce::ThreadPoolJob::JobStatus runJob() override;
        void showMyWindow();
        static void *forwarder(void *context);
    };
} // namespace ducks
#endif