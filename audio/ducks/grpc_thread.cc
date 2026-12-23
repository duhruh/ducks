#include "grpc_thread.h"

#include <grpcpp/ext/proto_server_reflection_plugin.h>
#include <grpcpp/health_check_service_interface.h>

#include "spdlog/spdlog.h"

namespace ducks
{
    GrpcThread::GrpcThread() : juce::Thread("Duck GRPC Thread") {}

    GrpcThread::~GrpcThread()
    {
        shutdownServer();
    }

    void GrpcThread::setDucks(std::shared_ptr<Ducks> d)
    {
        this->service.setDucks(std::move(d));
    }

    void GrpcThread::setConfig(std::shared_ptr<Config> c)
    {
        this->cfg = std::move(c);
    }

    void GrpcThread::shutdownServer()
    {
        shuttingDown.store(true);
        {
            std::lock_guard<std::mutex> lock(serverMutex);
            if (server != nullptr)
            {
                spdlog::info("Shutting down gRPC server");
                server->Shutdown();
            }
        }
        stopThread(5000);
    }

    void GrpcThread::run()
    {
        if (cfg == nullptr)
        {
            spdlog::error("Cannot start gRPC thread: config is null");
            return;
        }

        const std::string host = cfg->serverHost();
        spdlog::info("Starting gRPC thread on {0}", host);

        grpc::EnableDefaultHealthCheckService(true);
        grpc::reflection::InitProtoReflectionServerBuilderPlugin();
        grpc::ServerBuilder builder;
        builder.AddListeningPort(host, grpc::InsecureServerCredentials());
        builder.RegisterService(&service);

        auto builtServer = builder.BuildAndStart();
        if (builtServer == nullptr)
        {
            spdlog::error("Failed to start gRPC server on {0}", host);
            return;
        }

        grpc::Server *serverPtr = nullptr;
        bool shouldShutdownImmediately = false;
        {
            std::lock_guard<std::mutex> lock(serverMutex);
            if (shuttingDown.load())
            {
                shouldShutdownImmediately = true;
            }
            server = std::move(builtServer);
            serverPtr = server.get();
        }

        if (shouldShutdownImmediately)
        {
            serverPtr->Shutdown();
        }
        else
        {
            spdlog::info("Server listening on {0}", host);
        }

        serverPtr->Wait();

        {
            std::lock_guard<std::mutex> lock(serverMutex);
            server.reset();
        }
        spdlog::info("gRPC thread stopped");
    }
} // namespace ducks
