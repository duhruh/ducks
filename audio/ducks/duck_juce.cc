#include "duck_juce.h"

#include "spdlog/cfg/argv.h"
#include "spdlog/cfg/env.h"
#include "spdlog/cfg/helpers.h"
#include "spdlog/spdlog.h"

#include "config.h"
#include "plugin_registry.h"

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
        return "0.10.2";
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

    void DuckJuce::initialise([[maybe_unused]] const juce::String &commandLine)
    {
        buildArguments();
        const int argc = static_cast<int>(argPointers.size());
        char **argv = argPointers.data();

        juce::ArgumentList list(argc, argv);

        // Out-of-process plugin probe mode: validate a single .vst3 bundle and exit cleanly.
        const auto probePath = list.getValueForOption("--probe-plugin").toStdString();
        if (!probePath.empty())
        {
            std::vector<juce::PluginDescription> found;
            std::string probeError;
            const bool ok = PluginRegistry::probePluginFile(probePath, &found, &probeError);
            if (!ok)
            {
                spdlog::error("Plugin probe failed for '{0}': {1}", probePath, probeError);
                setApplicationReturnValue(1);
            }
            else
            {
                spdlog::info("Plugin probe succeeded for '{0}': found {1} plugin(s)", probePath, found.size());
                setApplicationReturnValue(0);
            }
            quit();
            return;
        }

        spdlog::info("{0} v{1}", getApplicationName().toStdString(), getApplicationVersion().toStdString());
        spdlog::info("Initialising...");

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

        // Collect all --extra-plugin-dir values (supports repeated flags and --extra-plugin-dir=path).
        std::vector<std::string> extraDirs;
        const std::string extraPrefix = "--extra-plugin-dir=";
        for (int i = 1; i < argc; ++i)
        {
            const std::string arg(argv[i]);
            if (arg.rfind(extraPrefix, 0) == 0)
            {
                std::string value = arg.substr(extraPrefix.size());
                if (value.size() >= 2 && value.front() == '"' && value.back() == '"')
                {
                    value = value.substr(1, value.size() - 2);
                }
                if (!value.empty())
                {
                    extraDirs.push_back(std::move(value));
                }
            }
            else if (arg == "--extra-plugin-dir" && i + 1 < argc)
            {
                std::string value(argv[++i]);
                if (!value.empty())
                {
                    extraDirs.push_back(std::move(value));
                }
            }
        }

        spdlog::cfg::load_argv_levels(argc, argv);
        spdlog::cfg::load_env_levels();
        spdlog::cfg::helpers::load_levels(config->logLevel());

        initializeLookAndFeel();

        ducks->setUseMessageThread(true);
        ducks->setConfig(config);
        ducks->setExtraPluginDirectories(std::move(extraDirs));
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
