#include <grpcpp/grpcpp.h>
#include <grpcpp/health_check_service_interface.h>
#include <grpcpp/ext/proto_server_reflection_plugin.h>

#include "spdlog/spdlog.h"

#include "grpc_thread.h"

namespace ducks
{
    GrpcThread::GrpcThread() : juce::Thread("Duck GRPC Thread") {}

    void GrpcThread::setDucks(std::shared_ptr<Ducks> d)
    {
        this->service.setDucks(d);
    }
    void GrpcThread::setConfig(std::shared_ptr<Config> cfg)
    {
        this->cfg = cfg;
    }
    void GrpcThread::run()
    {
        spdlog::info("Starting GRPC thread");

        grpc::EnableDefaultHealthCheckService(true);
        grpc::reflection::InitProtoReflectionServerBuilderPlugin();
        grpc::ServerBuilder builder;
        // Listen on the given address without any authentication mechanism.
        builder.AddListeningPort(this->cfg->serverHost(), grpc::InsecureServerCredentials());
        // Register "service" as the instance through which we'll communicate with
        // clients. In this case it corresponds to an *synchronous* service.
        builder.RegisterService(&service);
        // Finally assemble the server.
        std::unique_ptr<grpc::Server> server(builder.BuildAndStart());
        spdlog::info("Server listening on {0}", this->cfg->serverHost());

        // Wait for the server to shutdown. Note that some other thread must be
        // responsible for shutting down the server for this call to ever return.
        server->Wait();
    }
} // namespace ducks