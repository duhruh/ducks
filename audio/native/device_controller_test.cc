#include <gtest/gtest.h>

#include "audio/native/device_controller.h"
#include "audio/native/portaudio_runtime.h"

namespace ducks::native
{
    TEST(PortAudioRuntimeTest, RefCountedLifecycleAndDeviceTypeResolution)
    {
        {
            PortAudioLease lease1;
            EXPECT_TRUE(lease1.isInitialized());
            EXPECT_GE(PortAudioLease::activeLeaseCount(), 1);
            const int countAfterFirst = PortAudioLease::activeLeaseCount();

            {
                PortAudioLease lease2;
                EXPECT_TRUE(lease2.isInitialized());
                EXPECT_EQ(PortAudioLease::activeLeaseCount(), countAfterFirst + 1);

                PortAudioLease moved(std::move(lease2));
                EXPECT_TRUE(moved.isInitialized());
                EXPECT_FALSE(lease2.isInitialized());
                EXPECT_EQ(PortAudioLease::activeLeaseCount(), countAfterFirst + 1);
            }

            EXPECT_EQ(PortAudioLease::activeLeaseCount(), countAfterFirst);
        }

        const auto wasapi = resolveDeviceType("Windows Audio");
        ASSERT_TRUE(wasapi.has_value());
        EXPECT_EQ(wasapi->hostApiType, paWASAPI);
        EXPECT_FALSE(wasapi->wasapiExclusive);
        EXPECT_TRUE(wasapi->hasSeparateInputsAndOutputs);

        const auto wasapiExcl = resolveDeviceType("Windows Audio (Exclusive Mode)");
        ASSERT_TRUE(wasapiExcl.has_value());
        EXPECT_EQ(wasapiExcl->hostApiType, paWASAPI);
        EXPECT_TRUE(wasapiExcl->wasapiExclusive);

        const auto ds = resolveDeviceType("DirectSound");
        ASSERT_TRUE(ds.has_value());
        EXPECT_EQ(ds->hostApiType, paDirectSound);

#if defined(DUCKS_PORTAUDIO_HAS_ASIO) && DUCKS_PORTAUDIO_HAS_ASIO
        const auto asio = resolveDeviceType("ASIO");
        ASSERT_TRUE(asio.has_value());
        EXPECT_EQ(asio->hostApiType, paASIO);
        EXPECT_FALSE(asio->hasSeparateInputsAndOutputs);
#endif

        EXPECT_FALSE(resolveDeviceType("NonExistentHostApi").has_value());
    }

    TEST(DeviceControllerTest, ListAudioDevicesAndDefaultsWorkHeadless)
    {
        AudioDeviceController controller;
        EXPECT_TRUE(controller.isInitialised());

        const auto [sr, bs] = controller.audioSetupOrDefault();
        EXPECT_DOUBLE_EQ(sr, AudioDeviceController::kDefaultSampleRate);
        EXPECT_EQ(bs, AudioDeviceController::kDefaultBufferSize);
        EXPECT_FALSE(controller.currentAudioDeviceInfo().has_value());

        // Safe even on headless CI runners with zero hardware audio devices.
        const auto allTypes = controller.listAudioDevices();
        for (const auto &dt : allTypes)
        {
            EXPECT_FALSE(dt.name.empty());
            for (const auto &dev : dt.inputs)
            {
                EXPECT_FALSE(dev.inputChannelNames.empty());
                EXPECT_FALSE(dev.availableSampleRates.empty());
                EXPECT_FALSE(dev.availableBufferSizes.empty());
            }
            for (const auto &dev : dt.outputs)
            {
                EXPECT_FALSE(dev.outputChannelNames.empty());
                EXPECT_FALSE(dev.availableSampleRates.empty());
                EXPECT_FALSE(dev.availableBufferSizes.empty());
            }
        }

        // Filtering by an unknown type returns empty list cleanly.
        EXPECT_TRUE(controller.listAudioDevices("NoSuchDeviceType").empty());

        // Setting an unknown device type returns a non-empty error string.
        EXPECT_FALSE(controller.setAudioDevice("NoSuchDeviceType", "Mic", "Speakers").empty());

        controller.shutdown();
        EXPECT_FALSE(controller.isInitialised());
    }

    TEST(DeviceControllerTest, ListMidiDevicesIsSafe)
    {
        const auto midiDevices = AudioDeviceController::listMidiDevices();
        for (const auto &dev : midiDevices)
        {
            EXPECT_FALSE(dev.identifier.empty());
            EXPECT_FALSE(dev.name.empty());
        }
    }

    TEST(DeviceControllerTest, SetupDefaultMidiDevicesDoesNotAutoOpenPorts)
    {
        AudioDeviceController controller;
        ASSERT_TRUE(controller.isInitialised());

        EXPECT_EQ(controller.openMidiDeviceCount(), 0u);
        controller.setupDefaultMidiDevices();
        EXPECT_EQ(controller.openMidiDeviceCount(), 0u);

        controller.shutdown();
        EXPECT_FALSE(controller.isInitialised());
    }

    TEST(DeviceControllerTest, SuspendResumeAndRefreshLifecycle)
    {
        AudioDeviceController controller;
        ASSERT_TRUE(controller.isInitialised());

        EXPECT_FALSE(controller.isSuspended());
        controller.suspendStreams();
        EXPECT_TRUE(controller.isSuspended());

        // Refreshing while controller is the sole PortAudio lease holder succeeds cleanly.
        EXPECT_TRUE(controller.refreshDevices());
        EXPECT_TRUE(controller.isInitialised());

        // Resuming clears suspended flag cleanly (even on headless machines).
        (void)controller.resumeStreams();
        EXPECT_FALSE(controller.isSuspended());

        controller.shutdown();
        EXPECT_FALSE(controller.isInitialised());
    }

    TEST(DeviceControllerTest, MidiMonitorSessionProbesAndShutsDownCleanly)
    {
        MidiMonitorSession monitor;
        const auto statuses = monitor.portStatuses();
        for (const auto &port : statuses)
        {
            EXPECT_FALSE(port.id.empty());
            EXPECT_FALSE(port.name.empty());
            if (!port.opened)
            {
                EXPECT_FALSE(port.error.empty());
            }
        }

        // Calling refreshPorts immediately should be safe and non-crashing.
        (void)monitor.refreshPorts();

        std::vector<RawMidiPacket> packets;
        (void)monitor.waitAndDrain(packets, std::chrono::milliseconds(10));
        monitor.stop();
        EXPECT_TRUE(monitor.portStatuses().empty());
    }
} // namespace ducks::native
