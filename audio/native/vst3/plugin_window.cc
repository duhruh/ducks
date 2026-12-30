#include "audio/native/vst3/plugin_window.h"

#include <algorithm>
#include <utility>

#include "pluginterfaces/base/funknownimpl.h"
#include "pluginterfaces/base/smartpointer.h"
#include "pluginterfaces/gui/iplugview.h"
#include "pluginterfaces/gui/iplugviewcontentscalesupport.h"
#include "spdlog/spdlog.h"

#ifdef _WIN32
#ifndef WIN32_LEAN_AND_MEAN
#define WIN32_LEAN_AND_MEAN
#endif
#ifndef NOMINMAX
#define NOMINMAX
#endif
#include <windows.h>

#ifndef WM_DPICHANGED
#define WM_DPICHANGED 0x02E0
#endif
#endif

namespace ducks::native
{
    void EditSession::pushUpdate(audio::proto::v1::audio::EditPluginResponse response)
    {
        {
            std::lock_guard<std::mutex> lock(mutex);
            if (cancelled)
            {
                return;
            }
            pendingUpdates.push(std::move(response));
        }
        cv.notify_all();
    }

    void EditSession::markClosed()
    {
        {
            std::lock_guard<std::mutex> lock(mutex);
            closed = true;
        }
        cv.notify_all();
    }

    void EditSession::cancel()
    {
        {
            std::lock_guard<std::mutex> lock(mutex);
            cancelled = true;
        }
        cv.notify_all();
    }

#ifdef _WIN32
    namespace
    {
        constexpr wchar_t kPluginWindowClassName[] = L"DucksVst3PluginWindow";
        constexpr int kDefaultEditorWidth = 800;
        constexpr int kDefaultEditorHeight = 600;

        [[nodiscard]] std::wstring utf8ToWide(std::string_view utf8)
        {
            if (utf8.empty())
            {
                return {};
            }
            const int needed = MultiByteToWideChar(
                CP_UTF8, 0, utf8.data(), static_cast<int>(utf8.size()), nullptr, 0);
            if (needed <= 0)
            {
                return {};
            }
            std::wstring out(static_cast<size_t>(needed), L'\0');
            MultiByteToWideChar(
                CP_UTF8, 0, utf8.data(), static_cast<int>(utf8.size()), out.data(), needed);
            return out;
        }

        [[nodiscard]] UINT getWindowDpi(HWND hwnd) noexcept
        {
            using GetDpiForWindowFn = UINT(WINAPI *)(HWND);
            static const auto fn = reinterpret_cast<GetDpiForWindowFn>(
                GetProcAddress(GetModuleHandleW(L"user32.dll"), "GetDpiForWindow"));
            if (fn != nullptr && hwnd != nullptr)
            {
                const UINT dpi = fn(hwnd);
                if (dpi > 0)
                {
                    return dpi;
                }
            }
            return 96u;
        }

        void adjustWindowRectForDpi(RECT *rc, DWORD style, DWORD exStyle, UINT dpi) noexcept
        {
            using AdjustWindowRectExForDpiFn = BOOL(WINAPI *)(LPRECT, DWORD, BOOL, DWORD, UINT);
            static const auto fn = reinterpret_cast<AdjustWindowRectExForDpiFn>(
                GetProcAddress(GetModuleHandleW(L"user32.dll"), "AdjustWindowRectExForDpi"));
            if (fn != nullptr)
            {
                fn(rc, style, FALSE, exStyle, dpi);
            }
            else
            {
                AdjustWindowRectEx(rc, style, FALSE, exStyle);
            }
        }
    } // namespace

    struct PluginWindow::Impl
    {
        class PlugFrameImpl final
            : public Steinberg::U::Implements<Steinberg::U::Directly<Steinberg::IPlugFrame>>
        {
        public:
            explicit PlugFrameImpl(PluginWindow *owner) noexcept : owner_(owner) {}

            void detach() noexcept { owner_ = nullptr; }

            Steinberg::tresult PLUGIN_API resizeView(Steinberg::IPlugView *view,
                                                     Steinberg::ViewRect *newSize) override
            {
                if (owner_ == nullptr || view == nullptr || newSize == nullptr)
                {
                    return Steinberg::kInvalidArgument;
                }
                return owner_->impl_->handleResizeView(view, newSize);
            }

        private:
            PluginWindow *owner_ = nullptr;
        };

        explicit Impl(PluginWindow *owner) : owner_(owner) {}

        Steinberg::tresult handleResizeView(Steinberg::IPlugView *view,
                                            Steinberg::ViewRect *newSize)
        {
            if (hwnd == nullptr || newSize == nullptr)
            {
                return Steinberg::kResultFalse;
            }

            const int clientW = std::max(1, static_cast<int>(newSize->getWidth()));
            const int clientH = std::max(1, static_cast<int>(newSize->getHeight()));

            RECT rc{0, 0, clientW, clientH};
            const DWORD style = static_cast<DWORD>(GetWindowLongPtrW(hwnd, GWL_STYLE));
            const DWORD exStyle = static_cast<DWORD>(GetWindowLongPtrW(hwnd, GWL_EXSTYLE));
            adjustWindowRectForDpi(&rc, style, exStyle, getWindowDpi(hwnd));

            inPluginResize = true;
            SetWindowPos(hwnd,
                         nullptr,
                         0,
                         0,
                         rc.right - rc.left,
                         rc.bottom - rc.top,
                         SWP_NOMOVE | SWP_NOZORDER | SWP_NOACTIVATE);
            if (view != nullptr)
            {
                view->onSize(newSize);
            }
            inPluginResize = false;
            return Steinberg::kResultOk;
        }

        static bool ensureWindowClassRegistered()
        {
            static bool registered = false;
            if (registered)
            {
                return true;
            }

            WNDCLASSEXW wc{};
            wc.cbSize = sizeof(wc);
            wc.style = CS_HREDRAW | CS_VREDRAW;
            wc.lpfnWndProc = &Impl::wndProc;
            wc.hInstance = GetModuleHandleW(nullptr);
            wc.hCursor = LoadCursorW(nullptr, IDC_ARROW);
            wc.hbrBackground = reinterpret_cast<HBRUSH>(COLOR_WINDOW + 1);
            wc.lpszClassName = kPluginWindowClassName;

            const ATOM atom = RegisterClassExW(&wc);
            if (atom == 0 && GetLastError() != ERROR_CLASS_ALREADY_EXISTS)
            {
                return false;
            }
            registered = true;
            return true;
        }

        static LRESULT CALLBACK wndProc(HWND h, UINT msg, WPARAM wParam, LPARAM lParam)
        {
            if (msg == WM_NCCREATE)
            {
                const auto *cs = reinterpret_cast<const CREATESTRUCTW *>(lParam);
                if (cs != nullptr && cs->lpCreateParams != nullptr)
                {
                    SetWindowLongPtrW(h, GWLP_USERDATA,
                                      reinterpret_cast<LONG_PTR>(cs->lpCreateParams));
                }
                return DefWindowProcW(h, msg, wParam, lParam);
            }

            auto *self = reinterpret_cast<PluginWindow *>(GetWindowLongPtrW(h, GWLP_USERDATA));
            if (self == nullptr || self->impl_ == nullptr)
            {
                return DefWindowProcW(h, msg, wParam, lParam);
            }

            auto &imp = *self->impl_;
            switch (msg)
            {
            case WM_CLOSE:
                self->teardownAndClose(true);
                return 0;

            case WM_SIZE:
                if (!imp.inPluginResize && imp.view && wParam != SIZE_MINIMIZED)
                {
                    Steinberg::ViewRect vr(0, 0, LOWORD(lParam), HIWORD(lParam));
                    imp.view->onSize(&vr);
                }
                return 0;

            case WM_SIZING:
                if (imp.canResize && imp.view && lParam != 0)
                {
                    auto *outer = reinterpret_cast<RECT *>(lParam);
                    const DWORD style = static_cast<DWORD>(GetWindowLongPtrW(h, GWL_STYLE));
                    const DWORD exStyle = static_cast<DWORD>(GetWindowLongPtrW(h, GWL_EXSTYLE));
                    RECT chrome{0, 0, 0, 0};
                    adjustWindowRectForDpi(&chrome, style, exStyle, getWindowDpi(h));
                    const int chromeW = chrome.right - chrome.left;
                    const int chromeH = chrome.bottom - chrome.top;

                    Steinberg::ViewRect vr(0, 0,
                                           std::max(1, static_cast<int>((outer->right - outer->left) - chromeW)),
                                           std::max(1, static_cast<int>((outer->bottom - outer->top) - chromeH)));
                    if (imp.view->checkSizeConstraint(&vr) == Steinberg::kResultTrue)
                    {
                        const int targetW = vr.getWidth() + chromeW;
                        const int targetH = vr.getHeight() + chromeH;
                        if (wParam == WMSZ_LEFT || wParam == WMSZ_TOPLEFT || wParam == WMSZ_BOTTOMLEFT)
                        {
                            outer->left = outer->right - targetW;
                        }
                        else
                        {
                            outer->right = outer->left + targetW;
                        }
                        if (wParam == WMSZ_TOP || wParam == WMSZ_TOPLEFT || wParam == WMSZ_TOPRIGHT)
                        {
                            outer->top = outer->bottom - targetH;
                        }
                        else
                        {
                            outer->bottom = outer->top + targetH;
                        }
                        return TRUE;
                    }
                }
                break;

            case WM_DPICHANGED:
                if (imp.view)
                {
                    const UINT newDpi = HIWORD(wParam);
                    const float scale = static_cast<float>(newDpi > 0 ? newDpi : 96u) / 96.0f;
                    bool scaledByPlugin = false;
                    if (Steinberg::FUnknownPtr<Steinberg::IPlugViewContentScaleSupport> scaleSupport(
                            imp.view.get());
                        scaleSupport)
                    {
                        scaledByPlugin =
                            scaleSupport->setContentScaleFactor(scale) == Steinberg::kResultTrue;
                    }

                    if (!scaledByPlugin && lParam != 0)
                    {
                        const auto *suggested = reinterpret_cast<const RECT *>(lParam);
                        SetWindowPos(h,
                                     nullptr,
                                     suggested->left,
                                     suggested->top,
                                     suggested->right - suggested->left,
                                     suggested->bottom - suggested->top,
                                     SWP_NOZORDER | SWP_NOACTIVATE);
                    }
                }
                return 0;

            case WM_SETFOCUS:
                if (imp.view)
                {
                    imp.view->onFocus(1);
                }
                return 0;

            case WM_KILLFOCUS:
                if (imp.view)
                {
                    imp.view->onFocus(0);
                }
                return 0;

            default:
                break;
            }
            return DefWindowProcW(h, msg, wParam, lParam);
        }

        PluginWindow *owner_ = nullptr;
        HWND hwnd = nullptr;
        Steinberg::IPtr<Steinberg::IPlugView> view;
        Steinberg::IPtr<PlugFrameImpl> plugFrame;
        bool canResize = false;
        bool inPluginResize = false;
    };
#else
    struct PluginWindow::Impl
    {
        explicit Impl(PluginWindow *) {}
        void *hwnd = nullptr;
    };
#endif

    PluginWindow::PluginWindow(std::shared_ptr<AudioProcessor> processor,
                               audio::proto::v1::audio::AudioProcessorGraph::Node protoNodeSnapshot,
                               int posX,
                               int posY,
                               std::shared_ptr<EditSession> session,
                               StateSavedCallback onStateSaved,
                               ClosedCallback onClosed)
        : processor_(std::move(processor)),
          protoNode_(std::move(protoNodeSnapshot)),
          posX_(posX),
          posY_(posY),
          session_(std::move(session)),
          onStateSaved_(std::move(onStateSaved)),
          onClosed_(std::move(onClosed)),
          impl_(std::make_unique<Impl>(this))
    {
    }

    PluginWindow::PluginWindow(AudioProcessor *processor,
                               audio::proto::v1::audio::AudioProcessorGraph::Node protoNodeSnapshot,
                               int posX,
                               int posY,
                               std::shared_ptr<EditSession> session,
                               StateSavedCallback onStateSaved,
                               ClosedCallback onClosed)
        : PluginWindow(std::shared_ptr<AudioProcessor>(processor, [](AudioProcessor *) {}),
                       std::move(protoNodeSnapshot),
                       posX,
                       posY,
                       std::move(session),
                       std::move(onStateSaved),
                       std::move(onClosed))
    {
    }

    PluginWindow::~PluginWindow()
    {
        if (!closed_)
        {
            teardownAndClose(false);
        }
    }

    bool PluginWindow::open(std::string *errorOut)
    {
#ifndef _WIN32
        if (errorOut != nullptr)
        {
            *errorOut = "Native VST3 editor windows are only supported on Windows";
        }
        return false;
#else
        if (closed_ || impl_ == nullptr || processor_ == nullptr)
        {
            if (errorOut != nullptr)
            {
                *errorOut = "Plugin processor is null or window is already closed";
            }
            return false;
        }

        if (!Impl::ensureWindowClassRegistered())
        {
            if (errorOut != nullptr)
            {
                *errorOut = "Failed to register Win32 plugin window class";
            }
            return false;
        }

        void *rawView = processor_->createVst3PlugView();
        if (rawView == nullptr)
        {
            if (errorOut != nullptr)
            {
                *errorOut = "Plugin does not provide a native VST3 editor view";
            }
            return false;
        }

        impl_->view = Steinberg::owned(static_cast<Steinberg::IPlugView *>(rawView));
        if (impl_->view->isPlatformTypeSupported(Steinberg::kPlatformTypeHWND) != Steinberg::kResultTrue)
        {
            impl_->view.reset();
            if (errorOut != nullptr)
            {
                *errorOut = "Plugin editor does not support Win32 HWND";
            }
            return false;
        }

        impl_->canResize = (impl_->view->canResize() == Steinberg::kResultTrue);

        DWORD style = WS_OVERLAPPED | WS_CAPTION | WS_SYSMENU | WS_MINIMIZEBOX;
        if (impl_->canResize)
        {
            style |= WS_THICKFRAME | WS_MAXIMIZEBOX;
        }
        const DWORD exStyle = WS_EX_TOPMOST;

        Steinberg::ViewRect viewRect(0, 0, kDefaultEditorWidth, kDefaultEditorHeight);
        if (impl_->view->getSize(&viewRect) != Steinberg::kResultOk ||
            viewRect.getWidth() <= 0 || viewRect.getHeight() <= 0)
        {
            viewRect = Steinberg::ViewRect(0, 0, kDefaultEditorWidth, kDefaultEditorHeight);
        }

        RECT outerRect{0, 0, viewRect.getWidth(), viewRect.getHeight()};
        AdjustWindowRectEx(&outerRect, style, FALSE, exStyle);

        const std::wstring title = utf8ToWide(processor_->getName());
        impl_->hwnd = CreateWindowExW(exStyle,
                                      kPluginWindowClassName,
                                      title.empty() ? L"VST3 Plugin" : title.c_str(),
                                      style,
                                      posX_,
                                      posY_,
                                      outerRect.right - outerRect.left,
                                      outerRect.bottom - outerRect.top,
                                      nullptr,
                                      nullptr,
                                      GetModuleHandleW(nullptr),
                                      this);
        if (impl_->hwnd == nullptr)
        {
            impl_->view.reset();
            if (errorOut != nullptr)
            {
                *errorOut = "CreateWindowExW failed for VST3 editor window";
            }
            return false;
        }

        impl_->plugFrame = Steinberg::owned(new Impl::PlugFrameImpl(this));
        impl_->view->setFrame(impl_->plugFrame.get());

        // Apply initial DPI content scale factor if the plugin supports it.
        const UINT initialDpi = getWindowDpi(impl_->hwnd);
        if (Steinberg::FUnknownPtr<Steinberg::IPlugViewContentScaleSupport> scaleSupport(
                impl_->view.get());
            scaleSupport)
        {
            scaleSupport->setContentScaleFactor(static_cast<float>(initialDpi) / 96.0f);
        }

        const auto attachRes = impl_->view->attached(impl_->hwnd, Steinberg::kPlatformTypeHWND);
        if (attachRes != Steinberg::kResultOk)
        {
            spdlog::error("VST3 IPlugView::attached failed for '{}' (result={})",
                          processor_->getName(), attachRes);
            impl_->view->setFrame(nullptr);
            impl_->plugFrame->detach();
            impl_->plugFrame.reset();
            impl_->view.reset();
            SetWindowLongPtrW(impl_->hwnd, GWLP_USERDATA, 0);
            DestroyWindow(impl_->hwnd);
            impl_->hwnd = nullptr;
            if (errorOut != nullptr)
            {
                *errorOut = "IPlugView::attached failed";
            }
            return false;
        }

        // Re-query final editor size after attach and apply DPI-adjusted window bounds.
        if (impl_->view->getSize(&viewRect) == Steinberg::kResultOk &&
            viewRect.getWidth() > 0 && viewRect.getHeight() > 0)
        {
            RECT finalRect{0, 0, viewRect.getWidth(), viewRect.getHeight()};
            adjustWindowRectForDpi(&finalRect, style, exStyle, initialDpi);
            impl_->inPluginResize = true;
            SetWindowPos(impl_->hwnd,
                         HWND_TOPMOST,
                         posX_,
                         posY_,
                         finalRect.right - finalRect.left,
                         finalRect.bottom - finalRect.top,
                         SWP_SHOWWINDOW);
            impl_->inPluginResize = false;
        }
        else
        {
            SetWindowPos(impl_->hwnd, HWND_TOPMOST, posX_, posY_, 0, 0, SWP_NOSIZE | SWP_SHOWWINDOW);
        }

        ShowWindow(impl_->hwnd, SW_SHOW);
        UpdateWindow(impl_->hwnd);
        SetForegroundWindow(impl_->hwnd);
        return true;
#endif
    }

    void PluginWindow::close()
    {
        if (!closed_)
        {
            teardownAndClose(true);
        }
    }

    void PluginWindow::bringToFront()
    {
#ifdef _WIN32
        if (impl_ != nullptr && impl_->hwnd != nullptr)
        {
            SetWindowPos(impl_->hwnd, HWND_TOPMOST, 0, 0, 0, 0,
                         SWP_NOMOVE | SWP_NOSIZE | SWP_SHOWWINDOW);
            SetForegroundWindow(impl_->hwnd);
        }
#endif
    }

    bool PluginWindow::isOpen() const noexcept
    {
#ifdef _WIN32
        return !closed_ && impl_ != nullptr && impl_->hwnd != nullptr;
#else
        return false;
#endif
    }

    void *PluginWindow::nativeHandle() const noexcept
    {
        return impl_ != nullptr ? static_cast<void *>(impl_->hwnd) : nullptr;
    }

    void PluginWindow::savePluginSettings()
    {
        if (processor_ == nullptr)
        {
            return;
        }

        const std::string state = processor_->getStateBase64();
        protoNode_.mutable_instance()->set_state(state);

        if (onStateSaved_)
        {
            onStateSaved_(protoNode_.id(), state);
        }

        if (session_ == nullptr)
        {
            return;
        }

        audio::proto::v1::audio::EditPluginResponse response;
        response.mutable_plugin()->CopyFrom(protoNode_.instance());
        response.set_nodeid(protoNode_.id());
        session_->pushUpdate(std::move(response));
    }

    void PluginWindow::teardownAndClose(bool notifyOnClosed)
    {
        if (closed_)
        {
            return;
        }
        closed_ = true;

#ifdef _WIN32
        if (impl_ != nullptr)
        {
            if (impl_->view)
            {
                impl_->view->removed();
                impl_->view->setFrame(nullptr);
                impl_->view.reset();
            }
            if (impl_->plugFrame)
            {
                impl_->plugFrame->detach();
                impl_->plugFrame.reset();
            }
        }
#endif

        savePluginSettings();
        if (session_ != nullptr)
        {
            session_->markClosed();
        }

#ifdef _WIN32
        if (impl_ != nullptr && impl_->hwnd != nullptr)
        {
            HWND h = impl_->hwnd;
            impl_->hwnd = nullptr;
            SetWindowLongPtrW(h, GWLP_USERDATA, 0);
            DestroyWindow(h);
        }
#endif

        if (notifyOnClosed)
        {
            auto cb = std::move(onClosed_);
            if (cb)
            {
                cb(this);
                // Do not access `this` after invoking onClosed_: caller may destroy this window.
                return;
            }
        }
    }
} // namespace ducks::native
