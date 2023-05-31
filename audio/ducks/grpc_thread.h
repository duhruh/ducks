#ifndef DUCK_GRPC_THREAD_H
#define DUCK_GRPC_THREAD_H
#include <memory>

#include <juce_core/juce_core.h>
#include <juce_events/juce_events.h>

#include "ducks.h"
#include "ducks_server.h"
#include "config.h"

namespace ducks
{
    class GrpcThread : public juce::Thread
    {
    public:
        DucksServiceImpl service;
        std::shared_ptr<Config> cfg;

        GrpcThread();

        void setDucks(std::shared_ptr<Ducks> d);
        void setConfig(std::shared_ptr<Config> cfg);
        void run() override;
    };
} // namespace ducks
#endif