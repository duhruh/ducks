#include "audio/engine/message_loop.h"

#include <chrono>
#include <memory>

#ifdef _WIN32
#ifndef WIN32_LEAN_AND_MEAN
#define WIN32_LEAN_AND_MEAN
#endif
#ifndef NOMINMAX
#define NOMINMAX
#endif
#include <ole2.h>
#include <windows.h>
#endif

namespace ducks::native
{
    namespace
    {
#ifdef _WIN32
        constexpr UINT kWmInvokeTask = WM_APP + 1;
        constexpr UINT kWmQuitLoop = WM_APP + 2;
        constexpr wchar_t kWindowClassName[] = L"DucksNativeMessageLoopWindowClass";

        LRESULT CALLBACK messageLoopWndProc(HWND hwnd, UINT msg, WPARAM wParam, LPARAM lParam)
        {
            if (msg == WM_NCCREATE)
            {
                auto *cs = reinterpret_cast<CREATESTRUCTW *>(lParam);
                if (cs != nullptr && cs->lpCreateParams != nullptr)
                {
                    SetWindowLongPtrW(hwnd, GWLP_USERDATA, reinterpret_cast<LONG_PTR>(cs->lpCreateParams));
                }
                return TRUE;
            }

            if (msg == kWmInvokeTask)
            {
                auto *callback = reinterpret_cast<std::function<void()> *>(GetWindowLongPtrW(hwnd, GWLP_USERDATA));
                if (callback != nullptr && *callback)
                {
                    (*callback)();
                }
                return 0;
            }

            if (msg == kWmQuitLoop)
            {
                PostQuitMessage(0);
                return 0;
            }

            return DefWindowProcW(hwnd, msg, wParam, lParam);
        }
#endif
    } // namespace

    MessageLoop::MessageLoop() = default;

    MessageLoop::~MessageLoop()
    {
        quit();
    }

    void MessageLoop::setEnabled(bool enabled) noexcept
    {
        enabled_.store(enabled, std::memory_order_release);
    }

    bool MessageLoop::isEnabled() const noexcept
    {
        return enabled_.load(std::memory_order_acquire);
    }

    bool MessageLoop::isCurrentThread() const noexcept
    {
        if (!running_.load(std::memory_order_acquire))
        {
            return false;
        }
        std::lock_guard<std::mutex> lock(stateMutex_);
        return loopThreadId_ == std::this_thread::get_id();
    }

    bool MessageLoop::runSync(std::function<void()> fn)
    {
        if (!fn)
        {
            return true;
        }

        if (!enabled_.load(std::memory_order_acquire) || isCurrentThread())
        {
            fn();
            return true;
        }

        if (quitRequested_.load(std::memory_order_acquire))
        {
            return false;
        }

        struct SyncState
        {
            std::mutex mtx;
            std::condition_variable cv;
            bool finished = false;
            bool executed = false;
        };

        auto sync = std::make_shared<SyncState>();

        {
            std::lock_guard<std::mutex> lock(stateMutex_);
            if (quitRequested_.load(std::memory_order_acquire))
            {
                return false;
            }
            Task task;
            task.fn = std::move(fn);
            task.onDone = [sync](bool ran) {
                {
                    std::lock_guard<std::mutex> lk(sync->mtx);
                    sync->executed = ran;
                    sync->finished = true;
                }
                sync->cv.notify_all();
            };
            queue_.push_back(std::move(task));
#ifdef _WIN32
            if (hwnd_ != nullptr)
            {
                PostMessageW(static_cast<HWND>(hwnd_), kWmInvokeTask, 0, 0);
            }
#else
            nonWinCv_.notify_one();
#endif
        }

        std::unique_lock<std::mutex> waitLock(sync->mtx);
        while (!sync->finished)
        {
            if (quitRequested_.load(std::memory_order_acquire) && !running_.load(std::memory_order_acquire))
            {
                return sync->executed;
            }
            sync->cv.wait_for(waitLock, std::chrono::milliseconds(20));
        }
        return sync->executed;
    }

    void MessageLoop::postAsync(std::function<void()> fn)
    {
        if (!fn)
        {
            return;
        }

        if (!enabled_.load(std::memory_order_acquire))
        {
            fn();
            return;
        }

        if (quitRequested_.load(std::memory_order_acquire))
        {
            return;
        }

        std::lock_guard<std::mutex> lock(stateMutex_);
        if (quitRequested_.load(std::memory_order_acquire))
        {
            return;
        }
        Task task;
        task.fn = std::move(fn);
        queue_.push_back(std::move(task));
#ifdef _WIN32
        if (hwnd_ != nullptr)
        {
            PostMessageW(static_cast<HWND>(hwnd_), kWmInvokeTask, 0, 0);
        }
#else
        nonWinCv_.notify_one();
#endif
    }

    void MessageLoop::drainQueue()
    {
        for (;;)
        {
            Task task;
            {
                std::lock_guard<std::mutex> lock(stateMutex_);
                if (queue_.empty())
                {
                    break;
                }
                task = std::move(queue_.front());
                queue_.pop_front();
            }

            if (quitRequested_.load(std::memory_order_acquire))
            {
                if (task.onDone)
                {
                    task.onDone(false);
                }
                continue;
            }

            if (task.fn)
            {
                task.fn();
            }
            if (task.onDone)
            {
                task.onDone(true);
            }
        }
    }

    void MessageLoop::cancelPendingSyncWaiters()
    {
        std::deque<Task> pending;
        {
            std::lock_guard<std::mutex> lock(stateMutex_);
            pending.swap(queue_);
        }
        for (auto &task : pending)
        {
            if (task.onDone)
            {
                task.onDone(false);
            }
        }
    }

    void MessageLoop::run()
    {
        quitRequested_.store(false, std::memory_order_release);

#ifdef _WIN32
        const HRESULT oleHr = OleInitialize(nullptr);
        const bool oleInitialized = SUCCEEDED(oleHr);

        const HINSTANCE hInst = GetModuleHandleW(nullptr);
        WNDCLASSEXW wc{};
        wc.cbSize = sizeof(WNDCLASSEXW);
        wc.lpfnWndProc = &messageLoopWndProc;
        wc.hInstance = hInst;
        wc.lpszClassName = kWindowClassName;
        RegisterClassExW(&wc);

        std::function<void()> drainCallback = [this]() { drainQueue(); };
        HWND hwnd = CreateWindowExW(
            0,
            kWindowClassName,
            L"",
            0,
            0,
            0,
            0,
            0,
            HWND_MESSAGE,
            nullptr,
            hInst,
            &drainCallback);

        {
            std::lock_guard<std::mutex> lock(stateMutex_);
            loopThreadId_ = std::this_thread::get_id();
            hwnd_ = hwnd;
            running_.store(true, std::memory_order_release);
            if (hwnd != nullptr && !queue_.empty())
            {
                PostMessageW(hwnd, kWmInvokeTask, 0, 0);
            }
        }

        if (hwnd != nullptr)
        {
            MSG msg{};
            while (!quitRequested_.load(std::memory_order_acquire))
            {
                const BOOL res = GetMessageW(&msg, nullptr, 0, 0);
                if (res <= 0)
                {
                    break;
                }
                TranslateMessage(&msg);
                DispatchMessageW(&msg);
            }
        }

        {
            std::lock_guard<std::mutex> lock(stateMutex_);
            running_.store(false, std::memory_order_release);
            hwnd_ = nullptr;
            loopThreadId_ = std::thread::id{};
        }

        cancelPendingSyncWaiters();

        if (hwnd != nullptr)
        {
            SetWindowLongPtrW(hwnd, GWLP_USERDATA, 0);
            DestroyWindow(hwnd);
        }
        if (oleInitialized)
        {
            OleUninitialize();
        }
#else
        {
            std::lock_guard<std::mutex> lock(stateMutex_);
            loopThreadId_ = std::this_thread::get_id();
            running_.store(true, std::memory_order_release);
        }

        while (!quitRequested_.load(std::memory_order_acquire))
        {
            drainQueue();
            std::unique_lock<std::mutex> lock(stateMutex_);
            nonWinCv_.wait_for(lock, std::chrono::milliseconds(20), [this]() {
                return quitRequested_.load(std::memory_order_acquire) || !queue_.empty();
            });
        }

        {
            std::lock_guard<std::mutex> lock(stateMutex_);
            running_.store(false, std::memory_order_release);
            loopThreadId_ = std::thread::id{};
        }
        cancelPendingSyncWaiters();
#endif
    }

    void MessageLoop::quit()
    {
        quitRequested_.store(true, std::memory_order_release);
        std::lock_guard<std::mutex> lock(stateMutex_);
#ifdef _WIN32
        if (hwnd_ != nullptr)
        {
            PostMessageW(static_cast<HWND>(hwnd_), kWmQuitLoop, 0, 0);
        }
#else
        nonWinCv_.notify_all();
#endif
    }
} // namespace ducks::native
