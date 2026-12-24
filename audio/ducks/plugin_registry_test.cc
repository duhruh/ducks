#include "plugin_registry.h"

#include <algorithm>
#include <filesystem>
#include <fstream>
#include <string>
#include <vector>

#include <gtest/gtest.h>

namespace ducks
{
    namespace
    {
        class TempDirGuard final
        {
        public:
            explicit TempDirGuard(const std::string &name)
                : path(std::filesystem::temp_directory_path() / name)
            {
                std::error_code ec;
                std::filesystem::remove_all(path, ec);
                std::filesystem::create_directories(path, ec);
            }

            ~TempDirGuard()
            {
                std::error_code ec;
                std::filesystem::remove_all(path, ec);
            }

            std::filesystem::path path;
        };

        void writeDummyFile(const std::filesystem::path &filePath)
        {
            std::filesystem::create_directories(filePath.parent_path());
            std::ofstream out(filePath, std::ios::binary);
            out << "not a real vst3";
        }

        TEST(PluginRegistryTest, CollectsExtraDirsDeduplicatesAndSkipsBundleInternals)
        {
            TempDirGuard root("ducks_plugin_registry_test_collect");
            const auto primaryDir = root.path / "primary";
            const auto extraDir = root.path / "extra";
            const auto bundleDir = primaryDir / "MyEffect.vst3";
            const auto nestedFakeBundle = bundleDir / "Contents" / "x86_64-win" / "Inner.vst3";
            const auto extraSingleFile = extraDir / "Standalone.vst3";

            writeDummyFile(nestedFakeBundle);
            writeDummyFile(extraSingleFile);

            const std::string toml = "[plugin]\ndirectories = [\"" +
                                     primaryDir.generic_string() + "\"]\nextensions = [\".vst3\"]\n";
            std::string error;
            auto cfg = Config::fromString(toml, &error);
            ASSERT_NE(cfg, nullptr) << error;

            // Duplicate primaryDir in extraDirs (with trailing slash) and add extraDir.
            const std::vector<std::string> extraDirs = {
                primaryDir.generic_string() + "/",
                extraDir.generic_string(),
            };

            const auto files = PluginRegistry::collectPluginFiles(*cfg, extraDirs);
            ASSERT_EQ(files.size(), 2u);

            const bool hasBundle = std::any_of(files.begin(), files.end(), [](const std::string &p) {
                return std::filesystem::path(p).filename() == "MyEffect.vst3";
            });
            const bool hasNested = std::any_of(files.begin(), files.end(), [](const std::string &p) {
                return std::filesystem::path(p).filename() == "Inner.vst3";
            });
            const bool hasExtra = std::any_of(files.begin(), files.end(), [](const std::string &p) {
                return std::filesystem::path(p).filename() == "Standalone.vst3";
            });

            EXPECT_TRUE(hasBundle);
            EXPECT_FALSE(hasNested);
            EXPECT_TRUE(hasExtra);
        }

        TEST(PluginRegistryTest, ProbePluginFileFailsCleanlyForMissingAndInvalidFiles)
        {
            std::vector<juce::PluginDescription> found;
            std::string error;

            EXPECT_FALSE(PluginRegistry::probePluginFile("", &found, &error));
            EXPECT_FALSE(error.empty());

            error.clear();
            EXPECT_FALSE(PluginRegistry::probePluginFile("nonexistent_ducks_plugin_12345.vst3", &found, &error));
            EXPECT_FALSE(error.empty());

            TempDirGuard root("ducks_plugin_registry_test_probe");
            const auto dummy = root.path / "Broken.vst3";
            writeDummyFile(dummy);

            error.clear();
            EXPECT_FALSE(PluginRegistry::probePluginFile(dummy.string(), &found, &error));
            EXPECT_FALSE(error.empty());
            EXPECT_TRUE(found.empty());
        }
    } // namespace
} // namespace ducks
