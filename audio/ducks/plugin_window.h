#ifndef DUCK_PLUGIN_WINDOW_H
#define DUCK_PLUGIN_WINDOW_H

#include <juce_core/juce_core.h>
#include <juce_audio_processors/juce_audio_processors.h>
#include <juce_gui_basics/juce_gui_basics.h>

#include "audio/proto/v1/audio/audio.pb.h"
#include "audio/proto/v1/audio/audio.grpc.pb.h"

namespace ducks
{
    class PluginWindow : public juce::DocumentWindow
    {
    public:
        enum class Type
        {
            normal = 0,
            generic,
            programs,
            audioIO,
            debug,
            numTypes
        };

        PluginWindow(juce::AudioProcessorGraph::Node *n, Type t, juce::OwnedArray<PluginWindow> &windowList, audio::proto::v1::audio::AudioProcessorGraph::Node &p, juce::Point<int> pos, grpc::ServerContext *c, grpc::ServerWriter<audio::proto::v1::audio::EditPluginResponse> *w);

        ~PluginWindow() override;

        void moved() override;

        void closeButtonPressed() override;
        int getDesktopWindowStyleFlags() const;

        static juce::String getLastXProp(Type type);
        static juce::String getLastYProp(Type type);
        static juce::String getOpenProp(Type type);

        juce::OwnedArray<PluginWindow> &activeWindowList;
        const juce::AudioProcessorGraph::Node::Ptr node;
        const Type type;

    private:
        juce::LookAndFeel_V4 lf;
        audio::proto::v1::audio::AudioProcessorGraph::Node &protoNode;
        juce::Point<int> defaultPosition;
        grpc::ServerContext *context;
        grpc::ServerWriter<audio::proto::v1::audio::EditPluginResponse> *writer;

        float getDesktopScaleFactor() const override;

        static juce::AudioProcessorEditor *createProcessorEditor(juce::AudioProcessor &processor,
                                                                 PluginWindow::Type type);

        static juce::String getTypeName(Type type);
        void savePluginSettings();
    };

} // namespace ducks
#endif