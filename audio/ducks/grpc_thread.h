#ifndef DUCK_GRPC_THREAD_H
#define DUCK_GRPC_THREAD_H

#include <atomic>
#include <memory>
#include <mutex>

#include <grpcpp/grpcpp.h>
#include <juce_core/juce_core.h>
#include <juce_events/juce_events.h>

#include "config.h"
#include "ducks.h"
#include "ducks_server.h"

namespace ducks
{
    class GrpcThread : public juce::Thread
    {
    private:
        std::mutex serverMutex;
        std::unique_ptr<grpc::Server> server;
        std::atomic<bool> shuttingDown{false};

    public:
        DucksServiceImpl service;
        std::shared_ptr<Config> cfg;

        GrpcThread();
        ~GrpcThread() override;

        void setDucks(std::shared_ptr<Ducks> d);
        void setConfig(std::shared_ptr<Config> cfg);
        void shutdownServer();
        void run() override;
    };
} // namespace ducks

#endif
