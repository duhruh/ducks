#pragma once

/*
 * endpoints.h — Static catalog of the 5 Ducks Virtual Audio Driver endpoints.
 *
 * Every GUID and subdevice name here MUST remain synchronized with
 * `ducks_vac.inf` and the user-mode bridge (`virtual_driver_bridge.h`).
 *
 * Required WDK headers when compiling in kernel mode:
 *   #include <wdm.h>
 *   #include <initguid.h>   (in exactly one translation unit, e.g. adapter.cpp)
 */

#include "shared_ring.h"

#ifndef _KERNEL_MODE
#include <guiddef.h>
#endif

#ifdef __cplusplus
extern "C" {
#endif

/* ------------------------------------------------------------------------- */
/* Endpoint Direction & Identifiers                                          */
/* ------------------------------------------------------------------------- */

typedef enum DucksVacEndpointId {
    DucksVacEndpoint_Mic = 0,
    DucksVacEndpoint_Game = 1,
    DucksVacEndpoint_Chat = 2,
    DucksVacEndpoint_Media = 3,
    DucksVacEndpoint_Stream = 4,
    DucksVacEndpoint_Count = 5
} DucksVacEndpointId;

typedef enum DucksVacEndpointDirection {
    DucksVacDirection_Capture = 0, /* User-mode Ducks -> OS Recording Device */
    DucksVacDirection_Render = 1   /* OS Playback Device -> User-mode Ducks */
} DucksVacEndpointDirection;

/* ------------------------------------------------------------------------- */
/* Endpoint GUIDs (synchronized with ducks_vac.inf)                          */
/* ------------------------------------------------------------------------- */

/* {D1C50001-7F3A-4B8E-9C10-000000000001} */
DEFINE_GUID(CLSID_DucksVacAdapter,
    0xd1c50001, 0x7f3a, 0x4b8e, 0x9c, 0x10, 0x00, 0x00, 0x00, 0x00, 0x00, 0x01);

/* WaveRT subdevice interface reference GUIDs */
/* {D1C50010-7F3A-4B8E-9C10-000000000001..05} */
DEFINE_GUID(DUCKS_VAC_WAVE_MIC_GUID,
    0xd1c50010, 0x7f3a, 0x4b8e, 0x9c, 0x10, 0x00, 0x00, 0x00, 0x00, 0x00, 0x01);
DEFINE_GUID(DUCKS_VAC_WAVE_GAME_GUID,
    0xd1c50010, 0x7f3a, 0x4b8e, 0x9c, 0x10, 0x00, 0x00, 0x00, 0x00, 0x00, 0x02);
DEFINE_GUID(DUCKS_VAC_WAVE_CHAT_GUID,
    0xd1c50010, 0x7f3a, 0x4b8e, 0x9c, 0x10, 0x00, 0x00, 0x00, 0x00, 0x00, 0x03);
DEFINE_GUID(DUCKS_VAC_WAVE_MEDIA_GUID,
    0xd1c50010, 0x7f3a, 0x4b8e, 0x9c, 0x10, 0x00, 0x00, 0x00, 0x00, 0x00, 0x04);
DEFINE_GUID(DUCKS_VAC_WAVE_STREAM_GUID,
    0xd1c50010, 0x7f3a, 0x4b8e, 0x9c, 0x10, 0x00, 0x00, 0x00, 0x00, 0x00, 0x05);

/* Topology subdevice interface reference GUIDs */
/* {D1C50020-7F3A-4B8E-9C10-000000000001..05} */
DEFINE_GUID(DUCKS_VAC_TOPO_MIC_GUID,
    0xd1c50020, 0x7f3a, 0x4b8e, 0x9c, 0x10, 0x00, 0x00, 0x00, 0x00, 0x00, 0x01);
DEFINE_GUID(DUCKS_VAC_TOPO_GAME_GUID,
    0xd1c50020, 0x7f3a, 0x4b8e, 0x9c, 0x10, 0x00, 0x00, 0x00, 0x00, 0x00, 0x02);
DEFINE_GUID(DUCKS_VAC_TOPO_CHAT_GUID,
    0xd1c50020, 0x7f3a, 0x4b8e, 0x9c, 0x10, 0x00, 0x00, 0x00, 0x00, 0x00, 0x03);
DEFINE_GUID(DUCKS_VAC_TOPO_MEDIA_GUID,
    0xd1c50020, 0x7f3a, 0x4b8e, 0x9c, 0x10, 0x00, 0x00, 0x00, 0x00, 0x00, 0x04);
DEFINE_GUID(DUCKS_VAC_TOPO_STREAM_GUID,
    0xd1c50020, 0x7f3a, 0x4b8e, 0x9c, 0x10, 0x00, 0x00, 0x00, 0x00, 0x00, 0x05);

/* Endpoint friendly-name KS component GUIDs */
/* {D1C50030-7F3A-4B8E-9C10-000000000001..05} */
DEFINE_GUID(DUCKS_VAC_NAME_MIC_GUID,
    0xd1c50030, 0x7f3a, 0x4b8e, 0x9c, 0x10, 0x00, 0x00, 0x00, 0x00, 0x00, 0x01);
DEFINE_GUID(DUCKS_VAC_NAME_GAME_GUID,
    0xd1c50030, 0x7f3a, 0x4b8e, 0x9c, 0x10, 0x00, 0x00, 0x00, 0x00, 0x00, 0x02);
DEFINE_GUID(DUCKS_VAC_NAME_CHAT_GUID,
    0xd1c50030, 0x7f3a, 0x4b8e, 0x9c, 0x10, 0x00, 0x00, 0x00, 0x00, 0x00, 0x03);
DEFINE_GUID(DUCKS_VAC_NAME_MEDIA_GUID,
    0xd1c50030, 0x7f3a, 0x4b8e, 0x9c, 0x10, 0x00, 0x00, 0x00, 0x00, 0x00, 0x04);
DEFINE_GUID(DUCKS_VAC_NAME_STREAM_GUID,
    0xd1c50030, 0x7f3a, 0x4b8e, 0x9c, 0x10, 0x00, 0x00, 0x00, 0x00, 0x00, 0x05);

/* ------------------------------------------------------------------------- */
/* Endpoint Descriptor Table                                                 */
/* ------------------------------------------------------------------------- */

typedef struct DucksVacEndpointDesc {
    DucksVacEndpointId id;
    DucksVacEndpointDirection direction;
    const wchar_t* friendlyName;
    const wchar_t* waveSubdeviceName;
    const wchar_t* topoSubdeviceName;
    const wchar_t* shmUserName;
    const wchar_t* shmKernelName;
    const GUID* waveGuid;
    const GUID* topoGuid;
    const GUID* nameGuid;
    ducks_u32_t sampleRate;
    ducks_u32_t channels;
    ducks_u32_t notificationPeriodMs;
} DucksVacEndpointDesc;

static const DucksVacEndpointDesc kDucksVacEndpoints[DucksVacEndpoint_Count] = {
    {
        DucksVacEndpoint_Mic,
        DucksVacDirection_Capture,
        L"Ducks Microphone",
        L"DucksWaveMic",
        L"DucksTopoMic",
        DUCKS_VAC_SHM_USER_MIC,
        DUCKS_VAC_SHM_KERN_MIC,
        &DUCKS_VAC_WAVE_MIC_GUID,
        &DUCKS_VAC_TOPO_MIC_GUID,
        &DUCKS_VAC_NAME_MIC_GUID,
        DUCKS_VAC_SAMPLE_RATE,
        DUCKS_VAC_CHANNELS,
        10u
    },
    {
        DucksVacEndpoint_Game,
        DucksVacDirection_Render,
        L"Ducks Game",
        L"DucksWaveGame",
        L"DucksTopoGame",
        DUCKS_VAC_SHM_USER_GAME,
        DUCKS_VAC_SHM_KERN_GAME,
        &DUCKS_VAC_WAVE_GAME_GUID,
        &DUCKS_VAC_TOPO_GAME_GUID,
        &DUCKS_VAC_NAME_GAME_GUID,
        DUCKS_VAC_SAMPLE_RATE,
        DUCKS_VAC_CHANNELS,
        10u
    },
    {
        DucksVacEndpoint_Chat,
        DucksVacDirection_Render,
        L"Ducks Chat",
        L"DucksWaveChat",
        L"DucksTopoChat",
        DUCKS_VAC_SHM_USER_CHAT,
        DUCKS_VAC_SHM_KERN_CHAT,
        &DUCKS_VAC_WAVE_CHAT_GUID,
        &DUCKS_VAC_TOPO_CHAT_GUID,
        &DUCKS_VAC_NAME_CHAT_GUID,
        DUCKS_VAC_SAMPLE_RATE,
        DUCKS_VAC_CHANNELS,
        10u
    },
    {
        DucksVacEndpoint_Media,
        DucksVacDirection_Render,
        L"Ducks Media",
        L"DucksWaveMedia",
        L"DucksTopoMedia",
        DUCKS_VAC_SHM_USER_MEDIA,
        DUCKS_VAC_SHM_KERN_MEDIA,
        &DUCKS_VAC_WAVE_MEDIA_GUID,
        &DUCKS_VAC_TOPO_MEDIA_GUID,
        &DUCKS_VAC_NAME_MEDIA_GUID,
        DUCKS_VAC_SAMPLE_RATE,
        DUCKS_VAC_CHANNELS,
        10u
    },
    {
        DucksVacEndpoint_Stream,
        DucksVacDirection_Capture,
        L"Ducks Stream",
        L"DucksWaveStream",
        L"DucksTopoStream",
        DUCKS_VAC_SHM_USER_STREAM,
        DUCKS_VAC_SHM_KERN_STREAM,
        &DUCKS_VAC_WAVE_STREAM_GUID,
        &DUCKS_VAC_TOPO_STREAM_GUID,
        &DUCKS_VAC_NAME_STREAM_GUID,
        DUCKS_VAC_SAMPLE_RATE,
        DUCKS_VAC_CHANNELS,
        10u
    }
};

#ifdef __cplusplus
} /* extern "C" */
#endif
