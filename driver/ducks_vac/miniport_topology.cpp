/*
 * miniport_topology.cpp — Minimal Topology Miniport for the Ducks Virtual
 * Audio Driver (derived from Microsoft SysVAD architecture).
 *
 * Exposes a 2-pin pass-through topology filter per endpoint so Windows Audio
 * Endpoint Builder instantiates all 5 endpoints with the exact friendly names
 * registered in `ducks_vac.inf` (`MediaCategories`) and always reports each
 * virtual jack as plugged in (`KSPROPERTY_JACK_DESCRIPTION`).
 *
 * Physical connection pin indices (MUST match `adapter.cpp`):
 *   - Render  (Game, Chat, Media): Pin 0 (IN, bridge from WaveRT:1) -> Pin 1 (OUT, KSNODETYPE_SPEAKER)
 *   - Capture (Mic, Stream)      : Pin 0 (IN, KSNODETYPE_MICROPHONE) -> Pin 1 (OUT, bridge to WaveRT:1)
 */

#include <ntifs.h>
#include <portcls.h>
#include <ks.h>
#include <ksmedia.h>
#include <stdunk.h>

#include "endpoints.h"

#define DUCKS_VAC_TOPO_TAG 'tVcD'

/* ------------------------------------------------------------------------- */
/* Static Bridge Data Range & Filter Connections                             */
/* ------------------------------------------------------------------------- */

static KSDATARANGE gDucksVacTopoBridgeDataRange = {
    sizeof(KSDATARANGE),
    0,
    0,
    0,
    STATICGUIDOF(KSDATAFORMAT_TYPE_AUDIO),
    STATICGUIDOF(KSDATAFORMAT_SUBTYPE_ANALOG),
    STATICGUIDOF(KSDATAFORMAT_SPECIFIER_NONE)
};

static PKSDATARANGE gDucksVacTopoBridgeDataRanges[] = {
    &gDucksVacTopoBridgeDataRange
};

static PCCONNECTION_DESCRIPTOR gDucksVacTopoConnections[] = {
    { PCFILTER_NODE, 0, PCFILTER_NODE, 1 }
};

static GUID gDucksVacTopoCategories[] = {
    STATICGUIDOF(KSCATEGORY_AUDIO),
    STATICGUIDOF(KSCATEGORY_TOPOLOGY)
};

/* ------------------------------------------------------------------------- */
/* CMiniportTopologyDucksVac Declaration                                     */
/* ------------------------------------------------------------------------- */

class CMiniportTopologyDucksVac :
    public IMiniportTopology,
    public CUnknown
{
public:
    DECLARE_STD_UNKNOWN();

    CMiniportTopologyDucksVac(
        _In_ PUNKNOWN OuterUnknown,
        _In_ const DucksVacEndpointDesc* Endpoint);
    ~CMiniportTopologyDucksVac();

    /* IMiniport */
    STDMETHODIMP_(NTSTATUS) GetDescription(_Out_ PPCFILTER_DESCRIPTOR* Description) override;
    STDMETHODIMP_(NTSTATUS) DataRangeIntersection(
        _In_  ULONG PinId,
        _In_  PKSDATARANGE DataRange,
        _In_  PKSDATARANGE MatchingDataRange,
        _In_  ULONG OutputBufferLength,
        _Out_opt_ PVOID ResultantFormat,
        _Out_ ULONG* ResultantFormatLength) override;

    /* IMiniportTopology */
    STDMETHODIMP_(NTSTATUS) Init(
        _In_ PUNKNOWN UnknownAdapter,
        _In_ PRESOURCELIST ResourceList,
        _In_ PPORTTOPOLOGY Port) override;

    static NTSTATUS PropertyHandlerJackDescription(
        _In_ PPCPROPERTY_REQUEST PropertyRequest);

private:
    VOID InitFilterDescriptor();

    const DucksVacEndpointDesc* m_Endpoint;
    PPORTTOPOLOGY m_Port;
    PCPIN_DESCRIPTOR m_Pins[2];
    PCFILTER_DESCRIPTOR m_FilterDescriptor;
    PCAUTOMATION_TABLE m_FilterAutomation;
    PCPROPERTY_ITEM m_JackPropertyItem;
};

/* ------------------------------------------------------------------------- */
/* Jack Description Property Handler                                         */
/* ------------------------------------------------------------------------- */

NTSTATUS CMiniportTopologyDucksVac::PropertyHandlerJackDescription(
    _In_ PPCPROPERTY_REQUEST PropertyRequest)
{
    PAGED_CODE();

    if (!PropertyRequest) {
        return STATUS_INVALID_PARAMETER;
    }

    if (PropertyRequest->MajorTarget &&
        PropertyRequest->Instance && PropertyRequest->InstanceSize >= sizeof(ULONG)) {
        PMINIPORTTOPOLOGY topo = nullptr;
        if (NT_SUCCESS(PropertyRequest->MajorTarget->QueryInterface(
                IID_IMiniportTopology,
                reinterpret_cast<PVOID*>(&topo))) && topo) {
            auto* self = static_cast<CMiniportTopologyDucksVac*>(topo);
            const DucksVacEndpointDesc* endpoint = self->m_Endpoint;
            topo->Release();

            if (endpoint) {
                const ULONG pinId = *static_cast<const ULONG*>(PropertyRequest->Instance);
                const ULONG expectedPinId =
                    (endpoint->direction == DucksVacDirection_Render) ? 1u : 0u;
                if (pinId != expectedPinId) {
                    return STATUS_INVALID_PARAMETER;
                }
            }
        }
    }

    if (PropertyRequest->Verb & KSPROPERTY_TYPE_BASICSUPPORT) {
        if (PropertyRequest->ValueSize == 0) {
            PropertyRequest->ValueSize = sizeof(ULONG);
            return STATUS_BUFFER_OVERFLOW;
        }
        if (PropertyRequest->ValueSize < sizeof(ULONG) || !PropertyRequest->Value) {
            return STATUS_BUFFER_TOO_SMALL;
        }
        *static_cast<PULONG>(PropertyRequest->Value) =
            KSPROPERTY_TYPE_BASICSUPPORT | KSPROPERTY_TYPE_GET;
        PropertyRequest->ValueSize = sizeof(ULONG);
        return STATUS_SUCCESS;
    }

    if (!(PropertyRequest->Verb & KSPROPERTY_TYPE_GET)) {
        return STATUS_INVALID_DEVICE_REQUEST;
    }

    const ULONG requiredSize = sizeof(KSMULTIPLE_ITEM) + sizeof(KSJACK_DESCRIPTION);
    if (PropertyRequest->ValueSize == 0) {
        PropertyRequest->ValueSize = requiredSize;
        return STATUS_BUFFER_OVERFLOW;
    }
    if (PropertyRequest->ValueSize < requiredSize || !PropertyRequest->Value) {
        return STATUS_BUFFER_TOO_SMALL;
    }

    auto* multiItem = static_cast<PKSMULTIPLE_ITEM>(PropertyRequest->Value);
    multiItem->Size = requiredSize;
    multiItem->Count = 1;

    auto* jackDesc = reinterpret_cast<PKSJACK_DESCRIPTION>(multiItem + 1);
    RtlZeroMemory(jackDesc, sizeof(KSJACK_DESCRIPTION));
    jackDesc->ChannelMapping = SPEAKER_FRONT_LEFT | SPEAKER_FRONT_RIGHT;
    jackDesc->Color = 0x00FFD43B; /* Ducks accent */
    jackDesc->ConnectionType = eConnTypeOtherDigital;
    jackDesc->GeoLocation = eGeoLocNotApplicable;
    jackDesc->GenLocation = eGenLocPrimaryBox;
    jackDesc->PortConnection = ePortConnUnknown;
    jackDesc->IsConnected = TRUE;

    PropertyRequest->ValueSize = requiredSize;
    return STATUS_SUCCESS;
}

/* ------------------------------------------------------------------------- */
/* CMiniportTopologyDucksVac Implementation                                  */
/* ------------------------------------------------------------------------- */

CMiniportTopologyDucksVac::CMiniportTopologyDucksVac(
    _In_ PUNKNOWN OuterUnknown,
    _In_ const DucksVacEndpointDesc* Endpoint)
    : CUnknown(OuterUnknown),
      m_Endpoint(Endpoint),
      m_Port(nullptr)
{
    RtlZeroMemory(m_Pins, sizeof(m_Pins));
    RtlZeroMemory(&m_FilterDescriptor, sizeof(m_FilterDescriptor));
    RtlZeroMemory(&m_FilterAutomation, sizeof(m_FilterAutomation));
    RtlZeroMemory(&m_JackPropertyItem, sizeof(m_JackPropertyItem));
    InitFilterDescriptor();
}

CMiniportTopologyDucksVac::~CMiniportTopologyDucksVac()
{
    if (m_Port) {
        m_Port->Release();
        m_Port = nullptr;
    }
}

VOID CMiniportTopologyDucksVac::InitFilterDescriptor()
{
    const bool isRender =
        m_Endpoint && m_Endpoint->direction == DucksVacDirection_Render;
    const GUID* endpointCategory =
        isRender ? &KSNODETYPE_SPEAKER : &KSNODETYPE_MICROPHONE;
    const GUID* endpointName =
        (m_Endpoint && m_Endpoint->nameGuid) ? m_Endpoint->nameGuid : endpointCategory;

    /* Automation table exposing KSPROPERTY_JACK_DESCRIPTION on the bridge pin. */
    m_JackPropertyItem.Set = &KSPROPSETID_Jack;
    m_JackPropertyItem.Id = KSPROPERTY_JACK_DESCRIPTION;
    m_JackPropertyItem.Flags = PCPROPERTY_ITEM_FLAG_GET | PCPROPERTY_ITEM_FLAG_BASICSUPPORT;
    m_JackPropertyItem.Handler = CMiniportTopologyDucksVac::PropertyHandlerJackDescription;

    m_FilterAutomation.PropertyItemSize = sizeof(PCPROPERTY_ITEM);
    m_FilterAutomation.PropertyCount = 1;
    m_FilterAutomation.Properties = &m_JackPropertyItem;

    /* Pin 0 */
    m_Pins[0].KsPinDescriptor.DataRangesCount = SIZEOF_ARRAY(gDucksVacTopoBridgeDataRanges);
    m_Pins[0].KsPinDescriptor.DataRanges = gDucksVacTopoBridgeDataRanges;
    m_Pins[0].KsPinDescriptor.DataFlow = KSPIN_DATAFLOW_IN;
    m_Pins[0].KsPinDescriptor.Communication = KSPIN_COMMUNICATION_NONE;
    m_Pins[0].AutomationTable = nullptr;
    if (isRender) {
        /* Render Pin 0: internal bridge receiving from WaveRT Pin 1 */
        m_Pins[0].KsPinDescriptor.Category = &KSCATEGORY_AUDIO;
        m_Pins[0].KsPinDescriptor.Name = nullptr;
    } else {
        /* Capture Pin 0: external microphone bridge pin */
        m_Pins[0].KsPinDescriptor.Category = endpointCategory;
        m_Pins[0].KsPinDescriptor.Name = endpointName;
    }

    /* Pin 1 */
    m_Pins[1].KsPinDescriptor.DataRangesCount = SIZEOF_ARRAY(gDucksVacTopoBridgeDataRanges);
    m_Pins[1].KsPinDescriptor.DataRanges = gDucksVacTopoBridgeDataRanges;
    m_Pins[1].KsPinDescriptor.DataFlow = KSPIN_DATAFLOW_OUT;
    m_Pins[1].KsPinDescriptor.Communication = KSPIN_COMMUNICATION_NONE;
    m_Pins[1].AutomationTable = nullptr;
    if (isRender) {
        /* Render Pin 1: external speaker bridge pin */
        m_Pins[1].KsPinDescriptor.Category = endpointCategory;
        m_Pins[1].KsPinDescriptor.Name = endpointName;
    } else {
        /* Capture Pin 1: internal bridge feeding WaveRT Pin 1 */
        m_Pins[1].KsPinDescriptor.Category = &KSCATEGORY_AUDIO;
        m_Pins[1].KsPinDescriptor.Name = nullptr;
    }

    /* Root filter descriptor */
    m_FilterDescriptor.Version = 0;
    m_FilterDescriptor.AutomationTable = &m_FilterAutomation;
    m_FilterDescriptor.PinSize = sizeof(PCPIN_DESCRIPTOR);
    m_FilterDescriptor.PinCount = SIZEOF_ARRAY(m_Pins);
    m_FilterDescriptor.Pins = m_Pins;
    m_FilterDescriptor.NodeSize = sizeof(PCNODE_DESCRIPTOR);
    m_FilterDescriptor.NodeCount = 0;
    m_FilterDescriptor.Nodes = nullptr;
    m_FilterDescriptor.ConnectionCount = SIZEOF_ARRAY(gDucksVacTopoConnections);
    m_FilterDescriptor.Connections = gDucksVacTopoConnections;
    m_FilterDescriptor.CategoryCount = SIZEOF_ARRAY(gDucksVacTopoCategories);
    m_FilterDescriptor.Categories = gDucksVacTopoCategories;
}

STDMETHODIMP_(NTSTATUS) CMiniportTopologyDucksVac::NonDelegatingQueryInterface(
    _In_ REFIID Interface,
    _Out_ PVOID* Object)
{
    PAGED_CODE();
    ASSERT(Object);

    if (IsEqualGUIDAligned(Interface, IID_IUnknown)) {
        *Object = PVOID(PUNKNOWN(this));
    } else if (IsEqualGUIDAligned(Interface, IID_IMiniport)) {
        *Object = PVOID(PMINIPORT(this));
    } else if (IsEqualGUIDAligned(Interface, IID_IMiniportTopology)) {
        *Object = PVOID(PMINIPORTTOPOLOGY(this));
    } else {
        *Object = nullptr;
        return STATUS_INVALID_PARAMETER;
    }

    PUNKNOWN(*Object)->AddRef();
    return STATUS_SUCCESS;
}

STDMETHODIMP_(NTSTATUS) CMiniportTopologyDucksVac::Init(
    _In_ PUNKNOWN UnknownAdapter,
    _In_ PRESOURCELIST ResourceList,
    _In_ PPORTTOPOLOGY Port)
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

STDMETHODIMP_(NTSTATUS) CMiniportTopologyDucksVac::GetDescription(
    _Out_ PPCFILTER_DESCRIPTOR* Description)
{
    PAGED_CODE();

    if (!Description) {
        return STATUS_INVALID_PARAMETER;
    }

    *Description = &m_FilterDescriptor;
    return STATUS_SUCCESS;
}

STDMETHODIMP_(NTSTATUS) CMiniportTopologyDucksVac::DataRangeIntersection(
    _In_  ULONG PinId,
    _In_  PKSDATARANGE DataRange,
    _In_  PKSDATARANGE MatchingDataRange,
    _In_  ULONG OutputBufferLength,
    _Out_opt_ PVOID ResultantFormat,
    _Out_ ULONG* ResultantFormatLength)
{
    PAGED_CODE();
    UNREFERENCED_PARAMETER(PinId);
    UNREFERENCED_PARAMETER(DataRange);
    UNREFERENCED_PARAMETER(MatchingDataRange);
    UNREFERENCED_PARAMETER(OutputBufferLength);
    UNREFERENCED_PARAMETER(ResultantFormat);
    UNREFERENCED_PARAMETER(ResultantFormatLength);
    return STATUS_NOT_SUPPORTED;
}

/* ------------------------------------------------------------------------- */
/* Factory Function Called by adapter.cpp                                    */
/* ------------------------------------------------------------------------- */

extern "C" NTSTATUS DucksVacCreateMiniportTopology(
    _Out_ PUNKNOWN* Unknown,
    _In_  const DucksVacEndpointDesc* Endpoint,
    _In_  POOL_TYPE PoolType)
{
    PAGED_CODE();
    UNREFERENCED_PARAMETER(PoolType);

    if (!Unknown || !Endpoint) {
        return STATUS_INVALID_PARAMETER;
    }

    auto* miniport = new (NonPagedPoolNx, DUCKS_VAC_TOPO_TAG)
        CMiniportTopologyDucksVac(nullptr, Endpoint);
    if (!miniport) {
        return STATUS_INSUFFICIENT_RESOURCES;
    }

    miniport->AddRef();
    *Unknown = static_cast<PUNKNOWN>(static_cast<PMINIPORTTOPOLOGY>(miniport));
    return STATUS_SUCCESS;
}
