#pragma once

/*
 * shared_ring.h — Binary-compatible shared-memory ring buffer contract
 * shared between the Ducks Virtual Audio Driver (kernel-mode WaveRT miniport)
 * and the user-mode bridge (`audio/engine/mixer/virtual_driver_bridge.h`).
 *
 * Layout:
 *   Offset 0x00 .. 0x27 : DucksVacSharedHeader (40 bytes)
 *   Offset 0x28 .. end  : Interleaved float32 PCM samples
 *                         (capacityFrames * channels * sizeof(float))
 *
 * Total section size at defaults (48 kHz, 2 ch, 8192 frames):
 *   40 + (8192 * 2 * 4) = 65,576 bytes (~64 KiB)
 *
 * Concurrency:
 *   Single-producer / single-consumer (SPSC) lock-free ring using monotonically
 *   increasing 64-bit frame counters (`writeFrame` and `readFrame`).
 *   - In kernel mode (`_KERNEL_MODE`): use Interlocked*64 / KeMemoryBarrier().
 *   - In user mode (C++): use std::atomic<uint64_t> (or Interlocked*64 on MSVC)
 *     with acquire/release semantics.
 *
 * Required WDK header when compiling in kernel mode:
 *   #include <wdm.h>   (or <ntddk.h>)
 */

#ifdef _KERNEL_MODE
#include <ntdef.h>
#include <wdm.h>
#else
#include <stddef.h>
#include <stdint.h>
#include <string.h>
#ifdef __cplusplus
#include <atomic>
#endif
#endif

#ifdef __cplusplus
extern "C" {
#endif

/* ------------------------------------------------------------------------- */
/* Protocol & Format Constants                                               */
/* ------------------------------------------------------------------------- */

/* Little-endian ASCII 'DUCK' */
#define DUCKS_VAC_MAGIC           0x4B435544u
#define DUCKS_VAC_VERSION         1u
#define DUCKS_VAC_SAMPLE_RATE     48000u
#define DUCKS_VAC_CHANNELS        2u
#define DUCKS_VAC_CAPACITY_FRAMES 8192u
#define DUCKS_VAC_HEADER_BYTES    40u

#ifdef _KERNEL_MODE
typedef UINT32 ducks_u32_t;
typedef UINT64 ducks_u64_t;
#else
typedef uint32_t ducks_u32_t;
typedef uint64_t ducks_u64_t;
#endif

#ifdef __cplusplus
static constexpr ducks_u32_t kDucksVacMagic = DUCKS_VAC_MAGIC;
static constexpr ducks_u32_t kDucksVacVersion = DUCKS_VAC_VERSION;
static constexpr ducks_u32_t kDucksVacSampleRate = DUCKS_VAC_SAMPLE_RATE;
static constexpr ducks_u32_t kDucksVacChannels = DUCKS_VAC_CHANNELS;
static constexpr ducks_u32_t kDucksVacCapacityFrames = DUCKS_VAC_CAPACITY_FRAMES;
static constexpr ducks_u32_t kDucksVacSampleCount =
    kDucksVacCapacityFrames * kDucksVacChannels;
static constexpr ducks_u32_t kDucksVacBufferBytes =
    DUCKS_VAC_HEADER_BYTES + (kDucksVacSampleCount * static_cast<ducks_u32_t>(sizeof(float)));
#endif

/* ------------------------------------------------------------------------- */
/* Named Section Paths                                                       */
/*                                                                           */
/* Win32 user-mode (`CreateFileMappingW` / `OpenFileMappingW`) opens         */
/* `Global\DucksVac_*`. Kernel-mode (`ZwCreateSection` / `ZwOpenSection`)    */
/* accesses the exact same object via `\BaseNamedObjects\DucksVac_*`.        */
/* ------------------------------------------------------------------------- */

#define DUCKS_VAC_SHM_USER_MIC     L"Global\\DucksVac_Mic"
#define DUCKS_VAC_SHM_USER_GAME    L"Global\\DucksVac_Game"
#define DUCKS_VAC_SHM_USER_CHAT    L"Global\\DucksVac_Chat"
#define DUCKS_VAC_SHM_USER_MEDIA   L"Global\\DucksVac_Media"
#define DUCKS_VAC_SHM_USER_STREAM  L"Global\\DucksVac_Stream"

#define DUCKS_VAC_SHM_KERN_MIC     L"\\BaseNamedObjects\\DucksVac_Mic"
#define DUCKS_VAC_SHM_KERN_GAME    L"\\BaseNamedObjects\\DucksVac_Game"
#define DUCKS_VAC_SHM_KERN_CHAT    L"\\BaseNamedObjects\\DucksVac_Chat"
#define DUCKS_VAC_SHM_KERN_MEDIA   L"\\BaseNamedObjects\\DucksVac_Media"
#define DUCKS_VAC_SHM_KERN_STREAM  L"\\BaseNamedObjects\\DucksVac_Stream"

#ifdef __cplusplus
static constexpr const wchar_t* kDucksVacShmUserMic = DUCKS_VAC_SHM_USER_MIC;
static constexpr const wchar_t* kDucksVacShmUserGame = DUCKS_VAC_SHM_USER_GAME;
static constexpr const wchar_t* kDucksVacShmUserChat = DUCKS_VAC_SHM_USER_CHAT;
static constexpr const wchar_t* kDucksVacShmUserMedia = DUCKS_VAC_SHM_USER_MEDIA;
static constexpr const wchar_t* kDucksVacShmUserStream = DUCKS_VAC_SHM_USER_STREAM;

static constexpr const wchar_t* kDucksVacShmKernMic = DUCKS_VAC_SHM_KERN_MIC;
static constexpr const wchar_t* kDucksVacShmKernGame = DUCKS_VAC_SHM_KERN_GAME;
static constexpr const wchar_t* kDucksVacShmKernChat = DUCKS_VAC_SHM_KERN_CHAT;
static constexpr const wchar_t* kDucksVacShmKernMedia = DUCKS_VAC_SHM_KERN_MEDIA;
static constexpr const wchar_t* kDucksVacShmKernStream = DUCKS_VAC_SHM_KERN_STREAM;
#endif

/* ------------------------------------------------------------------------- */
/* Shared Header (exactly 40 bytes, naturally aligned)                       */
/* ------------------------------------------------------------------------- */

typedef struct DucksVacSharedHeader {
    ducks_u32_t magic;          /* Must equal kDucksVacMagic ('DUCK')      */
    ducks_u32_t version;        /* Must equal kDucksVacVersion (1)         */
    ducks_u32_t sampleRate;     /* Default: 48000                          */
    ducks_u32_t channels;       /* Default: 2 (interleaved stereo)         */
    ducks_u32_t capacityFrames; /* Default: 8192                           */
    ducks_u32_t reserved;       /* Reserved for flags; zero-initialized    */
    volatile ducks_u64_t writeFrame; /* Monotonic producer frame cursor    */
    volatile ducks_u64_t readFrame;  /* Monotonic consumer frame cursor    */
} DucksVacSharedHeader;

#ifdef __cplusplus
static_assert(sizeof(DucksVacSharedHeader) == DUCKS_VAC_HEADER_BYTES,
              "DucksVacSharedHeader must be exactly 40 bytes.");
#ifdef _KERNEL_MODE
static_assert(FIELD_OFFSET(DucksVacSharedHeader, writeFrame) == 24,
              "writeFrame offset must be 24.");
static_assert(FIELD_OFFSET(DucksVacSharedHeader, readFrame) == 32,
              "readFrame offset must be 32.");
#else
static_assert(offsetof(DucksVacSharedHeader, writeFrame) == 24,
              "writeFrame offset must be 24.");
static_assert(offsetof(DucksVacSharedHeader, readFrame) == 32,
              "readFrame offset must be 32.");
#endif
#elif defined(__STDC_VERSION__) && __STDC_VERSION__ >= 201112L
_Static_assert(sizeof(DucksVacSharedHeader) == DUCKS_VAC_HEADER_BYTES,
               "DucksVacSharedHeader must be exactly 40 bytes.");
#endif

/* ------------------------------------------------------------------------- */
/* Atomic Load/Store Helpers (Kernel Mode vs User Mode)                      */
/* ------------------------------------------------------------------------- */

static __inline ducks_u64_t DucksVacLoadAcquire64(const volatile ducks_u64_t* ptr) {
#ifdef _KERNEL_MODE
    ducks_u64_t val = (ducks_u64_t)InterlockedCompareExchange64(
        (volatile LONG64*)ptr, 0, 0);
    KeMemoryBarrier();
    return val;
#elif defined(__cplusplus)
    /* Note: Prefer std::atomic_ref<uint64_t> when compiling with C++20. */
    const auto* a = reinterpret_cast<const std::atomic<uint64_t>*>(ptr);
    return a->load(std::memory_order_acquire);
#else
    return *ptr;
#endif
}

static __inline void DucksVacStoreRelease64(volatile ducks_u64_t* ptr, ducks_u64_t value) {
#ifdef _KERNEL_MODE
    KeMemoryBarrier();
    InterlockedExchange64((volatile LONG64*)ptr, (LONG64)value);
#elif defined(__cplusplus)
    auto* a = reinterpret_cast<std::atomic<uint64_t>*>(ptr);
    a->store(value, std::memory_order_release);
#else
    *ptr = value;
#endif
}

static __inline float* DucksVacSampleData(DucksVacSharedHeader* header) {
    return (float*)((char*)header + sizeof(DucksVacSharedHeader));
}

static __inline const float* DucksVacSampleDataConst(const DucksVacSharedHeader* header) {
    return (const float*)((const char*)header + sizeof(DucksVacSharedHeader));
}

static __inline int DucksVacIsHeaderValid(const DucksVacSharedHeader* header) {
    if (!header) {
        return 0;
    }
    return header->magic == DUCKS_VAC_MAGIC &&
           header->version == DUCKS_VAC_VERSION &&
           header->channels > 0 &&
           header->capacityFrames > 0;
}

static __inline void DucksVacInitHeader(DucksVacSharedHeader* header) {
    if (!header) {
        return;
    }
    header->magic = DUCKS_VAC_MAGIC;
    header->version = DUCKS_VAC_VERSION;
    header->sampleRate = DUCKS_VAC_SAMPLE_RATE;
    header->channels = DUCKS_VAC_CHANNELS;
    header->capacityFrames = DUCKS_VAC_CAPACITY_FRAMES;
    header->reserved = 0;
    DucksVacStoreRelease64(&header->readFrame, 0);
    DucksVacStoreRelease64(&header->writeFrame, 0);
}

/*
 * Writes up to `frameCount` interleaved float32 frames into the ring.
 * If the ring does not have enough free space, oldest unread frames are
 * dropped by advancing only what fits (caller keeps real-time deadline).
 * Returns the number of frames actually written.
 */
static __inline ducks_u32_t DucksVacRingWriteFrames(
    DucksVacSharedHeader* header,
    const float* interleavedIn,
    ducks_u32_t frameCount) {
    ducks_u32_t cap;
    ducks_u32_t ch;
    ducks_u64_t wr;
    ducks_u64_t rd;
    ducks_u64_t used;
    ducks_u32_t freeFrames;
    ducks_u32_t toWrite;
    ducks_u32_t startIdx;
    ducks_u32_t firstPart;
    ducks_u32_t secondPart;
    float* ring;

    if (!DucksVacIsHeaderValid(header) || !interleavedIn || frameCount == 0) {
        return 0;
    }

    cap = header->capacityFrames;
    ch = header->channels;
    wr = DucksVacLoadAcquire64(&header->writeFrame);
    rd = DucksVacLoadAcquire64(&header->readFrame);
    used = (wr >= rd) ? (wr - rd) : 0;
    freeFrames = (used < cap) ? (ducks_u32_t)(cap - used) : 0;
    toWrite = (frameCount <= freeFrames) ? frameCount : freeFrames;
    if (toWrite == 0) {
        return 0;
    }

    ring = DucksVacSampleData(header);
    startIdx = (ducks_u32_t)(wr % cap);
    firstPart = cap - startIdx;
    if (firstPart > toWrite) {
        firstPart = toWrite;
    }
    secondPart = toWrite - firstPart;

    memcpy(ring + ((size_t)startIdx * ch),
           interleavedIn,
           (size_t)firstPart * ch * sizeof(float));
    if (secondPart > 0) {
        memcpy(ring,
               interleavedIn + ((size_t)firstPart * ch),
               (size_t)secondPart * ch * sizeof(float));
    }

    DucksVacStoreRelease64(&header->writeFrame, wr + toWrite);
    return toWrite;
}

/*
 * Reads up to `frameCount` interleaved float32 frames from the ring.
 * Remaining frames (if any, on underrun) are zero-filled to prevent glitches.
 * Returns the number of frames read from the ring (before zero-padding).
 */
static __inline ducks_u32_t DucksVacRingReadFrames(
    DucksVacSharedHeader* header,
    float* interleavedOut,
    ducks_u32_t frameCount) {
    ducks_u32_t cap;
    ducks_u32_t ch;
    ducks_u64_t wr;
    ducks_u64_t rd;
    ducks_u64_t avail;
    ducks_u32_t toRead;
    ducks_u32_t startIdx;
    ducks_u32_t firstPart;
    ducks_u32_t secondPart;
    const float* ring;

    if (!interleavedOut || frameCount == 0) {
        return 0;
    }
    if (!DucksVacIsHeaderValid(header)) {
        memset(interleavedOut, 0, (size_t)frameCount * DUCKS_VAC_CHANNELS * sizeof(float));
        return 0;
    }

    cap = header->capacityFrames;
    ch = header->channels;
    wr = DucksVacLoadAcquire64(&header->writeFrame);
    rd = DucksVacLoadAcquire64(&header->readFrame);
    avail = (wr >= rd) ? (wr - rd) : 0;
    if (avail > cap) {
        /* Producer lapped consumer: jump forward to stay low-latency. */
        rd = wr - cap;
        avail = cap;
    }

    toRead = (frameCount <= avail) ? frameCount : (ducks_u32_t)avail;
    if (toRead > 0) {
        ring = DucksVacSampleDataConst(header);
        startIdx = (ducks_u32_t)(rd % cap);
        firstPart = cap - startIdx;
        if (firstPart > toRead) {
            firstPart = toRead;
        }
        secondPart = toRead - firstPart;

        memcpy(interleavedOut,
               ring + ((size_t)startIdx * ch),
               (size_t)firstPart * ch * sizeof(float));
        if (secondPart > 0) {
            memcpy(interleavedOut + ((size_t)firstPart * ch),
                   ring,
                   (size_t)secondPart * ch * sizeof(float));
        }

        DucksVacStoreRelease64(&header->readFrame, rd + toRead);
    }

    if (toRead < frameCount) {
        memset(interleavedOut + ((size_t)toRead * ch),
               0,
               (size_t)(frameCount - toRead) * ch * sizeof(float));
    }
    return toRead;
}

#ifdef __cplusplus
} /* extern "C" */
#endif
