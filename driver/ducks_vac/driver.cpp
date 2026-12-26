/*
 * driver.cpp — WDM / PortCls DriverEntry and PnP/Power dispatch shell for
 * the Ducks Virtual Audio Driver (derived from Microsoft SysVAD architecture).
 *
 * Required Windows Driver Kit (WDK) headers:
 *   <ntddk.h>
 *   <wdm.h>
 *   <portcls.h>
 *   <ks.h>
 *   <ksmedia.h>
 *
 * Link libraries (WDK):
 *   portcls.lib, ksguid.lib, stdunk.lib, ntoskrnl.lib, hal.lib
 *
 * NOTE: Not built by Bazel because the WDK toolchain is not present in the
 *       standard Ducks app build environment. See README.md & build-driver.ps1.
 */

#include <ntddk.h>
#include <portcls.h>
#include <ks.h>
#include <ksmedia.h>

#include "endpoints.h"

#define DUCKS_VAC_POOL_TAG 'kcuD' /* 'Duck' in debugger pool listings */

/* Implemented in adapter.cpp */
extern "C" NTSTATUS DucksVacStartDevice(
    _In_ PDEVICE_OBJECT DeviceObject,
    _In_ PIRP Irp,
    _In_ PRESOURCELIST ResourceList);

/* Saved original PortCls dispatch routines so we can chain safely. */
static PDRIVER_DISPATCH gOriginalPnpDispatch = nullptr;
static PDRIVER_UNLOAD gOriginalDriverUnload = nullptr;

/* Tracks active root-enumerated adapter instances. */
static LONG gActiveDevices = 0;

/* ------------------------------------------------------------------------- */
/* PnP & Power IRP Handlers                                                  */
/* ------------------------------------------------------------------------- */

static NTSTATUS DucksVacAddDevice(
    _In_ PDRIVER_OBJECT DriverObject,
    _In_ PDEVICE_OBJECT PhysicalDeviceObject)
{
    PAGED_CODE();

    /*
     * PortCls creates the FDO, attaches it to the PDO, and reserves space for
     * up to (DucksVacEndpoint_Count * 2) subdevices (WaveRT + Topology per
     * endpoint).
     */
    const ULONG maxSubdevices = DucksVacEndpoint_Count * 2;
    NTSTATUS status = PcAddAdapterDevice(
        DriverObject,
        PhysicalDeviceObject,
        DucksVacStartDevice,
        maxSubdevices,
        0);

    if (NT_SUCCESS(status)) {
        InterlockedIncrement(&gActiveDevices);
    }

    return status;
}

static NTSTATUS DucksVacPnpDispatch(
    _In_ PDEVICE_OBJECT DeviceObject,
    _In_ PIRP Irp)
{
    PAGED_CODE();

    PIO_STACK_LOCATION stack = IoGetCurrentIrpStackLocation(Irp);
    if (stack && stack->MinorFunction == IRP_MN_REMOVE_DEVICE) {
        if (InterlockedDecrement(&gActiveDevices) < 0) {
            InterlockedExchange(&gActiveDevices, 0);
        }
    }

    if (gOriginalPnpDispatch) {
        return gOriginalPnpDispatch(DeviceObject, Irp);
    }

    return PcDispatchIrp(DeviceObject, Irp);
}

static VOID DucksVacDriverUnload(
    _In_ PDRIVER_OBJECT DriverObject)
{
    PAGED_CODE();

    if (gOriginalDriverUnload) {
        gOriginalDriverUnload(DriverObject);
    }
}

/* ------------------------------------------------------------------------- */
/* DriverEntry                                                               */
/* ------------------------------------------------------------------------- */

extern "C" NTSTATUS DriverEntry(
    _In_ PDRIVER_OBJECT DriverObject,
    _In_ PUNICODE_STRING RegistryPath)
{
    NTSTATUS status = STATUS_SUCCESS;

    /* Opt into NonPagedPoolNx by default on Windows 8+ kernels. */
    ExInitializeDriverRuntime(DrvRtPoolNxOptIn);

    status = PcInitializeAdapterDriver(
        DriverObject,
        RegistryPath,
        DucksVacAddDevice);
    if (!NT_SUCCESS(status)) {
        return status;
    }

    /* Intercept PnP removal so global bookkeeping stays accurate. */
    gOriginalPnpDispatch = DriverObject->MajorFunction[IRP_MJ_PNP];
    DriverObject->MajorFunction[IRP_MJ_PNP] = DucksVacPnpDispatch;

    gOriginalDriverUnload = DriverObject->DriverUnload;
    DriverObject->DriverUnload = DucksVacDriverUnload;

    return STATUS_SUCCESS;
}
