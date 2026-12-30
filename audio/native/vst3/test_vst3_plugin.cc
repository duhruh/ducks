// Minimal MIT-licensed synthetic VST3 gain effect used for hermetic host tests.

#include <algorithm>
#include <atomic>
#include <cstdint>

#include "base/source/fstreamer.h"
#include "pluginterfaces/base/funknown.h"
#include "pluginterfaces/vst/ivstparameterchanges.h"
#include "pluginterfaces/vst/vstspeaker.h"
#include "pluginterfaces/vst/vsttypes.h"
#include "public.sdk/source/main/pluginfactory.h"
#include "public.sdk/source/vst/vstsinglecomponenteffect.h"

namespace ducks::native::test_plugin
{
    constexpr Steinberg::Vst::ParamID kGainParamId = 100;

    class TestGainEffect final : public Steinberg::Vst::SingleComponentEffect
    {
    public:
        TestGainEffect() = default;
        ~TestGainEffect() override = default;

        static Steinberg::FUnknown *createInstance(void * /*context*/)
        {
            return static_cast<Steinberg::Vst::IAudioProcessor *>(new TestGainEffect());
        }

        Steinberg::tresult PLUGIN_API initialize(Steinberg::FUnknown *context) override
        {
            const Steinberg::tresult res = SingleComponentEffect::initialize(context);
            if (res != Steinberg::kResultOk)
            {
                return res;
            }

            addAudioInput(STR16("Stereo In"), Steinberg::Vst::SpeakerArr::kStereo);
            addAudioOutput(STR16("Stereo Out"), Steinberg::Vst::SpeakerArr::kStereo);

            parameters.addParameter(STR16("Gain"),
                                    STR16(""),
                                    0,
                                    0.5,
                                    Steinberg::Vst::ParameterInfo::kCanAutomate,
                                    kGainParamId);
            gain_.store(0.5f, std::memory_order_relaxed);
            return Steinberg::kResultOk;
        }

        Steinberg::tresult PLUGIN_API setActive(Steinberg::TBool /*state*/) override
        {
            return Steinberg::kResultOk;
        }

        Steinberg::tresult PLUGIN_API setProcessing(Steinberg::TBool /*state*/) override
        {
            return Steinberg::kResultOk;
        }

        Steinberg::tresult PLUGIN_API setBusArrangements(
            Steinberg::Vst::SpeakerArrangement *inputs,
            Steinberg::int32 numIns,
            Steinberg::Vst::SpeakerArrangement *outputs,
            Steinberg::int32 numOuts) override
        {
            if (numIns == 1 && numOuts == 1 && inputs != nullptr && outputs != nullptr &&
                inputs[0] == outputs[0] &&
                (inputs[0] == Steinberg::Vst::SpeakerArr::kStereo ||
                 inputs[0] == Steinberg::Vst::SpeakerArr::kMono))
            {
                return SingleComponentEffect::setBusArrangements(inputs, numIns, outputs, numOuts);
            }
            return Steinberg::kResultFalse;
        }

        Steinberg::tresult PLUGIN_API process(Steinberg::Vst::ProcessData &data) override
        {
            if (data.inputParameterChanges != nullptr)
            {
                const Steinberg::int32 numParamsChanged =
                    data.inputParameterChanges->getParameterCount();
                for (Steinberg::int32 i = 0; i < numParamsChanged; ++i)
                {
                    if (auto *paramQueue = data.inputParameterChanges->getParameterData(i))
                    {
                        if (paramQueue->getParameterId() == kGainParamId)
                        {
                            const Steinberg::int32 numPoints = paramQueue->getPointCount();
                            if (numPoints > 0)
                            {
                                Steinberg::int32 sampleOffset = 0;
                                Steinberg::Vst::ParamValue value = 0.0;
                                if (paramQueue->getPoint(numPoints - 1, sampleOffset, value) ==
                                    Steinberg::kResultTrue)
                                {
                                    gain_.store(
                                        static_cast<float>(std::clamp(value, 0.0, 1.0)),
                                        std::memory_order_relaxed);
                                }
                            }
                        }
                    }
                }
            }

            if (data.numInputs <= 0 || data.numOutputs <= 0 || data.numSamples <= 0 ||
                data.inputs == nullptr || data.outputs == nullptr)
            {
                return Steinberg::kResultOk;
            }

            const float g = gain_.load(std::memory_order_relaxed);
            const Steinberg::int32 numChannels =
                std::min(data.inputs[0].numChannels, data.outputs[0].numChannels);
            for (Steinberg::int32 ch = 0; ch < numChannels; ++ch)
            {
                const float *in = data.inputs[0].channelBuffers32[ch];
                float *out = data.outputs[0].channelBuffers32[ch];
                if (in == nullptr || out == nullptr)
                {
                    continue;
                }
                for (Steinberg::int32 s = 0; s < data.numSamples; ++s)
                {
                    out[s] = in[s] * g;
                }
            }
            return Steinberg::kResultOk;
        }

        Steinberg::tresult PLUGIN_API getState(Steinberg::IBStream *state) override
        {
            if (state == nullptr)
            {
                return Steinberg::kInvalidArgument;
            }
            Steinberg::IBStreamer streamer(state, kLittleEndian);
            if (!streamer.writeFloat(gain_.load(std::memory_order_relaxed)))
            {
                return Steinberg::kResultFalse;
            }
            return Steinberg::kResultOk;
        }

        Steinberg::tresult PLUGIN_API setState(Steinberg::IBStream *state) override
        {
            if (state == nullptr)
            {
                return Steinberg::kInvalidArgument;
            }
            Steinberg::IBStreamer streamer(state, kLittleEndian);
            float savedGain = 0.5f;
            if (!streamer.readFloat(savedGain))
            {
                return Steinberg::kResultFalse;
            }
            savedGain = std::clamp(savedGain, 0.0f, 1.0f);
            gain_.store(savedGain, std::memory_order_relaxed);
            setParamNormalized(kGainParamId, static_cast<Steinberg::Vst::ParamValue>(savedGain));
            return Steinberg::kResultOk;
        }

    private:
        std::atomic<float> gain_{0.5f};
    };
} // namespace ducks::native::test_plugin

bool InitModule()
{
    return true;
}

bool DeinitModule()
{
    return true;
}

BEGIN_FACTORY("Ducks Audio",
              "https://ducks.audio",
              "mailto:dev@ducks.audio",
              Steinberg::PFactoryInfo::kUnicode)

    DEF_CLASS2(INLINE_UID(0xD0C45001, 0x4741494E, 0x54455354, 0x00000001),
               Steinberg::PClassInfo::kManyInstances,
               kVstAudioEffectClass,
               "Ducks Test Gain",
               Steinberg::Vst::kSimpleModeSupported,
               Steinberg::Vst::PlugType::kFx,
               "1.0.0",
               kVstVersionString,
               ducks::native::test_plugin::TestGainEffect::createInstance)

END_FACTORY
