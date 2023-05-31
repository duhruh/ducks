#include <stdlib.h>

#include <juce_gui_basics/juce_gui_basics.h>
#include <grpcpp/grpcpp.h>
#include <grpcpp/health_check_service_interface.h>
#include <grpcpp/ext/proto_server_reflection_plugin.h>

#include "spdlog/spdlog.h"
#include "spdlog/cfg/env.h"
#include "spdlog/cfg/helpers.h"
#include "spdlog/cfg/argv.h"

#include "duck_juce.h"
// #include "build.h"
#include "ducks_server.h"
#include "utils.h"
#include "config.h"

namespace ducks
{

    DuckJuce::DuckJuce() : ducks(std::make_shared<Ducks>()) {}
    DuckJuce::~DuckJuce() {}
    const juce::String DuckJuce::getApplicationName()
    {
        return "ducks";
    }
    const juce::String DuckJuce::getApplicationVersion()
    {
        return "0.0.1";
    }
    char **DuckJuce::getArguments()
    {

        auto paramsArray = DuckJuce::getCommandLineParameterArray();
        char **argumentList = new char *[paramsArray.size() + 1];
        juce::File pathToMyExecutable = juce::File::getSpecialLocation(juce::File::SpecialLocationType::currentExecutableFile);
        argumentList[0] = strdup(pathToMyExecutable.getFullPathName().toStdString().c_str());

        for (int i = 0; i < paramsArray.size(); i++)
        {
            argumentList[i + 1] = strdup(paramsArray[i].toStdString().c_str());
        }

        return argumentList;
    }

    void DuckJuce::initializeLookAndFeel()
    {
        auto blue = juce::Colour(25, 118, 210);
        auto alphaBlack = juce::Colour::fromFloatRGBA(0, 0, 0, 0.54f);

        // juce::LookAndFeel_V4::ColourScheme scheme({0xffefefef, 0xffffffff, 0xffffffff,
        //                                            0xffdddddd, 0xff000000, 0xffa9a9a9,
        //                                            0xffffffff, 0xff42a2c8, 0xff000000});
        auto darkScheme = lookAndFeel.getDarkColourScheme();                            
        darkScheme.setUIColour(juce::LookAndFeel_V4::ColourScheme::UIColour::widgetBackground, blue);
        lookAndFeel.setColourScheme(darkScheme);
        lookAndFeel.setColour(juce::ResizableWindow::backgroundColourId, blue);
        lookAndFeel.setColour(juce::DocumentWindow::textColourId, alphaBlack);

        juce::LookAndFeel::setDefaultLookAndFeel(&lookAndFeel);
    }

    void DuckJuce::initialise(const juce::String &commandLine)
    {
        spdlog::info("{0} v{1}", getApplicationName().toStdString(), getApplicationVersion().toStdString());
        spdlog::info("Initialising...");
        UNUSED(commandLine);

        // Convert juce params back to argc/argv
        auto paramsArray = DuckJuce::getCommandLineParameterArray();
        int argc = paramsArray.size() + 1;
        auto argv = getArguments();

        juce::ArgumentList list(argc, argv);
        auto file = list.getValueForOption("--config");
        auto config = Config::fromFile(file.toStdString());

        spdlog::cfg::load_argv_levels(argc, argv);
        spdlog::cfg::load_env_levels();
        spdlog::cfg::helpers::load_levels(config->logLevel());

        initializeLookAndFeel();
        // we need to make a call to start juce here so
        // juce does all the initializtion on this thread
        ducks->setConfig(config);
        ducks->StartAndLoad(2, 2);

        grpcThread.setDucks(ducks);
        grpcThread.setConfig(config);
        grpcThread.startThread();
    }
    void DuckJuce::shutdown()
    {
        spdlog::info("Shutting down.");
        ducks->shutdown();
        ducks = nullptr;
    }

} // namespace ducks