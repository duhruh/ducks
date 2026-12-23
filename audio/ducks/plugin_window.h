#ifndef DUCK_PLUGIN_WINDOW_H
#define DUCK_PLUGIN_WINDOW_H

#include <condition_variable>
#include <functional>
#include <memory>
#include <mutex>
#include <queue>
#include <string>

#include <juce_audio_processors/juce_audio_processors.h>
#include <juce_core/juce_core.h>
#include <juce_gui_basics/juce_gui_basics.h>

#include "audio/proto/v1/audio/audio.pb.h"

namespace ducks
{
    struct EditSession
    {
        std::mutex mutex;
        std::condition_variable cv;
        bool cancelled = false;
        bool closed = false;
        std::queue<audio::proto::v1::audio::EditPluginResponse> pendingUpdates;

        void pushUpdate(audio::proto::v1::audio::EditPluginResponse response);
        void markClosed();
        void cancel();
    };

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

        using StateSavedCallback = std::function<void(const std::string &nodeId, const std::string &stateBase64)>;

        PluginWindow(juce::AudioProcessorGraph::Node *n,
                     Type t,
                     juce::OwnedArray<PluginWindow> &windowList,
                     audio::proto::v1::audio::AudioProcessorGraph::Node protoNodeSnapshot,
                     juce::Point<int> pos,
                     std::shared_ptr<EditSession> session,
                     StateSavedCallback onStateSaved = {});

        ~PluginWindow() override;

        void moved() override;
        void closeButtonPressed() override;
        int getDesktopWindowStyleFlags() const override;

        static juce::String getLastXProp(Type type);
        static juce::String getLastYProp(Type type);
        static juce::String getOpenProp(Type type);

        juce::OwnedArray<PluginWindow> &activeWindowList;
        const juce::AudioProcessorGraph::Node::Ptr node;
        const Type type;

    private:
        audio::proto::v1::audio::AudioProcessorGraph::Node protoNode;
        juce::Point<int> defaultPosition;
        std::shared_ptr<EditSession> session;
        StateSavedCallback onStateSaved;

        float getDesktopScaleFactor() const override;

        static juce::AudioProcessorEditor *createProcessorEditor(juce::AudioProcessor &processor,
                                                                 PluginWindow::Type type);

        static juce::String getTypeName(Type type);
        void savePluginSettings();
    };
} // namespace ducks

#endif
