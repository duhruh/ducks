#include "config.h"

#include <cstdlib>
#include <filesystem>
#include <fstream>
#include <string>

#include <gtest/gtest.h>

namespace ducks
{
    namespace
    {
        void setTestEnv(const char *name, const char *value)
        {
#ifdef _WIN32
            _putenv_s(name, value);
#else
            if (value == nullptr || value[0] == '\0')
            {
                unsetenv(name);
            }
            else
            {
                setenv(name, value, 1);
            }
#endif
        }
        TEST(ConfigTest, DefaultConfigUsesSafeDefaults)
        {
            Config cfg;
            EXPECT_FALSE(cfg.isLoaded());
            EXPECT_EQ(cfg.serverHost(), "0.0.0.0:50051");
            EXPECT_EQ(cfg.logLevel(), "info");
            EXPECT_TRUE(cfg.pluginDirectories().empty());
            EXPECT_EQ(cfg.pluginDirectory(), "");
            ASSERT_EQ(cfg.pluginExtensions().size(), 1u);
            EXPECT_EQ(cfg.pluginExtensions()[0], ".vst3");
            EXPECT_EQ(cfg.pluginExtension(), ".vst3");
        }

        TEST(ConfigTest, ParsesValidTomlWithLegacyKeys)
        {
            const std::string tomlContent = R"(
[server]
host = "127.0.0.1:6000"

[plugin]
directory = "C:\\Plugins\\Legacy"
extension = ".DLL"

[log]
level = "debug"
)";
            std::string error;
            auto cfg = Config::fromString(tomlContent, &error);
            ASSERT_NE(cfg, nullptr) << error;
            EXPECT_TRUE(cfg->isLoaded());
            EXPECT_EQ(cfg->serverHost(), "127.0.0.1:6000");
            EXPECT_EQ(cfg->logLevel(), "debug");
            ASSERT_EQ(cfg->pluginDirectories().size(), 1u);
            EXPECT_EQ(cfg->pluginDirectories()[0], "C:\\Plugins\\Legacy");
            EXPECT_EQ(cfg->pluginDirectory(), "C:\\Plugins\\Legacy");
            ASSERT_EQ(cfg->pluginExtensions().size(), 1u);
            EXPECT_EQ(cfg->pluginExtensions()[0], ".dll");
            EXPECT_EQ(cfg->pluginExtension(), ".dll");
        }

        TEST(ConfigTest, ParsesMultipleDirectoriesAndExtensions)
        {
            const std::string tomlContent = R"(
[plugin]
directories = ["C:\\VST3", "C:\\VST3\\Extra"]
extensions = [".vst3", "lv2", ".VST3"]
)";
            std::string error;
            auto cfg = Config::fromString(tomlContent, &error);
            ASSERT_NE(cfg, nullptr) << error;
            EXPECT_EQ(cfg->serverHost(), "0.0.0.0:50051");
            EXPECT_EQ(cfg->logLevel(), "info");

            const auto dirs = cfg->pluginDirectories();
            ASSERT_EQ(dirs.size(), 2u);
            EXPECT_EQ(dirs[0], "C:\\VST3");
            EXPECT_EQ(dirs[1], "C:\\VST3\\Extra");

            const auto exts = cfg->pluginExtensions();
            ASSERT_EQ(exts.size(), 2u);
            EXPECT_EQ(exts[0], ".vst3");
            EXPECT_EQ(exts[1], ".lv2");
        }

        TEST(ConfigTest, MissingSectionsReturnDefaults)
        {
            std::string error;
            auto cfg = Config::fromString("# empty config\n", &error);
            ASSERT_NE(cfg, nullptr) << error;
            EXPECT_EQ(cfg->serverHost(), "0.0.0.0:50051");
            EXPECT_EQ(cfg->logLevel(), "info");
            EXPECT_TRUE(cfg->pluginDirectories().empty());
            ASSERT_EQ(cfg->pluginExtensions().size(), 1u);
            EXPECT_EQ(cfg->pluginExtensions()[0], ".vst3");
        }

        TEST(ConfigTest, CombinesMultiAndLegacyKeysWithoutDuplicates)
        {
            const std::string tomlContent = R"(
[plugin]
directories = ["C:\\A", "C:\\B"]
directory = "C:\\C"
extensions = [".vst3"]
extension = ".dll"
)";
            std::string error;
            auto cfg = Config::fromString(tomlContent, &error);
            ASSERT_NE(cfg, nullptr) << error;
            const auto dirs = cfg->pluginDirectories();
            ASSERT_EQ(dirs.size(), 3u);
            EXPECT_EQ(dirs[0], "C:\\A");
            EXPECT_EQ(dirs[1], "C:\\B");
            EXPECT_EQ(dirs[2], "C:\\C");

            const auto exts = cfg->pluginExtensions();
            ASSERT_EQ(exts.size(), 2u);
            EXPECT_EQ(exts[0], ".vst3");
            EXPECT_EQ(exts[1], ".dll");
        }

        TEST(ConfigTest, MissingFileReturnsNullWithError)
        {
            std::string error;
            auto cfg = Config::fromFile("nonexistent_ducks_config_file_12345.toml", &error);
            EXPECT_EQ(cfg, nullptr);
            EXPECT_FALSE(error.empty());
        }

        TEST(ConfigTest, EmptyFilePathReturnsNullWithError)
        {
            std::string error;
            auto cfg = Config::fromFile("", &error);
            EXPECT_EQ(cfg, nullptr);
            EXPECT_FALSE(error.empty());
        }

        TEST(ConfigTest, LoadsValidFileFromDisk)
        {
            const auto tempPath = std::filesystem::temp_directory_path() / "ducks_config_test_valid.toml";
            {
                std::ofstream out(tempPath);
                out << "[server]\nhost = \"localhost:50052\"\n[log]\nlevel = \"warn\"\n";
            }

            std::string error;
            auto cfg = Config::fromFile(tempPath.string(), &error);
            std::error_code ec;
            std::filesystem::remove(tempPath, ec);

            ASSERT_NE(cfg, nullptr) << error;
            EXPECT_EQ(cfg->serverHost(), "localhost:50052");
            EXPECT_EQ(cfg->logLevel(), "warn");
        }

        TEST(ConfigTest, ExpandsEnvVarsAndSkipsUnsetOnesInPluginDirectories)
        {
            setTestEnv("DUCKS_TEST_VST_ROOT", "C:\\CustomUserVST3");
            setTestEnv("DUCKS_TEST_UNSET_VAR", "");

            const std::string tomlContent = R"(
[plugin]
directories = [
  "%DUCKS_TEST_VST_ROOT%\\Sub",
  "%DUCKS_TEST_UNSET_VAR%\\Skipped",
  "C:\\Static\\VST3",
]
)";
            std::string error;
            auto cfg = Config::fromString(tomlContent, &error);

            ASSERT_NE(cfg, nullptr) << error;
            const auto dirs = cfg->pluginDirectories();
            setTestEnv("DUCKS_TEST_VST_ROOT", "");
            ASSERT_EQ(dirs.size(), 2u);
            EXPECT_EQ(dirs[0], "C:\\CustomUserVST3\\Sub");
            EXPECT_EQ(dirs[1], "C:\\Static\\VST3");
        }
    } // namespace
} // namespace ducks
