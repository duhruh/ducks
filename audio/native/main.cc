#include <atomic>
#include <csignal>
#include <memory>
#include <string>
#include <string_view>
#include <vector>

#ifdef _WIN32
#ifndef WIN32_LEAN_AND_MEAN
#define WIN32_LEAN_AND_MEAN
#endif
#include <windows.h>
#endif

#include "spdlog/cfg/argv.h"
#include "spdlog/cfg/env.h"
#include "spdlog/cfg/helpers.h"
#include "spdlog/spdlog.h"

#include "audio/ducks/config.h"
#include "audio/native/engine.h"
#include "audio/native/grpc_server.h"
#include "audio/native/message_loop.h"
#include "audio/native/vst3/plugin_registry.h"

namespace
{
    ducks::native::MessageLoop *gMessageLoop = nullptr;

    std::string stripQuotes(std::string s)
    {
        if (s.size() >= 2 && s.front() == '"' && s.back() == '"')
        {
            return s.substr(1, s.size() - 2);
        }
        return s;
    }

    std::string getSingleOption(int argc, char **argv, std::string_view flag)
    {
        const std::string prefix = std::string(flag) + "=";
        for (int i = 1; i < argc; ++i)
        {
            const std::string arg(argv[i]);
            if (arg.rfind(prefix, 0) == 0)
            {
                return stripQuotes(arg.substr(prefix.size()));
            }
            if (arg == flag && i + 1 < argc)
            {
                return stripQuotes(std::string(argv[i + 1]));
            }
        }
        return {};
    }

    std::vector<std::string> getRepeatedOption(int argc, char **argv, std::string_view flag)
    {
        std::vector<std::string> values;
        const std::string prefix = std::string(flag) + "=";
        for (int i = 1; i < argc; ++i)
        {
            const std::string arg(argv[i]);
            if (arg.rfind(prefix, 0) == 0)
            {
                std::string val = stripQuotes(arg.substr(prefix.size()));
                if (!val.empty())
                {
                    values.push_back(std::move(val));
                }
            }
            else if (arg == flag && i + 1 < argc)
            {
                std::string val = stripQuotes(std::string(argv[++i]));
                if (!val.empty())
                {
                    values.push_back(std::move(val));
                }
            }
        }
        return values;
    }

    void requestQuit()
    {
        if (gMessageLoop != nullptr)
        {
            gMessageLoop->quit();
        }
    }

    void handleSignal(int)
    {
        requestQuit();
    }

#ifdef _WIN32
    BOOL WINAPI consoleCtrlHandler(DWORD ctrlType)
    {
        switch (ctrlType)
        {
        case CTRL_C_EVENT:
        case CTRL_BREAK_EVENT:
        case CTRL_CLOSE_EVENT:
        case CTRL_SHUTDOWN_EVENT:
            requestQuit();
            return TRUE;
        default:
            return FALSE;
        }
    }
#endif
} // namespace

int main(int argc, char **argv)
{
    // Out-of-process plugin probe mode: validate a single .vst3 bundle and exit cleanly.
    const std::string probePath = getSingleOption(argc, argv, "--probe-plugin");
    if (!probePath.empty())
    {
        std::vector<ducks::native::PluginDescription> found;
        std::string probeError;
        const bool ok = ducks::native::PluginRegistry::probePluginFile(probePath, &found, &probeError);
        if (!ok)
        {
            spdlog::error("Plugin probe failed for '{}': {}", probePath, probeError);
            return 1;
        }
        spdlog::info("Plugin probe succeeded for '{}': found {} plugin(s)", probePath, found.size());
        return 0;
    }

    spdlog::info("ducks-native v0.7.0 (JUCE-free)");
    spdlog::info("Initialising...");

    const std::string configFile = getSingleOption(argc, argv, "--config");
    std::shared_ptr<ducks::Config> config;
    if (configFile.empty())
    {
        spdlog::warn("No --config option provided; using default configuration");
        config = std::make_shared<ducks::Config>();
    }
    else
    {
        std::string error;
        config = ducks::Config::fromFile(configFile, &error);
        if (config == nullptr)
        {
            spdlog::error("Failed to load config file '{}': {}", configFile, error);
            return 1;
        }
    }

    auto extraDirs = getRepeatedOption(argc, argv, "--extra-plugin-dir");

    spdlog::cfg::load_argv_levels(argc, argv);
    spdlog::cfg::load_env_levels();
    spdlog::cfg::helpers::load_levels(config->logLevel());

    ducks::native::MessageLoop messageLoop;
    messageLoop.setEnabled(true);
    gMessageLoop = &messageLoop;

    std::signal(SIGINT, handleSignal);
    std::signal(SIGTERM, handleSignal);
#ifdef _WIN32
    SetConsoleCtrlHandler(consoleCtrlHandler, TRUE);
#endif

    auto engine = std::make_shared<ducks::native::NativeEngine>(&messageLoop);
    engine->setUseMessageThread(true);
    engine->setConfig(config);
    engine->setExtraPluginDirectories(std::move(extraDirs));

    ducks::native::GrpcServerRunner grpcRunner;
    grpcRunner.setEngine(engine);
    grpcRunner.setConfig(config);

    // Schedule initial device/plugin startup onto the message loop once running.
    messageLoop.postAsync([engine, &grpcRunner]() {
        engine->StartAndLoad(2, 2);
        grpcRunner.start();
    });

    messageLoop.run();

    spdlog::info("Shutting down native audio engine.");
    grpcRunner.shutdown();
    engine->shutdown();
    engine.reset();
    gMessageLoop = nullptr;
    return 0;
}
