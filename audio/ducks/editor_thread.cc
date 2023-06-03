
#include <juce_gui_basics/juce_gui_basics.h>

#include "spdlog/spdlog.h"

#include "editor_thread.h"

namespace ducks
{
    EditorThread::EditorThread(juce::AudioProcessorGraph::Node *n, juce::OwnedArray<PluginWindow> &windowlist, audio::proto::v1::audio::AudioProcessorGraph::Node &p, juce::Point<int> pos, grpc::ServerContext *c, grpc::ServerWriter<audio::proto::v1::audio::EditPluginResponse> *w)
        : juce::ThreadPoolJob("Duck Plugin Editor Thread"),
          activeWindowList(windowlist),
          protoNode(p),
          defaultPosition(pos),
          node(n),
          context(c),
          writer(w)
    {
    }
    EditorThread::~EditorThread() {}

    void EditorThread::showMyWindow()
    {
        auto w = activeWindowList.add(new PluginWindow(node, PluginWindow::Type::normal, activeWindowList, protoNode, defaultPosition, context, writer));
        w->setAlwaysOnTop(true);
        w->toFront(true);
    }
    void *EditorThread::forwarder(void *context)
    {
        static_cast<EditorThread *>(context)->showMyWindow();
        return nullptr;
    }
    juce::ThreadPoolJob::JobStatus EditorThread::runJob()
    {
        juce::MessageManager::getInstance()->callFunctionOnMessageThread(forwarder, (void *)this);
        return juce::ThreadPoolJob::JobStatus::jobHasFinished;
    }

} // namespace ducks