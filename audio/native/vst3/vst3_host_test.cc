#include <algorithm>
#include <cstdlib>
#include <filesystem>
#include <fstream>
#include <optional>
#include <string>
#include <vector>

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
        [[nodiscard]] std::optional<std::filesystem::path> findTestPluginPath()
        {
            std::error_code ec;
            if (const char *envPath = std::getenv("TEST_VST3_PATH");
                envPath != nullptr && *envPath != '\0')
            {
                if (std::filesystem::exists(envPath, ec))
                {
                    return std::filesystem::absolute(envPath, ec);
                }
            }

            constexpr const char *kRelPath = "audio/native/vst3/test_gain.vst3";

            if (std::filesystem::exists(kRelPath, ec))
            {
                return std::filesystem::absolute(kRelPath, ec);
            }

            auto checkBaseDir = [&](const char *envName) -> std::optional<std::filesystem::path> {
                const char *val = std::getenv(envName);
                if (val == nullptr || *val == '\0')
                {
                    return std::nullopt;
                }
                const std::filesystem::path base(val);
                const std::filesystem::path candidates[] = {
                    base / "_main" / kRelPath,
                    base / "ducks" / kRelPath,
                    base / kRelPath,
                };
                for (const auto &c : candidates)
                {
                    if (std::filesystem::exists(c, ec))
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
                    const std::string logical = line.substr(0, space);
                    if (logical.size() >= std::string_view(kRelPath).size() &&
                        logical.compare(logical.size() - std::string_view(kRelPath).size(),
                                        std::string_view(kRelPath).size(),
                                        kRelPath) == 0)
                    {
                        std::string physical = line.substr(space + 1);
                        while (!physical.empty() &&
                               (physical.back() == '\r' || physical.back() == '\n'))
                        {
                            physical.pop_back();
                        }
                        if (std::filesystem::exists(physical, ec))
                        {
                            return std::filesystem::path(physical);
                        }
                    }
                }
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
