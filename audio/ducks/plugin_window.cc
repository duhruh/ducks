#include "plugin_window.h"
#include "spdlog/spdlog.h"

namespace ducks
{
    PluginWindow::PluginWindow(juce::AudioProcessorGraph::Node *n, Type t, juce::OwnedArray<PluginWindow> &windowList, audio::proto::v1::audio::AudioProcessorGraph::Node &p, juce::Point<int> pos, grpc::ServerContext *c, grpc::ServerWriter<audio::proto::v1::audio::EditPluginResponse> *w)
        : DocumentWindow(n->getProcessor()->getName(),
                         juce::LookAndFeel::getDefaultLookAndFeel().findColour(ResizableWindow::backgroundColourId),
                         DocumentWindow::minimiseButton | DocumentWindow::closeButton),
          activeWindowList(windowList),
          protoNode(p),
          defaultPosition(pos),
          node(n),
          type(t),
          writer(w),
          context(c)
    {
        setSize(400, 300);

        if (auto *ui = createProcessorEditor(*node->getProcessor(), type))
            setContentOwned(ui, true);

#if JUCE_IOS || JUCE_ANDROID
        auto screenBounds = juce::Desktop::getInstance().getDisplays().getTotalBounds(true).toFloat();
        auto scaleFactor = jmin((screenBounds.getWidth() - 50) / getWidth(), (screenBounds.getHeight() - 50) / getHeight());

        if (scaleFactor < 1.0f)
            setSize((int)(getWidth() * scaleFactor), (int)(getHeight() * scaleFactor));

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
        activeWindowList.removeObject(this);
    }

    void PluginWindow::savePluginSettings()
    {
        juce::MemoryBlock m;
        node->getProcessor()->getStateInformation(m);
        auto str = m.toBase64Encoding().toStdString();
        protoNode.mutable_instance()->set_state(str);

        // write out to the client
        audio::proto::v1::audio::EditPluginResponse r;
        audio::proto::v1::audio::Plugin p;
        p.CopyFrom(protoNode.instance());
        r.mutable_plugin()->CopyFrom(protoNode.instance());
        r.set_nodeid(protoNode.id());

        if (writer == nullptr) {
            spdlog::error("writer is null");
        }
        if (context == nullptr) {
            spdlog::error("context is null");
        }
        writer->Write(r);
    }

    int PluginWindow::getDesktopWindowStyleFlags() const
    {
        int styleFlags;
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
