#pragma once

#include <atomic>
#include <condition_variable>
#include <deque>
#include <functional>
#include <mutex>
#include <thread>

namespace ducks::native
{
    // Main-thread Win32 HWND_MESSAGE + COM STA message loop.
    // When disabled (e.g. headless unit tests), runSync/postAsync execute inline immediately.
    class MessageLoop final
    {
    public:
        MessageLoop();
        ~MessageLoop();

        MessageLoop(const MessageLoop &) = delete;
        MessageLoop &operator=(const MessageLoop &) = delete;
        MessageLoop(MessageLoop &&) = delete;
        MessageLoop &operator=(MessageLoop &&) = delete;

        void setEnabled(bool enabled) noexcept;
        [[nodiscard]] bool isEnabled() const noexcept;
        [[nodiscard]] bool isCurrentThread() const noexcept;

        // Executes `fn` synchronously on the message loop thread (or inline if disabled / already on loop thread).
        // Returns true if `fn` ran, false if the loop was stopped before execution.
        bool runSync(std::function<void()> fn);

        // Posts `fn` asynchronously to the message loop thread (or executes inline immediately if disabled).
        void postAsync(std::function<void()> fn);

        // Runs the COM STA + Win32 message pump on the calling thread until quit() is called.
        void run();

        // Requests the message pump to exit cleanly.
        void quit();

    private:
        void drainQueue();
        void cancelPendingSyncWaiters();

        struct Task
        {
            std::function<void()> fn;
            std::function<void(bool)> onDone;
        };

        std::atomic<bool> enabled_{true};
        std::atomic<bool> running_{false};
        std::atomic<bool> quitRequested_{false};

        mutable std::mutex stateMutex_;
        std::thread::id loopThreadId_{};
        void *hwnd_ = nullptr; // HWND on Windows, unused on non-Windows
        std::deque<Task> queue_;
        std::condition_variable nonWinCv_;
    };
} // namespace ducks::native
