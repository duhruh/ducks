#include <algorithm>
#include <chrono>
#include <cstdlib>
#include <filesystem>
#include <fstream>
#include <optional>
#include <string>
#include <thread>
#include <vector>

#ifdef _WIN32
#ifndef WIN32_LEAN_AND_MEAN
#define WIN32_LEAN_AND_MEAN
#endif
#include <windows.h>
#endif

#include <gtest/gtest.h>

#include "audio/native/types.h"
#include "audio/native/vst3/plugin_registry.h"
#include "audio/native/vst3/vst3_host.h"
#include "audio/native/vst3/vst3_scanner.h"
#include "audio/proto/v1/audio/audio.pb.h"

namespace ducks::native
{
    namespace
    {
        [[nodiscard]] bool pathExistsClean(const std::filesystem::path &p)
        {
            std::error_code ec;
            return !p.empty() && std::filesystem::exists(p, ec);
        }

        [[nodiscard]] std::optional<std::filesystem::path> findRunfileByRelPath(
            const char *envVar,
            std::string_view relPath)
        {
            if (envVar != nullptr)
            {
                if (const char *envPath = std::getenv(envVar);
                    envPath != nullptr && *envPath != '\0')
                {
                    if (pathExistsClean(envPath))
                    {
                        std::error_code ec;
                        return std::filesystem::absolute(envPath, ec);
                    }
                }
            }

            if (pathExistsClean(relPath))
            {
                std::error_code ec;
                return std::filesystem::absolute(relPath, ec);
            }

            auto checkBaseDir = [&](const char *envName) -> std::optional<std::filesystem::path> {
                const char *val = std::getenv(envName);
                if (val == nullptr || *val == '\0')
                {
                    return std::nullopt;
                }
                const std::filesystem::path base(val);
                const std::filesystem::path candidates[] = {
                    base / "_main" / relPath,
                    base / "ducks" / relPath,
                    base / relPath,
                };
                for (const auto &c : candidates)
                {
                    if (pathExistsClean(c))
                    {
                        return c;
                    }
                }
                return std::nullopt;
            };

            if (auto p = checkBaseDir("TEST_SRCDIR"))
            {
                return p;
            }
            if (auto p = checkBaseDir("RUNFILES_DIR"))
            {
                return p;
            }

#ifdef _WIN32
            wchar_t exeBuf[MAX_PATH * 4]{};
            const DWORD len = GetModuleFileNameW(nullptr, exeBuf, static_cast<DWORD>(std::size(exeBuf)));
            if (len > 0 && len < std::size(exeBuf))
            {
                const std::filesystem::path exePath(exeBuf);
                const std::filesystem::path exeDir = exePath.parent_path();
                const std::filesystem::path runfilesDir = std::filesystem::path(exePath.wstring() + L".runfiles");
                const std::filesystem::path fileName = std::filesystem::path(relPath).filename();
                const std::filesystem::path exeCandidates[] = {
                    exeDir / fileName,
                    runfilesDir / "_main" / relPath,
                    runfilesDir / "ducks" / relPath,
                    runfilesDir / relPath,
                };
                for (const auto &c : exeCandidates)
                {
                    if (pathExistsClean(c))
                    {
                        return c;
                    }
                }
            }
#endif

            if (const char *manifest = std::getenv("RUNFILES_MANIFEST_FILE");
                manifest != nullptr && *manifest != '\0')
            {
                std::ifstream in(manifest);
                std::string line;
                while (std::getline(in, line))
                {
                    const size_t space = line.find(' ');
                    if (space == std::string::npos)
                    {
                        continue;
                    }
                    std::string logical = line.substr(0, space);
                    std::replace(logical.begin(), logical.end(), '\\', '/');
                    if (logical.size() >= relPath.size() &&
                        logical.compare(logical.size() - relPath.size(), relPath.size(), relPath) == 0)
                    {
                        std::string physical = line.substr(space + 1);
                        while (!physical.empty() &&
                               (physical.back() == '\r' || physical.back() == '\n'))
                        {
                            physical.pop_back();
                        }
                        if (pathExistsClean(physical))
                        {
                            return std::filesystem::path(physical);
                        }
                    }
                }
            }

            return std::nullopt;
        }

        [[nodiscard]] std::optional<std::filesystem::path> findTestPluginPath()
        {
            constexpr std::string_view kVst3Rel = "audio/native/vst3/test_gain.vst3";
            constexpr std::string_view kDllRel = "audio/native/vst3/test_gain_dll.dll";

            // Retry briefly in case Windows Defender momentarily scans the freshly linked DLL/VST3.
            for (int attempt = 0; attempt < 10; ++attempt)
            {
                if (auto vst3 = findRunfileByRelPath("TEST_VST3_PATH", kVst3Rel))
                {
                    return vst3;
                }
                if (auto dll = findRunfileByRelPath("TEST_VST3_DLL_PATH", kDllRel))
                {
                    std::error_code ec;
                    const char *tmpEnv = std::getenv("TEST_TMPDIR");
                    const std::filesystem::path tmpDir =
                        (tmpEnv != nullptr && *tmpEnv != '\0')
                            ? std::filesystem::path(tmpEnv)
                            : std::filesystem::temp_directory_path(ec);
                    const std::filesystem::path stagedDir = tmpDir / "ducks_test_vst3";
                    std::filesystem::create_directories(stagedDir, ec);
                    const std::filesystem::path staged = stagedDir / "test_gain.vst3";
                    std::filesystem::copy_file(*dll, staged,
                                               std::filesystem::copy_options::overwrite_existing, ec);
                    if (!ec && pathExistsClean(staged))
                    {
                        return staged;
                    }
                }
                std::this_thread::sleep_for(std::chrono::milliseconds(50));
            }
            return std::nullopt;
        }

        AudioBuffer makeConstantStereoBuffer(int numSamples, float value)
        {
            AudioBuffer buf(2, numSamples);
            for (int ch = 0; ch < 2; ++ch)
            {
                float *dst = buf.getWritePointer(ch);
                std::fill(dst, dst + numSamples, value);
            }
            return buf;
        }

        TEST(Vst3HostTest, ScanInstantiateProcessParameterAndStateRoundTrip)
        {
            const auto pluginPathOpt = findTestPluginPath();
            ASSERT_TRUE(pluginPathOpt.has_value()) << "Could not locate test_gain.vst3 in runfiles";

            const std::filesystem::path pluginDir = pluginPathOpt->parent_path();

            Vst3Scanner scanner;
            const auto descriptions = scanner.scanDirectories({pluginDir.string()}, {".vst3"});
            auto it = std::find_if(descriptions.begin(), descriptions.end(),
                                   [](const PluginDescription &d) { return d.name == "Ducks Test Gain"; });
            ASSERT_NE(it, descriptions.end()) << "Vst3Scanner did not discover 'Ducks Test Gain'";

            const PluginDescription desc = *it;
            EXPECT_EQ(desc.pluginFormatName, "VST3");
            EXPECT_EQ(desc.manufacturerName, "Ducks Audio");
            EXPECT_FALSE(desc.isInstrument);
            EXPECT_FALSE(desc.classIdHex.empty());
            EXPECT_GT(desc.uniqueId, 0);

            std::string err;
            auto module = scanner.getOrLoadModule(desc.fileOrIdentifier, &err);
            ASSERT_NE(module, nullptr) << err;

            auto classInfo = scanner.findClassInfo(desc.fileOrIdentifier, desc.classIdHex, &err);
            ASSERT_TRUE(classInfo.has_value()) << err;

            auto proc1 = Vst3Processor::create(module, *classInfo, desc, &err);
            ASSERT_NE(proc1, nullptr) << err;

            proc1->prepare(48000.0, 256);
            EXPECT_EQ(proc1->getNumInputChannels(), 2);
            EXPECT_EQ(proc1->getNumOutputChannels(), 2);

            // Inspect reported parameters.
            const auto params = proc1->getParameters();
            ASSERT_EQ(params.size(), 1u);
            EXPECT_EQ(params[0].name, "Gain");
            EXPECT_EQ(params[0].paramId, 100u);
            EXPECT_NEAR(params[0].defaultValue, 0.5f, 1e-5f);
            EXPECT_NEAR(params[0].value, 0.5f, 1e-5f);
            EXPECT_TRUE(params[0].isAutomatable);

            // Default gain (0.5): 1.0f -> 0.5f.
            AudioBuffer audio = makeConstantStereoBuffer(256, 1.0f);
            MidiBuffer midi;
            proc1->process(audio, midi);
            for (int ch = 0; ch < 2; ++ch)
            {
                for (int i = 0; i < 256; ++i)
                {
                    ASSERT_NEAR(audio.getSample(ch, i), 0.5f, 1e-5f);
                }
            }

            // Update parameter by name to 0.25 -> 1.0f -> 0.25f.
            ASSERT_TRUE(proc1->setParameterByName("Gain", 0.25f));
            audio = makeConstantStereoBuffer(256, 1.0f);
            proc1->process(audio, midi);
            for (int ch = 0; ch < 2; ++ch)
            {
                for (int i = 0; i < 256; ++i)
                {
                    ASSERT_NEAR(audio.getSample(ch, i), 0.25f, 1e-5f);
                }
            }

            // Snapshot state and restore into a fresh second instance.
            const std::string savedState = proc1->getStateBase64();
            ASSERT_FALSE(savedState.empty());

            auto proc2 = Vst3Processor::create(module, *classInfo, desc, &err);
            ASSERT_NE(proc2, nullptr) << err;
            proc2->prepare(48000.0, 256);

            // Fresh instance should start at default 0.5f before restore.
            AudioBuffer freshAudio = makeConstantStereoBuffer(256, 1.0f);
            proc2->process(freshAudio, midi);
            EXPECT_NEAR(freshAudio.getSample(0, 0), 0.5f, 1e-5f);

            ASSERT_TRUE(proc2->setStateBase64(savedState));
            AudioBuffer restoredAudio = makeConstantStereoBuffer(256, 1.0f);
            proc2->process(restoredAudio, midi);
            for (int ch = 0; ch < 2; ++ch)
            {
                for (int i = 0; i < 256; ++i)
                {
                    ASSERT_NEAR(restoredAudio.getSample(ch, i), 0.25f, 1e-5f);
                }
            }

            const auto restoredParams = proc2->getParameters();
            ASSERT_EQ(restoredParams.size(), 1u);
            EXPECT_NEAR(restoredParams[0].value, 0.25f, 1e-5f);
        }

        TEST(Vst3HostTest, PluginRegistryCreatesAndRestoresVst3Plugin)
        {
            const auto pluginPathOpt = findTestPluginPath();
            ASSERT_TRUE(pluginPathOpt.has_value());

            PluginRegistry registry;
            registry.scanPlugins(nullptr, {pluginPathOpt->parent_path().string()}, true);

            const auto found = registry.findPlugin("Ducks Test Gain");
            ASSERT_TRUE(found.has_value());

            auto first = registry.createInstance("Ducks Test Gain", 48000.0, 256);
            ASSERT_NE(first, nullptr);
            ASSERT_TRUE(first->setParameterByName("Gain", 0.25f));
            AudioBuffer warmup = makeConstantStereoBuffer(256, 1.0f);
            MidiBuffer midi;
            first->process(warmup, midi);
            EXPECT_NEAR(warmup.getSample(0, 0), 0.25f, 1e-5f);

            audio::proto::v1::audio::Plugin meta;
            meta.set_name("Ducks Test Gain");
            meta.set_state(PluginRegistry::captureStateBase64(*first));

            auto restored = registry.createAndRestoreInstance(meta, 48000.0, 256);
            ASSERT_NE(restored, nullptr);

            AudioBuffer out = makeConstantStereoBuffer(256, 1.0f);
            restored->process(out, midi);
            EXPECT_NEAR(out.getSample(0, 0), 0.25f, 1e-5f);
            EXPECT_NEAR(out.getSample(1, 255), 0.25f, 1e-5f);
        }
    } // namespace
} // namespace ducks::native
