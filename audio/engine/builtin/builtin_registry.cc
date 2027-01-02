#include "audio/engine/builtin/builtin_registry.h"

#include "audio/engine/builtin/compressor_processor.h"
#include "audio/engine/builtin/deesser_processor.h"
#include "audio/engine/builtin/denoise_processor.h"
#include "audio/engine/builtin/eq_processor.h"
#include "audio/engine/builtin/gate_processor.h"
#include "audio/engine/builtin/limiter_processor.h"
#include "audio/engine/builtin/utility_processor.h"

namespace ducks::native::builtin
{
    namespace
    {
        [[nodiscard]] std::unique_ptr<BuiltinDspNode> makeByName(std::string_view name)
        {
            if (name == DenoiseProcessor::kName)
                return std::make_unique<DenoiseProcessor>();
            if (name == GateProcessor::kName)
                return std::make_unique<GateProcessor>();
            if (name == EqProcessor::kName)
                return std::make_unique<EqProcessor>();
            if (name == CompressorProcessor::kName)
                return std::make_unique<CompressorProcessor>();
            if (name == DeEsserProcessor::kName)
                return std::make_unique<DeEsserProcessor>();
            if (name == LimiterProcessor::kName)
                return std::make_unique<LimiterProcessor>();
            if (name == UtilityProcessor::kName)
                return std::make_unique<UtilityProcessor>();
            return nullptr;
        }
    } // namespace

    std::vector<PluginDescription> listBuiltinDescriptions()
    {
        static const std::vector<PluginDescription> kDescriptions = []() {
            const char *kNames[] = {
                DenoiseProcessor::kName,
                GateProcessor::kName,
                EqProcessor::kName,
                CompressorProcessor::kName,
                DeEsserProcessor::kName,
                LimiterProcessor::kName,
                UtilityProcessor::kName,
            };
            std::vector<PluginDescription> out;
            out.reserve(sizeof(kNames) / sizeof(kNames[0]));
            for (const char *name : kNames)
            {
                if (auto instance = makeByName(name))
                {
                    PluginDescription desc;
                    instance->fillInPluginDescription(desc);
                    out.push_back(std::move(desc));
                }
            }
            return out;
        }();
        return kDescriptions;
    }

    std::optional<PluginDescription> findBuiltinDescription(std::string_view name)
    {
        for (const auto &desc : listBuiltinDescriptions())
        {
            if (desc.name == name)
            {
                return desc;
            }
        }
        return std::nullopt;
    }

    std::unique_ptr<AudioProcessor> createBuiltinInstance(
        std::string_view name,
        double sampleRate,
        int blockSize)
    {
        auto instance = makeByName(name);
        if (instance != nullptr)
        {
            instance->prepare(sampleRate > 1.0 ? sampleRate : 48000.0, blockSize > 0 ? blockSize : 512);
        }
        return instance;
    }
} // namespace ducks::native::builtin
