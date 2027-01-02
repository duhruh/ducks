#pragma once

#include <atomic>
#include <condition_variable>
#include <memory>
#include <mutex>
#include <string>
#include <thread>

#include "audio/engine/processor.h"
#include "audio/engine/spectrum_analyser_slicer.h"

namespace ducks::native
{
    class SpectrumAnalyserProcessor final : public AudioProcessor
    {
    public:
        static constexpr const char *kName = "Spectrum Analyser";

        explicit SpectrumAnalyserProcessor(std::shared_ptr<SpectrumAnalyserSlicer> externalSlicer = nullptr);
        ~SpectrumAnalyserProcessor() override;

        SpectrumAnalyserProcessor(const SpectrumAnalyserProcessor &) = delete;
        SpectrumAnalyserProcessor &operator=(const SpectrumAnalyserProcessor &) = delete;

        [[nodiscard]] std::string getName() const override { return kName; }
        void prepare(double sampleRate, int maxBlockSize) override;
        void release() override;
        void process(AudioBuffer &audio, MidiBuffer &midi) override;

        [[nodiscard]] int getNumInputChannels() const override { return 2; }
        [[nodiscard]] int getNumOutputChannels() const override { return 2; }
        [[nodiscard]] bool acceptsMidi() const override { return true; }
        [[nodiscard]] bool producesMidi() const override { return true; }

        [[nodiscard]] std::shared_ptr<SpectrumAnalyserSlicer> getSlicer() const;

    private:
        void renderLoop();

        std::shared_ptr<SpectrumAnalyserSlicer> slicer_;
        bool ownsSlicer_ = true;
        std::atomic<bool> stopRequested_{false};
        std::mutex sleepMutex_;
        std::condition_variable sleepCv_;
        std::thread renderThread_;
    };
} // namespace ducks::native
