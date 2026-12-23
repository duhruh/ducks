#include "duck_juce.h"

#include "spdlog/cfg/argv.h"
#include "spdlog/cfg/env.h"
#include "spdlog/cfg/helpers.h"
#include "spdlog/spdlog.h"

#include "config.h"
#include "utils.h"

namespace ducks
{
    DuckJuce::DuckJuce() : ducks(std::make_shared<Ducks>()) {}

    DuckJuce::~DuckJuce() = default;

    const juce::String DuckJuce::getApplicationName()
    {
        return "ducks";
    }

    const juce::String DuckJuce::getApplicationVersion()
    {
        return "0.1.0";
    }

    void DuckJuce::buildArguments()
    {
        argStrings.clear();
        argPointers.clear();

        auto paramsArray = getCommandLineParameterArray();
        argStrings.reserve(static_cast<size_t>(paramsArray.size()) + 1);

        juce::File pathToMyExecutable = juce::File::getSpecialLocation(juce::File::SpecialLocationType::currentExecutableFile);
        argStrings.push_back(pathToMyExecutable.getFullPathName().toStdString());

        for (int i = 0; i < paramsArray.size(); ++i)
        {
            argStrings.push_back(paramsArray[i].toStdString());
        }

        argPointers.reserve(argStrings.size());
        for (auto &s : argStrings)
        {
            argPointers.push_back(s.data());
        }
    }

    void DuckJuce::initializeLookAndFeel()
    {
        auto blue = juce::Colour(25, 118, 210);
        auto alphaBlack = juce::Colour::fromFloatRGBA(0, 0, 0, 0.54f);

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

        buildArguments();
        const int argc = static_cast<int>(argPointers.size());
        char **argv = argPointers.data();

        juce::ArgumentList list(argc, argv);
        const auto file = list.getValueForOption("--config").toStdString();

        std::shared_ptr<Config> config;
        if (file.empty())
        {
            spdlog::warn("No --config option provided; using default configuration");
            config = std::make_shared<Config>();
        }
        else
        {
            std::string error;
            config = Config::fromFile(file, &error);
            if (config == nullptr)
            {
                spdlog::error("Failed to load config file '{0}': {1}", file, error);
                setApplicationReturnValue(1);
                quit();
                return;
            }
        }

        spdlog::cfg::load_argv_levels(argc, argv);
        spdlog::cfg::load_env_levels();
        spdlog::cfg::helpers::load_levels(config->logLevel());

        initializeLookAndFeel();

        ducks->setUseMessageThread(true);
        ducks->setConfig(config);
        ducks->StartAndLoad(2, 2);

        grpcThread.setDucks(ducks);
        grpcThread.setConfig(config);
        grpcThread.startThread();
    }

    void DuckJuce::shutdown()
    {
        spdlog::info("Shutting down.");
        grpcThread.shutdownServer();
        if (ducks != nullptr)
        {
            ducks->shutdown();
            ducks.reset();
        }
        juce::LookAndFeel::setDefaultLookAndFeel(nullptr);
    }
} // namespace ducks
