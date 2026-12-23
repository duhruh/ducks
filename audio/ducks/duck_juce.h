#ifndef DUCK_JUCE_H
#define DUCK_JUCE_H

#include <memory>
#include <string>
#include <vector>

#include <juce_core/juce_core.h>
#include <juce_events/juce_events.h>
#include <juce_gui_basics/juce_gui_basics.h>

#include "ducks.h"
#include "ducks_server.h"
#include "grpc_thread.h"

namespace ducks
{
    class DuckJuce : public juce::JUCEApplication
    {
    private:
        juce::LookAndFeel_V4 lookAndFeel;
        std::vector<std::string> argStrings;
        std::vector<char *> argPointers;

        void buildArguments();
        void initializeLookAndFeel();

    public:
        std::shared_ptr<Ducks> ducks;
        GrpcThread grpcThread;

        DuckJuce();
        ~DuckJuce() override;

        const juce::String getApplicationName() override;
        const juce::String getApplicationVersion() override;
        void initialise(const juce::String &commandLine) override;
        void shutdown() override;
    };
} // namespace ducks

#endif
