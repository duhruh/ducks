/*
 * adapter.cpp — PortCls adapter startup & subdevice registration for the
 * Ducks Virtual Audio Driver (derived from Microsoft SysVAD architecture).
 *
 * Registers 5 paired WaveRT + Topology subdevices:
 *   1. Ducks Microphone (Capture)  -> \BaseNamedObjects\DucksVac_Mic
 *   2. Ducks Game       (Render)   -> \BaseNamedObjects\DucksVac_Game
 *   3. Ducks Chat       (Render)   -> \BaseNamedObjects\DucksVac_Chat
 *   4. Ducks Media      (Render)   -> \BaseNamedObjects\DucksVac_Media
 *   5. Ducks Stream     (Capture)  -> \BaseNamedObjects\DucksVac_Stream
 *
 * Required Windows Driver Kit (WDK) headers:
 *   <initguid.h>, <ntddk.h>, <portcls.h>, <ks.h>, <ksmedia.h>, <stdunk.h>
 */

#include <initguid.h>
#include <ntddk.h>
#include <portcls.h>
#include <ks.h>
#include <ksmedia.h>

#include "endpoints.h"

#define DUCKS_VAC_ADAPTER_TAG 'aVcD'

/* Implemented in miniport_wavert.cpp */
extern "C" NTSTATUS DucksVacCreateMiniportWaveRT(
    _Out_ PUNKNOWN* Unknown,
    _In_  const DucksVacEndpointDesc* Endpoint,
    _In_  POOL_TYPE PoolType);

/*
 * Minimal Topology Miniport Factory Placeholder
 * ---------------------------------------------
 * In a full SysVAD-derived build, provide `CMiniportTopologyDucksVac`
 * implementing `IMiniportTopology` with bridge/host pins matching the WaveRT
 * miniport's physical connection pins (e.g. KSPIN_WAVE_RENDER_SOURCE <->
 * KSPIN_TOPO_WAVEOUT_SOURCE).
 *
 * Until custom hardware volume/mute controls are needed, a pass-through
 * topology filter with KSPROPSETID_Audio Volume/Mute nodes lets Windows Audio
 * Engine expose per-endpoint volume sliders and mute switches cleanly.
 */
extern "C" NTSTATUS DucksVacCreateMiniportTopologyPlaceholder(
    _Out_ PUNKNOWN* Unknown,
    _In_  const DucksVacEndpointDesc* Endpoint,
    _In_  POOL_TYPE PoolType);

/* ------------------------------------------------------------------------- */
/* Subdevice Registration Helper                                             */
/* ------------------------------------------------------------------------- */

static NTSTATUS DucksVacRegisterEndpoint(
    _In_ PDEVICE_OBJECT DeviceObject,
    _In_ PRESOURCELIST ResourceList,
    _In_ const DucksVacEndpointDesc* Endpoint)
{
    PAGED_CODE();

    NTSTATUS status = STATUS_SUCCESS;
    PPORTWAVERT wavePort = nullptr;
    PUNKNOWN waveMiniport = nullptr;
    PUNKNOWN waveUnknown = nullptr;

    PPORTTOPOLOGY topoPort = nullptr;
    PUNKNOWN topoMiniport = nullptr;
    PUNKNOWN topoUnknown = nullptr;

    /* 1. Create and initialize the WaveRT port + miniport pair. */
    status = PcNewPort(reinterpret_cast<PPORT*>(&wavePort), CLSID_PortWaveRT);
    if (!NT_SUCCESS(status)) {
        goto Exit;
    }

    status = DucksVacCreateMiniportWaveRT(
        &waveMiniport,
        Endpoint,
        NonPagedPoolNx);
    if (!NT_SUCCESS(status)) {
        goto Exit;
    }

    status = wavePort->Init(
        DeviceObject,
        nullptr,
        waveMiniport,
        nullptr,
        ResourceList);
    if (!NT_SUCCESS(status)) {
        goto Exit;
    }

    status = PcRegisterSubdevice(
        DeviceObject,
        Endpoint->waveSubdeviceName,
        wavePort);
    if (!NT_SUCCESS(status)) {
        goto Exit;
    }

    /* 2. Create and initialize the paired Topology port + miniport. */
    status = PcNewPort(reinterpret_cast<PPORT*>(&topoPort), CLSID_PortTopology);
    if (!NT_SUCCESS(status)) {
        goto Exit;
    }

    /*
     * NOTE: Link your SysVAD-style CMiniportTopology implementation to satisfy
     * DucksVacCreateMiniportTopologyPlaceholder when building with the WDK.
     */
    status = DucksVacCreateMiniportTopologyPlaceholder(
        &topoMiniport,
        Endpoint,
        NonPagedPoolNx);
    if (!NT_SUCCESS(status)) {
        goto Exit;
    }

    status = topoPort->Init(
        DeviceObject,
        nullptr,
        topoMiniport,
        nullptr,
        ResourceList);
    if (!NT_SUCCESS(status)) {
        goto Exit;
    }

    status = PcRegisterSubdevice(
        DeviceObject,
        Endpoint->topoSubdeviceName,
        topoPort);
    if (!NT_SUCCESS(status)) {
        goto Exit;
    }

    /* 3. Connect WaveRT bridge pin <-> Topology bridge pin. */
    waveUnknown = wavePort;
    topoUnknown = topoPort;

    if (Endpoint->direction == DucksVacDirection_Render) {
        /* WaveRT Pin 1 (Bridge Out) -> Topology Pin 0 (Wave In) */
        status = PcRegisterPhysicalConnection(
            DeviceObject,
            waveUnknown,
            1,
            topoUnknown,
            0);
    } else {
        /* Topology Pin 1 (Bridge Out) -> WaveRT Pin 1 (Bridge In) */
        status = PcRegisterPhysicalConnection(
            DeviceObject,
            topoUnknown,
            1,
            waveUnknown,
            1);
    }

Exit:
    if (topoMiniport) {
        topoMiniport->Release();
    }
    if (topoPort) {
        topoPort->Release();
    }
    if (waveMiniport) {
        waveMiniport->Release();
    }
    if (wavePort) {
        wavePort->Release();
    }

    return status;
}

/* ------------------------------------------------------------------------- */
/* Adapter StartDevice Callback                                              */
/* ------------------------------------------------------------------------- */

extern "C" NTSTATUS DucksVacStartDevice(
    _In_ PDEVICE_OBJECT DeviceObject,
    _In_ PIRP Irp,
    _In_ PRESOURCELIST ResourceList)
{
    PAGED_CODE();
    UNREFERENCED_PARAMETER(Irp);

    if (!DeviceObject || !ResourceList) {
        return STATUS_INVALID_PARAMETER;
    }

    /*
     * Register all 5 virtual audio endpoints. If any single endpoint fails to
     * register, propagate the error so PnP reports the exact NTSTATUS instead
     * of leaving the mixer with a half-configured device set.
     */
    for (UINT32 i = 0; i < DucksVacEndpoint_Count; ++i) {
        NTSTATUS status = DucksVacRegisterEndpoint(
            DeviceObject,
            ResourceList,
            &kDucksVacEndpoints[i]);
        if (!NT_SUCCESS(status)) {
            return status;
        }
    }

    return STATUS_SUCCESS;
}
