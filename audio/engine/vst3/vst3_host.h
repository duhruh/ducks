#pragma once

#include <array>
#include <cstdint>
#include <memory>
#include <mutex>
#include <string>
#include <string_view>
#include <vector>

#include "pluginterfaces/base/smartpointer.h"
#include "pluginterfaces/vst/ivstaudioprocessor.h"
#include "pluginterfaces/vst/ivstcomponent.h"
#include "pluginterfaces/vst/ivsteditcontroller.h"
#include "pluginterfaces/vst/ivstmidicontrollers.h"
#include "pluginterfaces/vst/ivstprocesscontext.h"
#include "public.sdk/source/vst/hosting/eventlist.h"
#include "public.sdk/source/vst/hosting/module.h"
#include "public.sdk/source/vst/hosting/parameterchanges.h"
#include "public.sdk/source/vst/hosting/plugprovider.h"
#include "public.sdk/source/vst/hosting/processdata.h"

#include "audio/engine/processor.h"
#include "audio/engine/types.h"

namespace ducks::native
{
    class Vst3Processor final : public AudioProcessor
    {
    public:
        [[nodiscard]] static std::unique_ptr<Vst3Processor> create(
            VST3::Hosting::Module::Ptr module,
            const VST3::Hosting::ClassInfo &classInfo,
            const PluginDescription &description,
            std::string *errorOut = nullptr);

        ~Vst3Processor() override;

        Vst3Processor(const Vst3Processor &) = delete;
        Vst3Processor &operator=(const Vst3Processor &) = delete;
        Vst3Processor(Vst3Processor &&) = delete;
        Vst3Processor &operator=(Vst3Processor &&) = delete;

        [[nodiscard]] std::string getName() const override;
        void prepare(double sampleRate, int maxBlockSize) override;
        void release() override;
        void process(AudioBuffer &audio, MidiBuffer &midi) override;

        [[nodiscard]] int getNumInputChannels() const override { return numInputChannels_; }
        [[nodiscard]] int getNumOutputChannels() const override { return numOutputChannels_; }
        [[nodiscard]] bool acceptsMidi() const override { return acceptsMidi_; }
        [[nodiscard]] bool producesMidi() const override { return producesMidi_; }

        [[nodiscard]] std::vector<PluginParameterInfo> getParameters() const override;
        bool setParameterByName(std::string_view name, float normalizedValue) override;

        [[nodiscard]] std::string getStateBase64() override;
        bool setStateBase64(std::string_view stateBase64) override;

        [[nodiscard]] bool hasEditor() const override;
        [[nodiscard]] void *createVst3PlugView() override;

        [[nodiscard]] PluginDescription getDescription() const override { return description_; }

        // Called by IComponentHandler on UI thread when user tweaks a control.
        void enqueueParameterChange(Steinberg::Vst::ParamID paramId, double normalizedValue);
        void onRestartComponent(Steinberg::int32 flags);

    private:
        class ComponentHandlerImpl;

        Vst3Processor(VST3::Hosting::Module::Ptr module, const PluginDescription &description);

        void queryBusConfiguration();
        void refreshMidiMappingTable();
        void stopProcessingAndDeactivate();

        // NOTE: Member declaration order controls destruction order (reverse).
        // `module_` MUST stay first so the plugin DLL remains loaded until all
        // COM interfaces and PlugProvider have been terminated and released.
        VST3::Hosting::Module::Ptr module_;
        Steinberg::IPtr<Steinberg::Vst::PlugProvider> provider_;
        Steinberg::IPtr<Steinberg::Vst::IComponent> component_;
        Steinberg::IPtr<Steinberg::Vst::IAudioProcessor> audioProcessor_;
        Steinberg::IPtr<Steinberg::Vst::IEditController> controller_;
        Steinberg::IPtr<Steinberg::Vst::IMidiMapping> midiMapping_;
        Steinberg::IPtr<ComponentHandlerImpl> componentHandler_;

        PluginDescription description_;
        bool isSingleComponent_ = false;
        bool isActive_ = false;
        bool isProcessing_ = false;

        double sampleRate_ = 48000.0;
        int maxBlockSize_ = 512;
        int numInputChannels_ = 2;
        int numOutputChannels_ = 2;
        bool acceptsMidi_ = false;
        bool producesMidi_ = false;
        int64_t continuousTimeSamples_ = 0;

        // Pre-allocated RT processing state (zero allocations in steady-state process()).
        Steinberg::Vst::HostProcessData processData_;
        Steinberg::Vst::ProcessContext processContext_{};
        Steinberg::Vst::ParameterChanges inputParamChanges_{256};
        Steinberg::Vst::ParameterChanges outputParamChanges_{256};
        Steinberg::Vst::EventList inputEvents_{256};
        Steinberg::Vst::EventList outputEvents_{256};
        std::vector<float> zeroChannel_;
        std::vector<float> sinkChannel_;

        // Pre-cached MIDI CC/AfterTouch/PitchBend -> ParamID table [channel 0..15][ctrl 0..129].
        bool hasMidiMapping_ = false;
        std::array<std::array<Steinberg::Vst::ParamID, Steinberg::Vst::kCountCtrlNumber>, 16> midiCcMap_{};

        struct QueuedParamChange
        {
            Steinberg::Vst::ParamID id = Steinberg::Vst::kNoParamId;
            double value = 0.0;
        };

        std::mutex paramQueueMutex_;
        std::vector<QueuedParamChange> pendingParams_;
        std::vector<QueuedParamChange> drainedParams_;
    };
} // namespace ducks::native
