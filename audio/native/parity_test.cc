// Side-by-side differential gRPC parity test spawning the real legacy JUCE
// binary (//audio/ducks:main) and the real JUCE-free native binary
// (//audio/native:main) on two free local ports and verifying matching RPC
// behavior over real gRPC channels.

#include <chrono>
#include <cstdlib>
#include <filesystem>
#include <fstream>
#include <memory>
#include <set>
#include <string>
#include <thread>

#ifdef _WIN32
#ifndef WIN32_LEAN_AND_MEAN
#define WIN32_LEAN_AND_MEAN
#endif
#include <winsock2.h>
#include <ws2tcpip.h>
#include <windows.h>
#endif

#include <grpcpp/grpcpp.h>
#include <gtest/gtest.h>

#include "audio/proto/v1/audio/audio.grpc.pb.h"
#include "audio/proto/v1/audio/audio.pb.h"

namespace
{
    namespace pb = audio::proto::v1::audio;

#ifdef _WIN32
    int allocateFreePort()
    {
        WSADATA wsa{};
        WSAStartup(MAKEWORD(2, 2), &wsa);
        SOCKET s = socket(AF_INET, SOCK_STREAM, IPPROTO_TCP);
        if (s == INVALID_SOCKET)
        {
            return 0;
        }
        sockaddr_in addr{};
        addr.sin_family = AF_INET;
        addr.sin_addr.s_addr = htonl(INADDR_LOOPBACK);
        addr.sin_port = 0;
        int port = 0;
        if (bind(s, reinterpret_cast<sockaddr *>(&addr), sizeof(addr)) == 0)
        {
            int len = sizeof(addr);
            if (getsockname(s, reinterpret_cast<sockaddr *>(&addr), &len) == 0)
            {
                port = ntohs(addr.sin_port);
            }
        }
        closesocket(s);
        return port;
    }

    std::wstring utf8ToWide(const std::string &s)
    {
        if (s.empty())
        {
            return {};
        }
        const int needed = MultiByteToWideChar(CP_UTF8, 0, s.data(), static_cast<int>(s.size()), nullptr, 0);
        std::wstring out(static_cast<size_t>(needed), L'\0');
        MultiByteToWideChar(CP_UTF8, 0, s.data(), static_cast<int>(s.size()), out.data(), needed);
        return out;
    }

    struct SpawnedEngine
    {
        HANDLE processHandle = nullptr;
        std::filesystem::path tempConfigPath;
        std::string endpoint;
        std::unique_ptr<pb::Audio::Stub> stub;

        ~SpawnedEngine()
        {
            if (processHandle != nullptr)
            {
                TerminateProcess(processHandle, 0);
                WaitForSingleObject(processHandle, 3000);
                CloseHandle(processHandle);
                processHandle = nullptr;
            }
            std::error_code ec;
            if (!tempConfigPath.empty())
            {
                std::filesystem::remove(tempConfigPath, ec);
            }
        }
    };

    bool spawnEngineProcess(const char *envVar,
                            const std::string &tag,
                            SpawnedEngine &out)
    {
        const char *exeEnv = std::getenv(envVar);
        if (exeEnv == nullptr || *exeEnv == '\0')
        {
            ADD_FAILURE() << "Missing env var " << envVar;
            return false;
        }
        std::error_code ec;
        const auto exePath = std::filesystem::absolute(exeEnv, ec);
        if (!std::filesystem::exists(exePath, ec))
        {
            ADD_FAILURE() << "Engine binary does not exist: " << exePath.string();
            return false;
        }

        const int port = allocateFreePort();
        if (port <= 0)
        {
            ADD_FAILURE() << "Failed to allocate ephemeral TCP port";
            return false;
        }
        out.endpoint = "127.0.0.1:" + std::to_string(port);

        const auto tmpDir = std::filesystem::temp_directory_path(ec);
        out.tempConfigPath = tmpDir / ("ducks_parity_" + tag + "_" + std::to_string(port) + ".toml");
        {
            std::ofstream cfg(out.tempConfigPath);
            cfg << "[server]\n"
                << "host = \"" << out.endpoint << "\"\n\n"
                << "[plugin]\n"
                << "directories = []\n"
                << "extensions = [\".vst3\"]\n\n"
                << "[log]\n"
                << "level = \"warn\"\n";
        }

        std::wstring cmdLine = L"\"" + exePath.wstring() + L"\" --config=\"" + out.tempConfigPath.wstring() + L"\"";
        STARTUPINFOW si{};
        si.cb = sizeof(si);
        PROCESS_INFORMATION pi{};
        if (!CreateProcessW(nullptr,
                            cmdLine.data(),
                            nullptr,
                            nullptr,
                            FALSE,
                            CREATE_NO_WINDOW,
                            nullptr,
                            nullptr,
                            &si,
                            &pi))
        {
            ADD_FAILURE() << "CreateProcessW failed for " << exePath.string() << " err=" << GetLastError();
            return false;
        }
        CloseHandle(pi.hThread);
        out.processHandle = pi.hProcess;

        auto channel = grpc::CreateChannel(out.endpoint, grpc::InsecureChannelCredentials());
        out.stub = pb::Audio::NewStub(channel);

        // Wait up to 20s for the engine's gRPC server to answer ListGraphs.
        const auto deadline = std::chrono::steady_clock::now() + std::chrono::seconds(20);
        while (std::chrono::steady_clock::now() < deadline)
        {
            grpc::ClientContext ctx;
            ctx.set_deadline(std::chrono::system_clock::now() + std::chrono::milliseconds(500));
            pb::ListGraphsRequest req;
            pb::ListGraphsResponse resp;
            if (out.stub->ListGraphs(&ctx, req, &resp).ok())
            {
                return true;
            }
            std::this_thread::sleep_for(std::chrono::milliseconds(150));
        }

        ADD_FAILURE() << "Timed out waiting for " << tag << " engine on " << out.endpoint;
        return false;
    }

    pb::AudioProcessorGraph makeVoiceTestGraph()
    {
        pb::AudioProcessorGraph g;
        g.set_id("parity_chain");

        auto *in = g.add_nodes();
        in->set_id("in");
        in->set_type(pb::AudioProcessorGraph::Node::InputAudio);

        auto *eq = g.add_nodes();
        eq->set_id("eq");
        eq->set_type(pb::AudioProcessorGraph::Node::Plugin);
        eq->mutable_instance()->set_name("Ducks EQ");

        auto *comp = g.add_nodes();
        comp->set_id("comp");
        comp->set_type(pb::AudioProcessorGraph::Node::Plugin);
        comp->mutable_instance()->set_name("Ducks Comp");

        auto *out = g.add_nodes();
        out->set_id("out");
        out->set_type(pb::AudioProcessorGraph::Node::OutputAudio);

        auto addConn = [&](const char *from, int fromCh, const char *to, int toCh) {
            auto *c = g.add_connections();
            c->mutable_from()->set_nodeid(from);
            c->mutable_from()->set_channel(fromCh);
            c->mutable_to()->set_nodeid(to);
            c->mutable_to()->set_channel(toCh);
        };
        addConn("in", 0, "eq", 0);
        addConn("in", 1, "eq", 1);
        addConn("eq", 0, "comp", 0);
        addConn("eq", 1, "comp", 1);
        addConn("comp", 0, "out", 0);
        addConn("comp", 1, "out", 1);
        return g;
    }

    TEST(GrpcParityTest, RealJuceAndNativeBinariesMatchAcrossRpcSurface)
    {
        SpawnedEngine juceProc;
        SpawnedEngine nativeProc;
        ASSERT_TRUE(spawnEngineProcess("JUCE_ENGINE_BIN", "juce", juceProc));
        ASSERT_TRUE(spawnEngineProcess("NATIVE_ENGINE_BIN", "native", nativeProc));

        // 1. ListPlugins — all 7 Ducks built-ins must match identically.
        {
            grpc::ClientContext ctxJ, ctxN;
            pb::ListPluginsRequest req;
            pb::ListPluginsResponse respJ, respN;
            ASSERT_TRUE(juceProc.stub->ListPlugins(&ctxJ, req, &respJ).ok());
            ASSERT_TRUE(nativeProc.stub->ListPlugins(&ctxN, req, &respN).ok());

            std::set<std::string> namesJ, namesN;
            for (const auto &p : respJ.plugins())
            {
                if (p.pluginformatname() == "Ducks")
                {
                    namesJ.insert(p.name());
                }
            }
            for (const auto &p : respN.plugins())
            {
                if (p.pluginformatname() == "Ducks")
                {
                    namesN.insert(p.name());
                }
            }
            EXPECT_EQ(namesJ.size(), 7u);
            EXPECT_EQ(namesJ, namesN);
        }

        // 2. DescribePlugin — parameter names, labels, and defaults on "Ducks Comp" must match.
        {
            grpc::ClientContext ctxJ, ctxN;
            pb::DescribePluginRequest req;
            req.set_name("Ducks Comp");
            pb::DescribePluginResponse respJ, respN;
            ASSERT_TRUE(juceProc.stub->DescribePlugin(&ctxJ, req, &respJ).ok());
            ASSERT_TRUE(nativeProc.stub->DescribePlugin(&ctxN, req, &respN).ok());

            EXPECT_EQ(respJ.plugin().name(), respN.plugin().name());
            EXPECT_EQ(respJ.plugin().pluginformatname(), respN.plugin().pluginformatname());
            ASSERT_EQ(respJ.plugin().parameters_size(), respN.plugin().parameters_size());
            for (int i = 0; i < respJ.plugin().parameters_size(); ++i)
            {
                EXPECT_EQ(respJ.plugin().parameters(i).name(), respN.plugin().parameters(i).name());
                EXPECT_EQ(respJ.plugin().parameters(i).label(), respN.plugin().parameters(i).label());
                EXPECT_NEAR(respJ.plugin().parameters(i).defaultvalue(),
                            respN.plugin().parameters(i).defaultvalue(), 1e-3f);
            }
        }

        // 3. CreateGraph -> EnableGraph -> GetCurrentGraph -> SetPluginParameter -> GetNodeMeters -> MicCheck -> StopGraph
        const auto graph = makeVoiceTestGraph();
        {
            grpc::ClientContext ctxJ, ctxN;
            pb::CreateGraphRequest req;
            *req.mutable_graph() = graph;
            pb::CreateGraphResponse respJ, respN;
            ASSERT_TRUE(juceProc.stub->CreateGraph(&ctxJ, req, &respJ).ok());
            ASSERT_TRUE(nativeProc.stub->CreateGraph(&ctxN, req, &respN).ok());
            EXPECT_EQ(respJ.graph().id(), respN.graph().id());
        }
        {
            grpc::ClientContext ctxJ, ctxN;
            pb::EnableGraphRequest req;
            req.mutable_graph()->set_id("parity_chain");
            pb::EnableGraphResponse respJ, respN;
            ASSERT_TRUE(juceProc.stub->EnableGraph(&ctxJ, req, &respJ).ok());
            ASSERT_TRUE(nativeProc.stub->EnableGraph(&ctxN, req, &respN).ok());
        }
        {
            grpc::ClientContext ctxJ, ctxN;
            pb::GetCurrentGraphRequest req;
            pb::GetCurrentGraphResponse respJ, respN;
            ASSERT_TRUE(juceProc.stub->GetCurrentGraph(&ctxJ, req, &respJ).ok());
            ASSERT_TRUE(nativeProc.stub->GetCurrentGraph(&ctxN, req, &respN).ok());
            EXPECT_EQ(respJ.graph().id(), respN.graph().id());
            EXPECT_EQ(respJ.graph().nodes_size(), respN.graph().nodes_size());
            EXPECT_EQ(respJ.graph().connections_size(), respN.graph().connections_size());
        }
        {
            grpc::ClientContext ctxJ, ctxN;
            pb::SetPluginParameterRequest req;
            req.set_nodeid("parity_chain.comp");
            req.mutable_parameter()->set_name("Threshold");
            req.mutable_parameter()->set_value(0.4f);
            pb::SetPluginParameterResponse respJ, respN;
            ASSERT_TRUE(juceProc.stub->SetPluginParameter(&ctxJ, req, &respJ).ok());
            ASSERT_TRUE(nativeProc.stub->SetPluginParameter(&ctxN, req, &respN).ok());
        }
        {
            grpc::ClientContext ctxJ, ctxN;
            pb::GetNodeMetersRequest req;
            req.set_graphid("parity_chain");
            pb::NodeMetersResponse respJ, respN;
            ASSERT_TRUE(juceProc.stub->GetNodeMeters(&ctxJ, req, &respJ).ok());
            ASSERT_TRUE(nativeProc.stub->GetNodeMeters(&ctxN, req, &respN).ok());
            EXPECT_EQ(respJ.nodes_size(), respN.nodes_size());
        }
        {
            grpc::ClientContext ctxJ, ctxN;
            pb::MicCheckRequest req;
            req.set_action(pb::MIC_CHECK_RECORD);
            pb::MicCheckResponse respJ, respN;
            ASSERT_TRUE(juceProc.stub->MicCheckControl(&ctxJ, req, &respJ).ok());
            ASSERT_TRUE(nativeProc.stub->MicCheckControl(&ctxN, req, &respN).ok());
            EXPECT_EQ(respJ.phase(), respN.phase());
        }
        {
            grpc::ClientContext ctxJ, ctxN;
            pb::StopGraphRequest req;
            pb::StopGraphResponse respJ, respN;
            ASSERT_TRUE(juceProc.stub->StopGraph(&ctxJ, req, &respJ).ok());
            ASSERT_TRUE(nativeProc.stub->StopGraph(&ctxN, req, &respN).ok());
        }
    }
#endif
} // namespace
