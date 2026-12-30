/*
 * miniport_wavert.cpp — WaveRT Miniport & Stream implementation for the
 * Ducks Virtual Audio Driver (derived from Microsoft SysVAD architecture).
 *
 * Each of the 5 endpoints instantiates one `CMiniportWaveRTDucksVac` bound
 * to its corresponding `DucksVacSharedHeader` named section:
 *   - Render  (Game, Chat, Media): WaveRT cyclic buffer -> shared ring write
 *   - Capture (Mic, Stream)      : shared ring read -> WaveRT cyclic buffer
 *
 * Kernel-safety notes:
 *   - Exclusively negotiates 48 kHz stereo IEEE Float32 so the DPC timer
 *     performs exact memcpy without touching FPU/SSE registers at
 *     DISPATCH_LEVEL. Windows Audio Engine handles any per-app conversion.
 *   - The named shared-memory section is opened with an explicit DACL granting
 *     interactive/authenticated users read/write/query access so non-elevated
 *     Ducks (`VirtualDriverBridge`) attaches without Administrator rights.
 *   - The section view is mapped via ObReferenceObjectByHandle +
 *     MmMapViewInSystemSpace and pinned into non-paged memory with an MDL
 *     (MmProbeAndLockPages + MmGetSystemAddressForMdlSafe) so DPC access at
 *     DISPATCH_LEVEL can never fault on paged memory.
 */

#include <ntifs.h>
#include <portcls.h>
#include <ks.h>
#include <ksmedia.h>
#include <stdunk.h>

#include "endpoints.h"
#include "shared_ring.h"

#define DUCKS_VAC_WAVERT_TAG 'wVcD'

/* ------------------------------------------------------------------------- */
/* Advertised Pin Data Ranges (48 kHz Stereo IEEE Float32)                   */
/* ------------------------------------------------------------------------- */

static KSDATARANGE_AUDIO gDucksVacPinDataRanges[2] = {
    {
        {
            sizeof(KSDATARANGE_AUDIO),
            0,
            0,
            0,
            STATICGUIDOF(KSDATAFORMAT_TYPE_AUDIO),
            STATICGUIDOF(KSDATAFORMAT_SUBTYPE_PCM),
            STATICGUIDOF(KSDATAFORMAT_SPECIFIER_WAVEFORMATEX)
        },
        DUCKS_VAC_CHANNELS,
        16,
        32,
        DUCKS_VAC_SAMPLE_RATE,
        DUCKS_VAC_SAMPLE_RATE
    },
    {
        {
            sizeof(KSDATARANGE_AUDIO),
            0,
            0,
            0,
            STATICGUIDOF(KSDATAFORMAT_TYPE_AUDIO),
            STATICGUIDOF(KSDATAFORMAT_SUBTYPE_IEEE_FLOAT),
            STATICGUIDOF(KSDATAFORMAT_SPECIFIER_WAVEFORMATEX)
        },
        DUCKS_VAC_CHANNELS,
        32,
        32,
        DUCKS_VAC_SAMPLE_RATE,
        DUCKS_VAC_SAMPLE_RATE
    }
};

static PKSDATARANGE gDucksVacHostPinRanges[] = {
    reinterpret_cast<PKSDATARANGE>(&gDucksVacPinDataRanges[0]),
    reinterpret_cast<PKSDATARANGE>(&gDucksVacPinDataRanges[1])
};

static KSDATARANGE gDucksVacBridgeDataRange = {
    sizeof(KSDATARANGE),
    0,
    0,
    0,
    STATICGUIDOF(KSDATAFORMAT_TYPE_AUDIO),
    STATICGUIDOF(KSDATAFORMAT_SUBTYPE_ANALOG),
    STATICGUIDOF(KSDATAFORMAT_SPECIFIER_NONE)
};

static PKSDATARANGE gDucksVacBridgePinRanges[] = {
    &gDucksVacBridgeDataRange
};

static GUID gDucksVacRenderCategories[] = {
    STATICGUIDOF(KSCATEGORY_AUDIO),
    STATICGUIDOF(KSCATEGORY_RENDER),
    STATICGUIDOF(KSCATEGORY_REALTIME)
};

static GUID gDucksVacCaptureCategories[] = {
    STATICGUIDOF(KSCATEGORY_AUDIO),
    STATICGUIDOF(KSCATEGORY_CAPTURE),
    STATICGUIDOF(KSCATEGORY_REALTIME)
};

/* Render Filter: Pin 0 (Host IN) -> Pin 1 (Bridge OUT to Topo Pin 0) */
static PCPIN_DESCRIPTOR gDucksVacRenderPins[] = {
    {
        1, /* MaxGlobalInstanceCount */
        1, /* MaxFilterInstanceCount */
        0, /* MinFilterInstanceCount */
        nullptr,
        {
            0, nullptr,
            0, nullptr,
            SIZEOF_ARRAY(gDucksVacHostPinRanges),
            gDucksVacHostPinRanges,
            KSPIN_DATAFLOW_IN,
            KSPIN_COMMUNICATION_SINK,
            &KSCATEGORY_AUDIO,
            nullptr,
            0
        }
    },
    {
        0,
        0,
        0,
        nullptr,
        {
            0, nullptr,
            0, nullptr,
            SIZEOF_ARRAY(gDucksVacBridgePinRanges),
            gDucksVacBridgePinRanges,
            KSPIN_DATAFLOW_OUT,
            KSPIN_COMMUNICATION_NONE,
            &KSCATEGORY_AUDIO,
            nullptr,
            0
        }
    }
};

static PCCONNECTION_DESCRIPTOR gDucksVacRenderConnections[] = {
    { PCFILTER_NODE, 0, PCFILTER_NODE, 1 }
};

static PCFILTER_DESCRIPTOR gDucksVacRenderFilterDescriptor = {
    0,
    nullptr,
    sizeof(PCPIN_DESCRIPTOR),
    SIZEOF_ARRAY(gDucksVacRenderPins),
    gDucksVacRenderPins,
    sizeof(PCNODE_DESCRIPTOR),
    0,
    nullptr,
    SIZEOF_ARRAY(gDucksVacRenderConnections),
    gDucksVacRenderConnections,
    SIZEOF_ARRAY(gDucksVacRenderCategories),
    gDucksVacRenderCategories
};

/* Capture Filter: Pin 1 (Bridge IN from Topo Pin 1) -> Pin 0 (Host OUT) */
static PCPIN_DESCRIPTOR gDucksVacCapturePins[] = {
    {
        1, /* MaxGlobalInstanceCount */
        1, /* MaxFilterInstanceCount */
        0, /* MinFilterInstanceCount */
        nullptr,
        {
            0, nullptr,
            0, nullptr,
            SIZEOF_ARRAY(gDucksVacHostPinRanges),
            gDucksVacHostPinRanges,
            KSPIN_DATAFLOW_OUT,
            KSPIN_COMMUNICATION_SINK,
            &PINNAME_CAPTURE,
            nullptr,
            0
        }
    },
    {
        0,
        0,
        0,
        nullptr,
        {
            0, nullptr,
            0, nullptr,
            SIZEOF_ARRAY(gDucksVacBridgePinRanges),
            gDucksVacBridgePinRanges,
            KSPIN_DATAFLOW_IN,
            KSPIN_COMMUNICATION_NONE,
            &KSCATEGORY_AUDIO,
            nullptr,
            0
        }
    }
};

static PCCONNECTION_DESCRIPTOR gDucksVacCaptureConnections[] = {
    { PCFILTER_NODE, 1, PCFILTER_NODE, 0 }
};

static PCFILTER_DESCRIPTOR gDucksVacCaptureFilterDescriptor = {
    0,
    nullptr,
    sizeof(PCPIN_DESCRIPTOR),
    SIZEOF_ARRAY(gDucksVacCapturePins),
    gDucksVacCapturePins,
    sizeof(PCNODE_DESCRIPTOR),
    0,
    nullptr,
    SIZEOF_ARRAY(gDucksVacCaptureConnections),
    gDucksVacCaptureConnections,
    SIZEOF_ARRAY(gDucksVacCaptureCategories),
    gDucksVacCaptureCategories
};

/* ------------------------------------------------------------------------- */
/* Notification Event Entry                                                  */
/* ------------------------------------------------------------------------- */

struct DucksVacNotificationEntry {
    LIST_ENTRY ListEntry;
    PKEVENT Event;
};

/* ------------------------------------------------------------------------- */
/* Format Validation Helper                                                  */
/* ------------------------------------------------------------------------- */

static BOOLEAN IsGuidMatchOrWildcard(_In_ REFGUID Candidate, _In_ REFGUID Expected)
{
    return IsEqualGUIDAligned(Candidate, Expected) ||
           IsEqualGUIDAligned(Candidate, GUID_NULL);
}

static NTSTATUS BuildUserAccessibleSectionDacl(
    _Out_ PSECURITY_DESCRIPTOR SecurityDescriptor,
    _Outptr_ PACL* OutDacl)
{
    PAGED_CODE();

    *OutDacl = nullptr;
    RtlZeroMemory(SecurityDescriptor, sizeof(SECURITY_DESCRIPTOR));

    if (!SeExports) {
        return STATUS_UNSUCCESSFUL;
    }

    PSID systemSid = SeExports->SeLocalSystemSid;
    PSID adminsSid = SeExports->SeAliasAdminsSid;
    PSID authUsersSid = SeExports->SeAuthenticatedUsersSid;
    PSID interactiveSid = SeExports->SeInteractiveSid;

    ULONG aclSize = sizeof(ACL)
        + (4u * (sizeof(ACCESS_ALLOWED_ACE) - sizeof(ULONG)))
        + RtlLengthSid(systemSid)
        + RtlLengthSid(adminsSid)
        + RtlLengthSid(authUsersSid)
        + RtlLengthSid(interactiveSid);

    auto* dacl = static_cast<PACL>(ExAllocatePool2(POOL_FLAG_PAGED, aclSize, DUCKS_VAC_WAVERT_TAG));
    if (!dacl) {
        return STATUS_INSUFFICIENT_RESOURCES;
    }

    NTSTATUS status = RtlCreateAcl(dacl, aclSize, ACL_REVISION);
    if (!NT_SUCCESS(status)) {
        ExFreePoolWithTag(dacl, DUCKS_VAC_WAVERT_TAG);
        return status;
    }

    const ACCESS_MASK userAccess = SECTION_MAP_READ | SECTION_MAP_WRITE | SECTION_QUERY;
    status = RtlAddAccessAllowedAce(dacl, ACL_REVISION, SECTION_ALL_ACCESS, systemSid);
    if (NT_SUCCESS(status)) {
        status = RtlAddAccessAllowedAce(dacl, ACL_REVISION, SECTION_ALL_ACCESS, adminsSid);
    }
    if (NT_SUCCESS(status)) {
        status = RtlAddAccessAllowedAce(dacl, ACL_REVISION, userAccess, authUsersSid);
    }
    if (NT_SUCCESS(status)) {
        status = RtlAddAccessAllowedAce(dacl, ACL_REVISION, userAccess, interactiveSid);
    }
    if (NT_SUCCESS(status)) {
        status = RtlCreateSecurityDescriptor(SecurityDescriptor, SECURITY_DESCRIPTOR_REVISION);
    }
    if (NT_SUCCESS(status)) {
        status = RtlSetDaclSecurityDescriptor(SecurityDescriptor, TRUE, dacl, FALSE);
    }

    if (!NT_SUCCESS(status)) {
        ExFreePoolWithTag(dacl, DUCKS_VAC_WAVERT_TAG);
        return status;
    }

    *OutDacl = dacl;
    return STATUS_SUCCESS;
}

/* ------------------------------------------------------------------------- */
/* Forward Declarations                                                      */
/* ------------------------------------------------------------------------- */

class CMiniportWaveRTDucksVac;

/* ------------------------------------------------------------------------- */
/* WaveRT Stream (Cyclic Buffer <-> Pinned Shared-Memory Ring Bridge)        */
/* ------------------------------------------------------------------------- */

class CMiniportWaveRTStreamDucksVac :
    public IMiniportWaveRTStreamNotification,
    public CUnknown
{
public:
    DECLARE_STD_UNKNOWN();

    CMiniportWaveRTStreamDucksVac(
        _In_ PUNKNOWN OuterUnknown,
        _In_ CMiniportWaveRTDucksVac* Miniport,
        _In_ BOOLEAN Capture);
    ~CMiniportWaveRTStreamDucksVac();

    NTSTATUS Init(
        _In_ PPORTWAVERTSTREAM PortStream,
        _In_ const DucksVacEndpointDesc* Endpoint,
        _In_ PKSDATAFORMAT DataFormat);

    /* IMiniportWaveRTStream */
    STDMETHODIMP_(NTSTATUS) SetFormat(_In_ PKSDATAFORMAT DataFormat) override;
    STDMETHODIMP_(NTSTATUS) SetState(_In_ KSSTATE State) override;
    STDMETHODIMP_(NTSTATUS) GetPosition(_Out_ PKSAUDIO_POSITION Position) override;
    STDMETHODIMP_(NTSTATUS) AllocateAudioBuffer(
        _In_  ULONG RequestedSize,
        _Out_ PMDL* AudioBufferMdl,
        _Out_ ULONG* ActualSize,
        _Out_ ULONG* OffsetFromFirstPage,
        _Out_ MEMORY_CACHING_TYPE* CacheType) override;
    STDMETHODIMP_(VOID) FreeAudioBuffer(
        _In_opt_ PMDL AudioBufferMdl,
        _In_     ULONG BufferSize) override;
    STDMETHODIMP_(VOID) GetHWLatency(_Out_ PKSRTAUDIO_HWLATENCY HwLatency) override;
    STDMETHODIMP_(NTSTATUS) GetPositionRegister(_Out_ PKSRTAUDIO_HWREGISTER Register) override;
    STDMETHODIMP_(NTSTATUS) GetClockRegister(_Out_ PKSRTAUDIO_HWREGISTER Register) override;

    /* IMiniportWaveRTStreamNotification */
    STDMETHODIMP_(NTSTATUS) AllocateBufferWithNotification(
        _In_  ULONG NotificationCount,
        _In_  ULONG RequestedSize,
        _Out_ PMDL* AudioBufferMdl,
        _Out_ ULONG* ActualSize,
        _Out_ ULONG* OffsetFromFirstPage,
        _Out_ MEMORY_CACHING_TYPE* CacheType) override;
    STDMETHODIMP_(VOID) FreeBufferWithNotification(
        _In_opt_ PMDL AudioBufferMdl,
        _In_     ULONG BufferSize) override;
    STDMETHODIMP_(NTSTATUS) RegisterNotificationEvent(_In_ PKEVENT NotificationEvent) override;
    STDMETHODIMP_(NTSTATUS) UnregisterNotificationEvent(_In_ PKEVENT NotificationEvent) override;

private:
    static KDEFERRED_ROUTINE TimerDpcThunk;
    VOID OnTimerTick();
    NTSTATUS OpenOrCreateSharedRing();
    VOID CloseSharedRing();
    VOID ClearNotificationEvents();
    VOID PumpFrames(_In_ ULONG FrameCount);

    CMiniportWaveRTDucksVac* m_Miniport;
    PPORTWAVERTSTREAM m_PortStream;
    const DucksVacEndpointDesc* m_Endpoint;
    BOOLEAN m_Capture;
    KSSTATE m_State;

    /* Format details (48 kHz, 2 ch; 32-bit IEEE Float or 16/32-bit PCM) */
    ULONG m_SampleRate;
    ULONG m_Channels;
    ULONG m_BytesPerSample;
    BOOLEAN m_IsFloat;
    ULONG m_BitsPerSample;

    /* Cyclic DMA buffer mapped from NonPagedPoolNx */
    PVOID m_DmaBuffer;
    PMDL m_DmaMdl;
    ULONG m_DmaBufferBytes;
    ULONG m_DmaCursorBytes;
    ULONG m_NotificationCount;
    ULONG m_NotificationIntervalBytes;
    ULONG m_BytesSinceLastNotify;

    /* Virtual hardware position counters & QPC wall-clock tracking */
    volatile LONG64 m_PlayPositionBytes;
    volatile LONG64 m_WritePositionBytes;
    LARGE_INTEGER m_QpcFreq;
    LARGE_INTEGER m_LastQpc;
    LONGLONG m_QpcRemainderTicks;

    /* Shared-memory ring section mapping (pinned for DISPATCH_LEVEL access) */
    HANDLE m_SectionHandle;
    PVOID m_SectionObject;
    PVOID m_MappedSectionBase;
    SIZE_T m_SharedViewSize;
    PMDL m_SharedMdl;
    BOOLEAN m_SharedMdlLocked;
    DucksVacSharedHeader* m_SharedHeader;

    /* Timer / DPC driving real-time cyclic buffer progress */
    KTIMER m_Timer;
    KDPC m_Dpc;
    KSPIN_LOCK m_EventLock;
    LIST_ENTRY m_NotificationList;
};

/* ------------------------------------------------------------------------- */
/* WaveRT Miniport                                                           */
/* ------------------------------------------------------------------------- */

class CMiniportWaveRTDucksVac :
    public IMiniportWaveRT,
    public CUnknown
{
public:
    DECLARE_STD_UNKNOWN();

    CMiniportWaveRTDucksVac(
        _In_ PUNKNOWN OuterUnknown,
        _In_ const DucksVacEndpointDesc* Endpoint);
    ~CMiniportWaveRTDucksVac();

    /* IMiniport */
    STDMETHODIMP_(NTSTATUS) GetDescription(_Out_ PPCFILTER_DESCRIPTOR* Description) override;
    STDMETHODIMP_(NTSTATUS) DataRangeIntersection(
        _In_  ULONG PinId,
        _In_  PKSDATARANGE DataRange,
        _In_  PKSDATARANGE MatchingDataRange,
        _In_  ULONG OutputBufferLength,
        _Out_opt_ PVOID ResultantFormat,
        _Out_ ULONG* ResultantFormatLength) override;

    /* IMiniportWaveRT */
    STDMETHODIMP_(NTSTATUS) Init(
        _In_ PUNKNOWN UnknownAdapter,
        _In_ PRESOURCELIST ResourceList,
        _In_ PPORTWAVERT Port) override;
    STDMETHODIMP_(NTSTATUS) NewStream(
        _Out_ PMINIPORTWAVERTSTREAM* Stream,
        _In_  PPORTWAVERTSTREAM PortStream,
        _In_  ULONG Pin,
        _In_  BOOLEAN Capture,
        _In_  PKSDATAFORMAT DataFormat) override;
    STDMETHODIMP_(NTSTATUS) GetDeviceDescription(
        _Out_ PDEVICE_DESCRIPTION DeviceDescription) override;

private:
    const DucksVacEndpointDesc* m_Endpoint;
    PPORTWAVERT m_Port;
};

/* ------------------------------------------------------------------------- */
/* CMiniportWaveRTStreamDucksVac Implementation                              */
/* ------------------------------------------------------------------------- */

CMiniportWaveRTStreamDucksVac::CMiniportWaveRTStreamDucksVac(
    _In_ PUNKNOWN OuterUnknown,
    _In_ CMiniportWaveRTDucksVac* Miniport,
    _In_ BOOLEAN Capture)
    : CUnknown(OuterUnknown),
      m_Miniport(Miniport),
      m_PortStream(nullptr),
      m_Endpoint(nullptr),
      m_Capture(Capture),
      m_State(KSSTATE_STOP),
      m_SampleRate(DUCKS_VAC_SAMPLE_RATE),
      m_Channels(DUCKS_VAC_CHANNELS),
      m_BytesPerSample(sizeof(float)),
      m_IsFloat(TRUE),
      m_BitsPerSample(32),
      m_DmaBuffer(nullptr),
      m_DmaMdl(nullptr),
      m_DmaBufferBytes(0),
      m_DmaCursorBytes(0),
      m_NotificationCount(2),
      m_NotificationIntervalBytes(0),
      m_BytesSinceLastNotify(0),
      m_PlayPositionBytes(0),
      m_WritePositionBytes(0),
      m_QpcRemainderTicks(0),
      m_SectionHandle(nullptr),
      m_SectionObject(nullptr),
      m_MappedSectionBase(nullptr),
      m_SharedViewSize(0),
      m_SharedMdl(nullptr),
      m_SharedMdlLocked(FALSE),
      m_SharedHeader(nullptr)
{
    m_QpcFreq.QuadPart = 0;
    m_LastQpc.QuadPart = 0;
    if (m_Miniport) {
        m_Miniport->AddRef();
    }
    KeInitializeTimerEx(&m_Timer, NotificationTimer);
    KeInitializeDpc(&m_Dpc, TimerDpcThunk, this);
    KeInitializeSpinLock(&m_EventLock);
    InitializeListHead(&m_NotificationList);
}

CMiniportWaveRTStreamDucksVac::~CMiniportWaveRTStreamDucksVac()
{
    SetState(KSSTATE_STOP);
    KeFlushQueuedDpcs();
    ClearNotificationEvents();
    CloseSharedRing();

    if (m_DmaMdl || m_DmaBuffer) {
        FreeBufferWithNotification(m_DmaMdl, m_DmaBufferBytes);
    }
    if (m_PortStream) {
        m_PortStream->Release();
        m_PortStream = nullptr;
    }
    if (m_Miniport) {
        m_Miniport->Release();
        m_Miniport = nullptr;
    }
}

STDMETHODIMP_(NTSTATUS) CMiniportWaveRTStreamDucksVac::NonDelegatingQueryInterface(
    _In_ REFIID Interface,
    _Out_ PVOID* Object)
{
    PAGED_CODE();
    ASSERT(Object);

    if (IsEqualGUIDAligned(Interface, IID_IUnknown)) {
        *Object = PVOID(PUNKNOWN(this));
    } else if (IsEqualGUIDAligned(Interface, IID_IMiniportWaveRTStream)) {
        *Object = PVOID(PMINIPORTWAVERTSTREAM(this));
    } else if (IsEqualGUIDAligned(Interface, IID_IMiniportWaveRTStreamNotification)) {
        *Object = PVOID(PMINIPORTWAVERTSTREAMNOTIFICATION(this));
    } else {
        *Object = nullptr;
        return STATUS_INVALID_PARAMETER;
    }

    PUNKNOWN(*Object)->AddRef();
    return STATUS_SUCCESS;
}

NTSTATUS CMiniportWaveRTStreamDucksVac::Init(
    _In_ PPORTWAVERTSTREAM PortStream,
    _In_ const DucksVacEndpointDesc* Endpoint,
    _In_ PKSDATAFORMAT DataFormat)
{
    PAGED_CODE();

    m_PortStream = PortStream;
    m_PortStream->AddRef();
    m_Endpoint = Endpoint;

    NTSTATUS status = SetFormat(DataFormat);
    if (!NT_SUCCESS(status)) {
        return status;
    }

    return OpenOrCreateSharedRing();
}

NTSTATUS CMiniportWaveRTStreamDucksVac::OpenOrCreateSharedRing()
{
    PAGED_CODE();

    if (!m_Endpoint || !m_Endpoint->shmKernelName) {
        return STATUS_INVALID_PARAMETER;
    }

    UNICODE_STRING sectionName;
    RtlInitUnicodeString(&sectionName, m_Endpoint->shmKernelName);

    SECURITY_DESCRIPTOR sd;
    PACL dacl = nullptr;
    NTSTATUS status = BuildUserAccessibleSectionDacl(&sd, &dacl);
    if (!NT_SUCCESS(status)) {
        return status;
    }

    OBJECT_ATTRIBUTES objAttr;
    InitializeObjectAttributes(
        &objAttr,
        &sectionName,
        OBJ_CASE_INSENSITIVE | OBJ_KERNEL_HANDLE,
        nullptr,
        &sd);

    LARGE_INTEGER maxSize;
    maxSize.QuadPart = kDucksVacBufferBytes;

    status = ZwCreateSection(
        &m_SectionHandle,
        SECTION_ALL_ACCESS,
        &objAttr,
        &maxSize,
        PAGE_READWRITE,
        SEC_COMMIT,
        nullptr);

    BOOLEAN createdNew = NT_SUCCESS(status);
    if (!createdNew) {
        /* If user-mode Ducks created the section first, open it directly. */
        OBJECT_ATTRIBUTES openAttr;
        InitializeObjectAttributes(
            &openAttr,
            &sectionName,
            OBJ_CASE_INSENSITIVE | OBJ_KERNEL_HANDLE,
            nullptr,
            nullptr);

        status = ZwOpenSection(
            &m_SectionHandle,
            SECTION_MAP_READ | SECTION_MAP_WRITE | SECTION_QUERY,
            &openAttr);
    }

    if (dacl) {
        ExFreePoolWithTag(dacl, DUCKS_VAC_WAVERT_TAG);
        dacl = nullptr;
    }

    if (!NT_SUCCESS(status)) {
        return status;
    }

    status = ObReferenceObjectByHandle(
        m_SectionHandle,
        SECTION_MAP_READ | SECTION_MAP_WRITE,
        nullptr,
        KernelMode,
        &m_SectionObject,
        nullptr);
    if (!NT_SUCCESS(status)) {
        CloseSharedRing();
        return status;
    }

    SIZE_T viewSize = kDucksVacBufferBytes;
    status = MmMapViewInSystemSpace(
        m_SectionObject,
        &m_MappedSectionBase,
        &viewSize);
    if (!NT_SUCCESS(status)) {
        CloseSharedRing();
        return status;
    }
    m_SharedViewSize = viewSize;

    /* Pin section pages into non-paged memory so DISPATCH_LEVEL DPC access never faults. */
    m_SharedMdl = IoAllocateMdl(
        m_MappedSectionBase,
        kDucksVacBufferBytes,
        FALSE,
        FALSE,
        nullptr);
    if (!m_SharedMdl) {
        CloseSharedRing();
        return STATUS_INSUFFICIENT_RESOURCES;
    }

    __try {
        MmProbeAndLockPages(m_SharedMdl, KernelMode, IoModifyAccess);
        m_SharedMdlLocked = TRUE;
    } __except (EXCEPTION_EXECUTE_HANDLER) {
        status = GetExceptionCode();
        CloseSharedRing();
        return status;
    }

    m_SharedHeader = static_cast<DucksVacSharedHeader*>(
        MmGetSystemAddressForMdlSafe(
            m_SharedMdl,
            NormalPagePriority | MdlMappingNoExecute));
    if (!m_SharedHeader) {
        CloseSharedRing();
        return STATUS_INSUFFICIENT_RESOURCES;
    }

    if (createdNew || !DucksVacIsHeaderValid(m_SharedHeader)) {
        RtlZeroMemory(m_SharedHeader, kDucksVacBufferBytes);
        DucksVacInitHeader(m_SharedHeader);
    }

    return STATUS_SUCCESS;
}

VOID CMiniportWaveRTStreamDucksVac::CloseSharedRing()
{
    m_SharedHeader = nullptr;

    if (m_SharedMdl) {
        if (m_SharedMdlLocked) {
            MmUnlockPages(m_SharedMdl);
            m_SharedMdlLocked = FALSE;
        }
        IoFreeMdl(m_SharedMdl);
        m_SharedMdl = nullptr;
    }

    if (m_MappedSectionBase) {
        MmUnmapViewInSystemSpace(m_MappedSectionBase);
        m_MappedSectionBase = nullptr;
        m_SharedViewSize = 0;
    }

    if (m_SectionObject) {
        ObDereferenceObject(m_SectionObject);
        m_SectionObject = nullptr;
    }

    if (m_SectionHandle) {
        ZwClose(m_SectionHandle);
        m_SectionHandle = nullptr;
    }
}

VOID CMiniportWaveRTStreamDucksVac::ClearNotificationEvents()
{
    KIRQL oldIrql;
    LIST_ENTRY toFree;
    InitializeListHead(&toFree);

    KeAcquireSpinLock(&m_EventLock, &oldIrql);
    while (!IsListEmpty(&m_NotificationList)) {
        PLIST_ENTRY entry = RemoveHeadList(&m_NotificationList);
        InsertTailList(&toFree, entry);
    }
    KeReleaseSpinLock(&m_EventLock, oldIrql);

    while (!IsListEmpty(&toFree)) {
        PLIST_ENTRY entry = RemoveHeadList(&toFree);
        auto* notif = CONTAINING_RECORD(entry, DucksVacNotificationEntry, ListEntry);
        ExFreePoolWithTag(notif, DUCKS_VAC_WAVERT_TAG);
    }
}

STDMETHODIMP_(NTSTATUS) CMiniportWaveRTStreamDucksVac::SetFormat(_In_ PKSDATAFORMAT DataFormat)
{
    PAGED_CODE();

    if (!DataFormat || DataFormat->FormatSize < sizeof(KSDATAFORMAT_WAVEFORMATEX)) {
        return STATUS_INVALID_PARAMETER;
    }

    const auto* wfxData = reinterpret_cast<const KSDATAFORMAT_WAVEFORMATEX*>(DataFormat);
    const WAVEFORMATEX* wfx = &wfxData->WaveFormatEx;

    if (wfx->nSamplesPerSec != DUCKS_VAC_SAMPLE_RATE || wfx->nChannels != DUCKS_VAC_CHANNELS) {
        return STATUS_NOT_SUPPORTED;
    }

    BOOLEAN isFloat32 = FALSE;
    BOOLEAN isPcm = FALSE;
    if (wfx->wFormatTag == WAVE_FORMAT_IEEE_FLOAT && wfx->wBitsPerSample == 32) {
        isFloat32 = TRUE;
    } else if (wfx->wFormatTag == WAVE_FORMAT_PCM &&
               (wfx->wBitsPerSample == 16 || wfx->wBitsPerSample == 32)) {
        isPcm = TRUE;
    } else if (wfx->wFormatTag == WAVE_FORMAT_EXTENSIBLE &&
               DataFormat->FormatSize >= sizeof(KSDATAFORMAT_WAVEFORMATEXTENSIBLE) &&
               wfx->cbSize >= (sizeof(WAVEFORMATEXTENSIBLE) - sizeof(WAVEFORMATEX))) {
        const auto* wfxe = reinterpret_cast<const WAVEFORMATEXTENSIBLE*>(wfx);
        if (IsEqualGUIDAligned(wfxe->SubFormat, KSDATAFORMAT_SUBTYPE_IEEE_FLOAT) &&
            wfx->wBitsPerSample == 32) {
            isFloat32 = TRUE;
        } else if (IsEqualGUIDAligned(wfxe->SubFormat, KSDATAFORMAT_SUBTYPE_PCM) &&
                   (wfx->wBitsPerSample == 16 || wfx->wBitsPerSample == 32)) {
            isPcm = TRUE;
        }
    } else if (IsEqualGUIDAligned(DataFormat->SubFormat, KSDATAFORMAT_SUBTYPE_IEEE_FLOAT) &&
               wfx->wBitsPerSample == 32) {
        isFloat32 = TRUE;
    } else if (IsEqualGUIDAligned(DataFormat->SubFormat, KSDATAFORMAT_SUBTYPE_PCM) &&
               (wfx->wBitsPerSample == 16 || wfx->wBitsPerSample == 32)) {
        isPcm = TRUE;
    }

    if (!isFloat32 && !isPcm) {
        return STATUS_NOT_SUPPORTED;
    }

    m_SampleRate = wfx->nSamplesPerSec;
    m_Channels = wfx->nChannels;
    m_IsFloat = isFloat32;
    m_BitsPerSample = wfx->wBitsPerSample;
    m_BytesPerSample = wfx->wBitsPerSample / 8u;
    return STATUS_SUCCESS;
}

STDMETHODIMP_(NTSTATUS) CMiniportWaveRTStreamDucksVac::AllocateAudioBuffer(
    _In_  ULONG RequestedSize,
    _Out_ PMDL* AudioBufferMdl,
    _Out_ ULONG* ActualSize,
    _Out_ ULONG* OffsetFromFirstPage,
    _Out_ MEMORY_CACHING_TYPE* CacheType)
{
    return AllocateBufferWithNotification(
        1,
        RequestedSize,
        AudioBufferMdl,
        ActualSize,
        OffsetFromFirstPage,
        CacheType);
}

STDMETHODIMP_(VOID) CMiniportWaveRTStreamDucksVac::FreeAudioBuffer(
    _In_opt_ PMDL AudioBufferMdl,
    _In_     ULONG BufferSize)
{
    FreeBufferWithNotification(AudioBufferMdl, BufferSize);
}

STDMETHODIMP_(NTSTATUS) CMiniportWaveRTStreamDucksVac::AllocateBufferWithNotification(
    _In_  ULONG NotificationCount,
    _In_  ULONG RequestedSize,
    _Out_ PMDL* AudioBufferMdl,
    _Out_ ULONG* ActualSize,
    _Out_ ULONG* OffsetFromFirstPage,
    _Out_ MEMORY_CACHING_TYPE* CacheType)
{
    PAGED_CODE();

    if (RequestedSize == 0 || !AudioBufferMdl || !ActualSize ||
        !OffsetFromFirstPage || !CacheType || !m_PortStream) {
        return STATUS_INVALID_PARAMETER;
    }

    const ULONG frameBytes = (m_Channels * m_BytesPerSample) > 0 ? (m_Channels * m_BytesPerSample) : 4u;
    const ULONG notifCount = (NotificationCount > 0) ? NotificationCount : 1u;
    const ULONG alignUnit = frameBytes * notifCount;
    ULONG actualSize = (RequestedSize / alignUnit) * alignUnit;
    if (actualSize == 0) {
        actualSize = alignUnit;
    }

    PHYSICAL_ADDRESS highAddress;
    highAddress.HighPart = 0;
    highAddress.LowPart = MAXULONG;

    m_DmaMdl = m_PortStream->AllocatePagesForMdl(highAddress, actualSize);
    if (!m_DmaMdl) {
        return STATUS_INSUFFICIENT_RESOURCES;
    }

    m_DmaBuffer = m_PortStream->MapAllocatedPages(m_DmaMdl, MmCached);
    if (!m_DmaBuffer) {
        m_PortStream->FreePagesFromMdl(m_DmaMdl);
        m_DmaMdl = nullptr;
        return STATUS_INSUFFICIENT_RESOURCES;
    }
    RtlZeroMemory(m_DmaBuffer, actualSize);

    m_DmaBufferBytes = actualSize;
    m_DmaCursorBytes = 0;
    m_NotificationCount = notifCount;
    m_NotificationIntervalBytes = actualSize / notifCount;
    m_BytesSinceLastNotify = 0;

    *AudioBufferMdl = m_DmaMdl;
    *ActualSize = actualSize;
    *OffsetFromFirstPage = 0;
    *CacheType = MmCached;
    return STATUS_SUCCESS;
}

STDMETHODIMP_(VOID) CMiniportWaveRTStreamDucksVac::FreeBufferWithNotification(
    _In_opt_ PMDL AudioBufferMdl,
    _In_     ULONG BufferSize)
{
    UNREFERENCED_PARAMETER(BufferSize);

    PMDL mdlToFree = AudioBufferMdl ? AudioBufferMdl : m_DmaMdl;
    if (m_PortStream) {
        if (m_DmaBuffer && mdlToFree) {
            m_PortStream->UnmapAllocatedPages(m_DmaBuffer, mdlToFree);
        }
        if (mdlToFree) {
            m_PortStream->FreePagesFromMdl(mdlToFree);
        }
    }
    m_DmaBuffer = nullptr;
    m_DmaMdl = nullptr;
    m_DmaBufferBytes = 0;
}

STDMETHODIMP_(NTSTATUS) CMiniportWaveRTStreamDucksVac::RegisterNotificationEvent(
    _In_ PKEVENT NotificationEvent)
{
    if (!NotificationEvent) {
        return STATUS_INVALID_PARAMETER;
    }

    auto* notif = static_cast<DucksVacNotificationEntry*>(
        ExAllocatePool2(POOL_FLAG_NON_PAGED, sizeof(DucksVacNotificationEntry), DUCKS_VAC_WAVERT_TAG));
    if (!notif) {
        return STATUS_INSUFFICIENT_RESOURCES;
    }
    notif->Event = NotificationEvent;

    KIRQL oldIrql;
    KeAcquireSpinLock(&m_EventLock, &oldIrql);
    InsertTailList(&m_NotificationList, &notif->ListEntry);
    KeReleaseSpinLock(&m_EventLock, oldIrql);
    return STATUS_SUCCESS;
}

STDMETHODIMP_(NTSTATUS) CMiniportWaveRTStreamDucksVac::UnregisterNotificationEvent(
    _In_ PKEVENT NotificationEvent)
{
    DucksVacNotificationEntry* found = nullptr;

    KIRQL oldIrql;
    KeAcquireSpinLock(&m_EventLock, &oldIrql);
    for (PLIST_ENTRY entry = m_NotificationList.Flink;
         entry != &m_NotificationList;
         entry = entry->Flink) {
        auto* notif = CONTAINING_RECORD(entry, DucksVacNotificationEntry, ListEntry);
        if (notif->Event == NotificationEvent) {
            RemoveEntryList(entry);
            found = notif;
            break;
        }
    }
    KeReleaseSpinLock(&m_EventLock, oldIrql);

    if (!found) {
        return STATUS_NOT_FOUND;
    }

    ExFreePoolWithTag(found, DUCKS_VAC_WAVERT_TAG);
    return STATUS_SUCCESS;
}

STDMETHODIMP_(VOID) CMiniportWaveRTStreamDucksVac::GetHWLatency(
    _Out_ PKSRTAUDIO_HWLATENCY HwLatency)
{
    HwLatency->FifoSize = 0;
    HwLatency->ChipsetDelay = 0;
    HwLatency->CodecDelay = 0;
}

STDMETHODIMP_(NTSTATUS) CMiniportWaveRTStreamDucksVac::GetPositionRegister(
    _Out_ PKSRTAUDIO_HWREGISTER Register)
{
    UNREFERENCED_PARAMETER(Register);
    return STATUS_NOT_SUPPORTED;
}

STDMETHODIMP_(NTSTATUS) CMiniportWaveRTStreamDucksVac::GetClockRegister(
    _Out_ PKSRTAUDIO_HWREGISTER Register)
{
    UNREFERENCED_PARAMETER(Register);
    return STATUS_NOT_SUPPORTED;
}

STDMETHODIMP_(NTSTATUS) CMiniportWaveRTStreamDucksVac::SetState(_In_ KSSTATE State)
{
    if (State == m_State) {
        return STATUS_SUCCESS;
    }

    if (State == KSSTATE_RUN) {
        m_LastQpc = KeQueryPerformanceCounter(&m_QpcFreq);
        m_QpcRemainderTicks = 0;

        const ULONG periodMs = m_Endpoint ? m_Endpoint->notificationPeriodMs : 10u;
        LARGE_INTEGER dueTime;
        dueTime.QuadPart = -10000LL * static_cast<LONGLONG>(periodMs);
        KeSetTimerEx(&m_Timer, dueTime, static_cast<LONG>(periodMs), &m_Dpc);
    } else {
        KeCancelTimer(&m_Timer);
        if (State == KSSTATE_STOP) {
            m_DmaCursorBytes = 0;
            m_BytesSinceLastNotify = 0;
            m_QpcRemainderTicks = 0;
            InterlockedExchange64(&m_PlayPositionBytes, 0);
            InterlockedExchange64(&m_WritePositionBytes, 0);
        }
    }

    m_State = State;
    return STATUS_SUCCESS;
}

STDMETHODIMP_(NTSTATUS) CMiniportWaveRTStreamDucksVac::GetPosition(
    _Out_ PKSAUDIO_POSITION Position)
{
    if (!Position) {
        return STATUS_INVALID_PARAMETER;
    }

    Position->PlayOffset = static_cast<ULONGLONG>(
        InterlockedCompareExchange64(&m_PlayPositionBytes, 0, 0));
    Position->WriteOffset = static_cast<ULONGLONG>(
        InterlockedCompareExchange64(&m_WritePositionBytes, 0, 0));
    return STATUS_SUCCESS;
}

VOID CMiniportWaveRTStreamDucksVac::TimerDpcThunk(
    _In_ PKDPC Dpc,
    _In_opt_ PVOID DeferredContext,
    _In_opt_ PVOID SystemArgument1,
    _In_opt_ PVOID SystemArgument2)
{
    UNREFERENCED_PARAMETER(Dpc);
    UNREFERENCED_PARAMETER(SystemArgument1);
    UNREFERENCED_PARAMETER(SystemArgument2);

    auto* self = static_cast<CMiniportWaveRTStreamDucksVac*>(DeferredContext);
    if (self) {
        self->OnTimerTick();
    }
}

VOID CMiniportWaveRTStreamDucksVac::OnTimerTick()
{
    if (m_State != KSSTATE_RUN || !m_DmaBuffer || m_DmaBufferBytes == 0) {
        return;
    }

    const ULONG frameBytes = m_Channels * m_BytesPerSample;
    ULONG framesToPump = 0;

    if (m_QpcFreq.QuadPart > 0) {
        LARGE_INTEGER now = KeQueryPerformanceCounter(nullptr);
        LONGLONG deltaTicks = (now.QuadPart - m_LastQpc.QuadPart) + m_QpcRemainderTicks;
        m_LastQpc = now;

        if (deltaTicks > 0) {
            LONGLONG num = deltaTicks * static_cast<LONGLONG>(m_SampleRate);
            LONGLONG elapsedFrames = num / m_QpcFreq.QuadPart;
            if (elapsedFrames > 0) {
                LONGLONG consumedTicks = (elapsedFrames * m_QpcFreq.QuadPart) / static_cast<LONGLONG>(m_SampleRate);
                m_QpcRemainderTicks = deltaTicks - consumedTicks;
                const ULONG maxFrames = m_DmaBufferBytes / frameBytes;
                framesToPump = (elapsedFrames > static_cast<LONGLONG>(maxFrames))
                    ? maxFrames
                    : static_cast<ULONG>(elapsedFrames);
            } else {
                m_QpcRemainderTicks = deltaTicks;
            }
        }
    } else {
        const ULONG periodMs = m_Endpoint ? m_Endpoint->notificationPeriodMs : 10u;
        framesToPump = (m_SampleRate * periodMs) / 1000u;
    }

    if (framesToPump > 0) {
        PumpFrames(framesToPump);
    }
}

VOID CMiniportWaveRTStreamDucksVac::PumpFrames(_In_ ULONG FrameCount)
{
    const ULONG frameBytes = m_Channels * m_BytesPerSample;
    const ULONG chunkBytes = FrameCount * frameBytes;
    if (frameBytes == 0 || chunkBytes == 0 || !m_DmaBuffer || m_DmaBufferBytes == 0) {
        return;
    }

    ULONG offset = m_DmaCursorBytes;
    ULONG remainingFrames = FrameCount;

    while (remainingFrames > 0) {
        const ULONG bytesToEnd = m_DmaBufferBytes - offset;
        ULONG sliceFrames = bytesToEnd / frameBytes;
        if (sliceFrames == 0) {
            offset = 0;
            continue;
        }
        if (sliceFrames > remainingFrames) {
            sliceFrames = remainingFrames;
        }

        const ULONG sliceBytes = sliceFrames * frameBytes;
        auto* dmaPtr = static_cast<UCHAR*>(m_DmaBuffer) + offset;

        if (m_SharedHeader) {
            if (m_IsFloat) {
                if (m_Capture) {
                    /* Capture (Mic / Stream): read from Ducks user-mode ring -> DMA */
                    DucksVacRingReadFrames(
                        m_SharedHeader,
                        reinterpret_cast<float*>(dmaPtr),
                        sliceFrames);
                } else {
                    /* Render (Game / Chat / Media): DMA -> Ducks user-mode ring */
                    DucksVacRingWriteFrames(
                        m_SharedHeader,
                        reinterpret_cast<const float*>(dmaPtr),
                        sliceFrames);
                }
            } else {
                constexpr ULONG kBatchFrames = 128u;
                float tmp[kBatchFrames * DUCKS_VAC_CHANNELS];
                ULONG batchDone = 0;

                while (batchDone < sliceFrames) {
                    ULONG batch = sliceFrames - batchDone;
                    if (batch > kBatchFrames) {
                        batch = kBatchFrames;
                    }
                    const ULONG sampleCount = batch * m_Channels;
                    UCHAR* batchPtr = dmaPtr + (batchDone * frameBytes);

                    if (m_Capture) {
                        DucksVacRingReadFrames(m_SharedHeader, tmp, batch);
                        if (m_BitsPerSample == 16) {
                            auto* dst = reinterpret_cast<SHORT*>(batchPtr);
                            for (ULONG s = 0; s < sampleCount; ++s) {
                                float v = tmp[s];
                                if (v > 1.0f) v = 1.0f;
                                else if (v < -1.0f) v = -1.0f;
                                dst[s] = static_cast<SHORT>(v * 32767.0f);
                            }
                        } else {
                            auto* dst = reinterpret_cast<LONG*>(batchPtr);
                            for (ULONG s = 0; s < sampleCount; ++s) {
                                float v = tmp[s];
                                if (v > 1.0f) v = 1.0f;
                                else if (v < -1.0f) v = -1.0f;
                                dst[s] = static_cast<LONG>(v * 2147483647.0f);
                            }
                        }
                    } else {
                        if (m_BitsPerSample == 16) {
                            const auto* src = reinterpret_cast<const SHORT*>(batchPtr);
                            for (ULONG s = 0; s < sampleCount; ++s) {
                                tmp[s] = static_cast<float>(src[s]) * (1.0f / 32768.0f);
                            }
                        } else {
                            const auto* src = reinterpret_cast<const LONG*>(batchPtr);
                            for (ULONG s = 0; s < sampleCount; ++s) {
                                tmp[s] = static_cast<float>(src[s]) * (1.0f / 2147483648.0f);
                            }
                        }
                        DucksVacRingWriteFrames(m_SharedHeader, tmp, batch);
                    }

                    batchDone += batch;
                }
            }
        } else if (m_Capture) {
            RtlZeroMemory(dmaPtr, sliceBytes);
        }

        offset = (offset + sliceBytes) % m_DmaBufferBytes;
        remainingFrames -= sliceFrames;
    }

    m_DmaCursorBytes = offset;
    InterlockedExchange64(&m_PlayPositionBytes, offset);
    InterlockedExchange64(&m_WritePositionBytes, offset);

    m_BytesSinceLastNotify += chunkBytes;
    if (m_NotificationIntervalBytes > 0 &&
        m_BytesSinceLastNotify >= m_NotificationIntervalBytes) {
        m_BytesSinceLastNotify %= m_NotificationIntervalBytes;

        KIRQL oldIrql;
        KeAcquireSpinLock(&m_EventLock, &oldIrql);
        for (PLIST_ENTRY entry = m_NotificationList.Flink;
             entry != &m_NotificationList;
             entry = entry->Flink) {
            auto* notif = CONTAINING_RECORD(entry, DucksVacNotificationEntry, ListEntry);
            if (notif->Event) {
                KeSetEvent(notif->Event, IO_SOUND_INCREMENT, FALSE);
            }
        }
        KeReleaseSpinLock(&m_EventLock, oldIrql);
    }
}

/* ------------------------------------------------------------------------- */
/* CMiniportWaveRTDucksVac Implementation                                    */
/* ------------------------------------------------------------------------- */

CMiniportWaveRTDucksVac::CMiniportWaveRTDucksVac(
    _In_ PUNKNOWN OuterUnknown,
    _In_ const DucksVacEndpointDesc* Endpoint)
    : CUnknown(OuterUnknown),
      m_Endpoint(Endpoint),
      m_Port(nullptr)
{
}

CMiniportWaveRTDucksVac::~CMiniportWaveRTDucksVac()
{
    if (m_Port) {
        m_Port->Release();
        m_Port = nullptr;
    }
}

STDMETHODIMP_(NTSTATUS) CMiniportWaveRTDucksVac::NonDelegatingQueryInterface(
    _In_ REFIID Interface,
    _Out_ PVOID* Object)
{
    PAGED_CODE();
    ASSERT(Object);

    if (IsEqualGUIDAligned(Interface, IID_IUnknown)) {
        *Object = PVOID(PUNKNOWN(this));
    } else if (IsEqualGUIDAligned(Interface, IID_IMiniport)) {
        *Object = PVOID(PMINIPORT(this));
    } else if (IsEqualGUIDAligned(Interface, IID_IMiniportWaveRT)) {
        *Object = PVOID(PMINIPORTWAVERT(this));
    } else {
        *Object = nullptr;
        return STATUS_INVALID_PARAMETER;
    }

    PUNKNOWN(*Object)->AddRef();
    return STATUS_SUCCESS;
}

STDMETHODIMP_(NTSTATUS) CMiniportWaveRTDucksVac::Init(
    _In_ PUNKNOWN UnknownAdapter,
    _In_ PRESOURCELIST ResourceList,
    _In_ PPORTWAVERT Port)
{
    PAGED_CODE();
    UNREFERENCED_PARAMETER(UnknownAdapter);
    UNREFERENCED_PARAMETER(ResourceList);

    if (!Port || !m_Endpoint) {
        return STATUS_INVALID_PARAMETER;
    }

    m_Port = Port;
    m_Port->AddRef();
    return STATUS_SUCCESS;
}

STDMETHODIMP_(NTSTATUS) CMiniportWaveRTDucksVac::GetDescription(
    _Out_ PPCFILTER_DESCRIPTOR* Description)
{
    PAGED_CODE();

    if (!Description || !m_Endpoint) {
        return STATUS_INVALID_PARAMETER;
    }

    *Description = (m_Endpoint->direction == DucksVacDirection_Render)
        ? &gDucksVacRenderFilterDescriptor
        : &gDucksVacCaptureFilterDescriptor;
    return STATUS_SUCCESS;
}

STDMETHODIMP_(NTSTATUS) CMiniportWaveRTDucksVac::DataRangeIntersection(
    _In_  ULONG PinId,
    _In_  PKSDATARANGE DataRange,
    _In_  PKSDATARANGE MatchingDataRange,
    _In_  ULONG OutputBufferLength,
    _Out_opt_ PVOID ResultantFormat,
    _Out_ ULONG* ResultantFormatLength)
{
    PAGED_CODE();

    if (PinId != 0 || !DataRange || !ResultantFormatLength) {
        return STATUS_NO_MATCH;
    }

    if (!IsGuidMatchOrWildcard(DataRange->MajorFormat, KSDATAFORMAT_TYPE_AUDIO)) {
        return STATUS_NO_MATCH;
    }

    BOOLEAN useFloat = FALSE;
    ULONG bits = 16;

    if (IsEqualGUIDAligned(DataRange->SubFormat, KSDATAFORMAT_SUBTYPE_IEEE_FLOAT) ||
        (MatchingDataRange != nullptr &&
         IsEqualGUIDAligned(MatchingDataRange->SubFormat, KSDATAFORMAT_SUBTYPE_IEEE_FLOAT) &&
         IsGuidMatchOrWildcard(DataRange->SubFormat, KSDATAFORMAT_SUBTYPE_IEEE_FLOAT))) {
        useFloat = TRUE;
        bits = 32;
    } else if (IsGuidMatchOrWildcard(DataRange->SubFormat, KSDATAFORMAT_SUBTYPE_PCM)) {
        useFloat = FALSE;
        if (DataRange->FormatSize >= sizeof(KSDATARANGE_AUDIO)) {
            const auto* audioRange = reinterpret_cast<const KSDATARANGE_AUDIO*>(DataRange);
            if (audioRange->MinimumBitsPerSample <= 32 && audioRange->MaximumBitsPerSample >= 32) {
                bits = 32;
            } else if (audioRange->MinimumBitsPerSample <= 16 && audioRange->MaximumBitsPerSample >= 16) {
                bits = 16;
            } else {
                return STATUS_NO_MATCH;
            }
        } else {
            bits = 16;
        }
    } else {
        return STATUS_NO_MATCH;
    }

    if (DataRange->FormatSize >= sizeof(KSDATARANGE_AUDIO)) {
        const auto* audioRange = reinterpret_cast<const KSDATARANGE_AUDIO*>(DataRange);
        if (audioRange->MaximumChannels < DUCKS_VAC_CHANNELS ||
            audioRange->MinimumBitsPerSample > bits ||
            audioRange->MaximumBitsPerSample < bits ||
            audioRange->MinimumSampleFrequency > DUCKS_VAC_SAMPLE_RATE ||
            audioRange->MaximumSampleFrequency < DUCKS_VAC_SAMPLE_RATE) {
            return STATUS_NO_MATCH;
        }
    }

    const ULONG requiredSize = sizeof(KSDATAFORMAT_WAVEFORMATEXTENSIBLE);
    *ResultantFormatLength = requiredSize;
    if (OutputBufferLength == 0) {
        return STATUS_BUFFER_OVERFLOW;
    }
    if (OutputBufferLength < requiredSize || !ResultantFormat) {
        return STATUS_BUFFER_TOO_SMALL;
    }

    const ULONG bytesPerSample = bits / 8u;
    auto* out = static_cast<PKSDATAFORMAT_WAVEFORMATEXTENSIBLE>(ResultantFormat);
    RtlZeroMemory(out, requiredSize);

    out->DataFormat.FormatSize = requiredSize;
    out->DataFormat.SampleSize = DUCKS_VAC_CHANNELS * bytesPerSample;
    out->DataFormat.MajorFormat = KSDATAFORMAT_TYPE_AUDIO;
    out->DataFormat.SubFormat = useFloat ? KSDATAFORMAT_SUBTYPE_IEEE_FLOAT : KSDATAFORMAT_SUBTYPE_PCM;
    out->DataFormat.Specifier = KSDATAFORMAT_SPECIFIER_WAVEFORMATEX;

    WAVEFORMATEXTENSIBLE* wfxe = &out->WaveFormatExt;
    wfxe->Format.wFormatTag = WAVE_FORMAT_EXTENSIBLE;
    wfxe->Format.nChannels = static_cast<WORD>(DUCKS_VAC_CHANNELS);
    wfxe->Format.nSamplesPerSec = DUCKS_VAC_SAMPLE_RATE;
    wfxe->Format.wBitsPerSample = static_cast<WORD>(bits);
    wfxe->Format.nBlockAlign = static_cast<WORD>(DUCKS_VAC_CHANNELS * bytesPerSample);
    wfxe->Format.nAvgBytesPerSec = DUCKS_VAC_SAMPLE_RATE * wfxe->Format.nBlockAlign;
    wfxe->Format.cbSize = sizeof(WAVEFORMATEXTENSIBLE) - sizeof(WAVEFORMATEX);
    wfxe->Samples.wValidBitsPerSample = static_cast<WORD>(bits);
    wfxe->dwChannelMask = KSAUDIO_SPEAKER_STEREO;
    wfxe->SubFormat = useFloat ? KSDATAFORMAT_SUBTYPE_IEEE_FLOAT : KSDATAFORMAT_SUBTYPE_PCM;

    return STATUS_SUCCESS;
}

STDMETHODIMP_(NTSTATUS) CMiniportWaveRTDucksVac::NewStream(
    _Out_ PMINIPORTWAVERTSTREAM* Stream,
    _In_  PPORTWAVERTSTREAM PortStream,
    _In_  ULONG Pin,
    _In_  BOOLEAN Capture,
    _In_  PKSDATAFORMAT DataFormat)
{
    PAGED_CODE();
    UNREFERENCED_PARAMETER(Pin);

    if (!Stream || !PortStream || !DataFormat) {
        return STATUS_INVALID_PARAMETER;
    }

    auto* streamObj = new (NonPagedPoolNx, DUCKS_VAC_WAVERT_TAG)
        CMiniportWaveRTStreamDucksVac(nullptr, this, Capture);
    if (!streamObj) {
        return STATUS_INSUFFICIENT_RESOURCES;
    }

    streamObj->AddRef();
    NTSTATUS status = streamObj->Init(PortStream, m_Endpoint, DataFormat);
    if (!NT_SUCCESS(status)) {
        streamObj->Release();
        return status;
    }

    *Stream = streamObj;
    return STATUS_SUCCESS;
}

STDMETHODIMP_(NTSTATUS) CMiniportWaveRTDucksVac::GetDeviceDescription(
    _Out_ PDEVICE_DESCRIPTION DeviceDescription)
{
    PAGED_CODE();

    if (!DeviceDescription) {
        return STATUS_INVALID_PARAMETER;
    }

    RtlZeroMemory(DeviceDescription, sizeof(DEVICE_DESCRIPTION));
    DeviceDescription->Version = DEVICE_DESCRIPTION_VERSION;
    DeviceDescription->Master = TRUE;
    DeviceDescription->ScatterGather = TRUE;
    DeviceDescription->Dma32BitAddresses = TRUE;
    DeviceDescription->Dma64BitAddresses = TRUE;
    DeviceDescription->InterfaceType = Internal;
    DeviceDescription->MaximumLength = DUCKS_VAC_CAPACITY_FRAMES * DUCKS_VAC_CHANNELS * sizeof(float);
    return STATUS_SUCCESS;
}

/* ------------------------------------------------------------------------- */
/* Factory Function Called by adapter.cpp                                    */
/* ------------------------------------------------------------------------- */

extern "C" NTSTATUS DucksVacCreateMiniportWaveRT(
    _Out_ PUNKNOWN* Unknown,
    _In_  const DucksVacEndpointDesc* Endpoint,
    _In_  POOL_TYPE PoolType)
{
    PAGED_CODE();
    UNREFERENCED_PARAMETER(PoolType);

    if (!Unknown || !Endpoint) {
        return STATUS_INVALID_PARAMETER;
    }

    auto* miniport = new (NonPagedPoolNx, DUCKS_VAC_WAVERT_TAG)
        CMiniportWaveRTDucksVac(nullptr, Endpoint);
    if (!miniport) {
        return STATUS_INSUFFICIENT_RESOURCES;
    }

    miniport->AddRef();
    *Unknown = static_cast<PUNKNOWN>(static_cast<PMINIPORTWAVERT>(miniport));
    return STATUS_SUCCESS;
}
