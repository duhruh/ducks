#pragma once

#include <condition_variable>
#include <functional>
#include <memory>
#include <mutex>
#include <queue>
#include <string>
#include <string_view>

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

    class PluginWindow final : public juce::DocumentWindow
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

        using StateSavedCallback = std::function<void(std::string_view nodeId, std::string_view stateBase64)>;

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
        [[nodiscard]] int getDesktopWindowStyleFlags() const override;

        [[nodiscard]] static juce::String getLastXProp(Type type);
        [[nodiscard]] static juce::String getLastYProp(Type type);
        [[nodiscard]] static juce::String getOpenProp(Type type);

        juce::OwnedArray<PluginWindow> &activeWindowList;
        const juce::AudioProcessorGraph::Node::Ptr node;
        const Type type;

    private:
        audio::proto::v1::audio::AudioProcessorGraph::Node protoNode;
        juce::Point<int> defaultPosition;
        std::shared_ptr<EditSession> session;
        StateSavedCallback onStateSaved;

        [[nodiscard]] float getDesktopScaleFactor() const override;

        [[nodiscard]] static juce::AudioProcessorEditor *createProcessorEditor(juce::AudioProcessor &processor,
                                                                               PluginWindow::Type type);

        [[nodiscard]] static juce::String getTypeName(Type type);
        void savePluginSettings();
    };
} // namespace ducks
