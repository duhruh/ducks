#ifdef _WIN32

#ifndef WIN32_LEAN_AND_MEAN
#define WIN32_LEAN_AND_MEAN
#endif
#include <windows.h>
#include <delayimp.h>

namespace {

// Resolves Node-API symbols from the active host process (works for both
// node.exe and electron.exe, as well as builds exposing symbols via node.dll).
FARPROC WINAPI LoadHostLibraryHook(unsigned int event, PDelayLoadInfo info) {
  if (event != dliNotePreLoadLibrary) {
    return nullptr;
  }

  if (info == nullptr || info->szDll == nullptr) {
    return nullptr;
  }

  if (lstrcmpiA(info->szDll, "node.exe") != 0 &&
      lstrcmpiA(info->szDll, "electron.exe") != 0) {
    return nullptr;
  }

  HMODULE host = GetModuleHandleW(nullptr);
  if (host != nullptr && GetProcAddress(host, "napi_module_register") != nullptr) {
    return reinterpret_cast<FARPROC>(host);
  }

  HMODULE node_dll = GetModuleHandleW(L"node.dll");
  if (node_dll != nullptr && GetProcAddress(node_dll, "napi_module_register") != nullptr) {
    return reinterpret_cast<FARPROC>(node_dll);
  }

  return reinterpret_cast<FARPROC>(host);
}

}  // namespace

const PfnDliHook __pfnDliNotifyHook2 = LoadHostLibraryHook;

#endif  // _WIN32
