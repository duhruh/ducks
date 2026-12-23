#include "plugin_window.h"

#include "spdlog/spdlog.h"

namespace ducks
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

    PluginWindow::PluginWindow(juce::AudioProcessorGraph::Node *n,
                               Type t,
                               juce::OwnedArray<PluginWindow> &windowList,
                               audio::proto::v1::audio::AudioProcessorGraph::Node protoNodeSnapshot,
                               juce::Point<int> pos,
                               std::shared_ptr<EditSession> s,
                               StateSavedCallback onSaved)
        : DocumentWindow(n->getProcessor()->getName(),
                         juce::LookAndFeel::getDefaultLookAndFeel().findColour(ResizableWindow::backgroundColourId),
                         DocumentWindow::minimiseButton | DocumentWindow::closeButton),
          activeWindowList(windowList),
          node(n),
          type(t),
          protoNode(std::move(protoNodeSnapshot)),
          defaultPosition(pos),
          session(std::move(s)),
          onStateSaved(std::move(onSaved))
    {
        setSize(400, 300);

        if (auto *ui = createProcessorEditor(*node->getProcessor(), type))
        {
            setContentOwned(ui, true);
        }

#if JUCE_IOS || JUCE_ANDROID
        auto screenBounds = juce::Desktop::getInstance().getDisplays().getTotalBounds(true).toFloat();
        auto scaleFactor = juce::jmin((screenBounds.getWidth() - 50) / getWidth(), (screenBounds.getHeight() - 50) / getHeight());

        if (scaleFactor < 1.0f)
            setSize(static_cast<int>(getWidth() * scaleFactor), static_cast<int>(getHeight() * scaleFactor));

        setTopLeftPosition(20, 20);
#else
        setTopLeftPosition(node->properties.getWithDefault(getLastXProp(type), juce::var(defaultPosition.getX())),
                           node->properties.getWithDefault(getLastYProp(type), juce::var(defaultPosition.getY())));
#endif

        node->properties.set(getOpenProp(type), true);
        setVisible(true);
    }

    juce::String PluginWindow::getLastXProp(Type type) { return "uiLastX_" + getTypeName(type); }
    juce::String PluginWindow::getLastYProp(Type type) { return "uiLastY_" + getTypeName(type); }
    juce::String PluginWindow::getOpenProp(Type type) { return "uiopen_" + getTypeName(type); }

    float PluginWindow::getDesktopScaleFactor() const { return 1.0f; }

    PluginWindow::~PluginWindow()
    {
        clearContentComponent();
    }

    void PluginWindow::moved()
    {
        node->properties.set(getLastXProp(type), getX());
        node->properties.set(getLastYProp(type), getY());
    }

    void PluginWindow::closeButtonPressed()
    {
        node->properties.set(getOpenProp(type), false);
        savePluginSettings();
        if (session != nullptr)
        {
            session->markClosed();
        }
        activeWindowList.removeObject(this);
    }

    void PluginWindow::savePluginSettings()
    {
        juce::MemoryBlock m;
        node->getProcessor()->getStateInformation(m);
        const auto str = m.toBase64Encoding().toStdString();
        protoNode.mutable_instance()->set_state(str);

        if (onStateSaved)
        {
            onStateSaved(protoNode.id(), str);
        }

        if (session == nullptr)
        {
            return;
        }

        audio::proto::v1::audio::EditPluginResponse r;
        r.mutable_plugin()->CopyFrom(protoNode.instance());
        r.set_nodeid(protoNode.id());
        session->pushUpdate(std::move(r));
    }

    int PluginWindow::getDesktopWindowStyleFlags() const
    {
        int styleFlags = 0;
        styleFlags |= juce::ComponentPeer::windowHasCloseButton;
        return styleFlags;
    }

    juce::AudioProcessorEditor *PluginWindow::createProcessorEditor(juce::AudioProcessor &processor,
                                                                    PluginWindow::Type type)
    {
        if (type == PluginWindow::Type::normal)
        {
            if (auto *ui = processor.createEditorIfNeeded())
                return ui;

            type = PluginWindow::Type::generic;
        }

        if (type == PluginWindow::Type::generic)
        {
            return new juce::GenericAudioProcessorEditor(processor);
        }

        jassertfalse;
        return {};
    }

    juce::String PluginWindow::getTypeName(Type type)
    {
        switch (type)
        {
        case Type::normal:
            return "Normal";
        case Type::generic:
            return "Generic";
        case Type::programs:
            return "Programs";
        case Type::audioIO:
            return "IO";
        case Type::debug:
            return "Debug";
        case Type::numTypes:
        default:
            return {};
        }
    }
} // namespace ducks
