#pragma once

#include <condition_variable>
#include <functional>
#include <memory>
#include <mutex>
#include <queue>
#include <string>
#include <string_view>

#include "audio/engine/processor.h"
#include "audio/proto/v1/audio/audio.pb.h"

namespace ducks::native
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

    class PluginWindow final
    {
    public:
        using StateSavedCallback =
            std::function<void(std::string_view nodeId, std::string_view stateBase64)>;
        using ClosedCallback = std::function<void(PluginWindow *window)>;

        PluginWindow(std::shared_ptr<AudioProcessor> processor,
                     audio::proto::v1::audio::AudioProcessorGraph::Node protoNodeSnapshot,
                     int posX,
                     int posY,
                     std::shared_ptr<EditSession> session,
                     StateSavedCallback onStateSaved = {},
                     ClosedCallback onClosed = {});

        PluginWindow(AudioProcessor *processor,
                     audio::proto::v1::audio::AudioProcessorGraph::Node protoNodeSnapshot,
                     int posX,
                     int posY,
                     std::shared_ptr<EditSession> session,
                     StateSavedCallback onStateSaved = {},
                     ClosedCallback onClosed = {});

        ~PluginWindow();

        PluginWindow(const PluginWindow &) = delete;
        PluginWindow &operator=(const PluginWindow &) = delete;
        PluginWindow(PluginWindow &&) = delete;
        PluginWindow &operator=(PluginWindow &&) = delete;

        // Creates the native Win32 HWND, attaches the VST3 IPlugView, sizes and shows the window.
        // Must be called on the main Win32 MessageLoop thread.
        [[nodiscard]] bool open(std::string *errorOut = nullptr);

        // Closes and destroys the native HWND (idempotent). Must be called on the UI thread.
        void close();

        void bringToFront();

        [[nodiscard]] bool isOpen() const noexcept;
        [[nodiscard]] void *nativeHandle() const noexcept;
        [[nodiscard]] const std::string &nodeId() const noexcept { return protoNode_.id(); }

    private:
        struct Impl;

        void savePluginSettings();
        void teardownAndClose(bool notifyOnClosed);

        std::shared_ptr<AudioProcessor> processor_;
        audio::proto::v1::audio::AudioProcessorGraph::Node protoNode_;
        int posX_ = 100;
        int posY_ = 100;
        std::shared_ptr<EditSession> session_;
        StateSavedCallback onStateSaved_;
        ClosedCallback onClosed_;
        bool closed_ = false;
        std::unique_ptr<Impl> impl_;
    };
} // namespace ducks::native
