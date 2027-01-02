# Hotkeys (`//ui/native/hotkeys`)

First-party, clean-room Node.js & Electron native addon providing low-level global keyboard hooks and shortcut detection using **Node-API (N-API)**. Built and linked directly with **Bazel 8**.

On Windows, it installs a non-blocking `WH_KEYBOARD_LL` hook on a dedicated message-loop thread so Ducks shortcuts fire globally—even while full-screen games or other apps hold focus—without swallowing or delaying keystrokes.

---

## Directory Layout

| Path | Responsibility |
| --- | --- |
| `BUILD` | Bazel rules defining `:hotkeys` (`node_native_module`), `:hotkeys_node_bin`, and `:hotkeys_js` |
| `index.js` | Thin JavaScript wrapper exposing the singleton `EventEmitter` instance and `Hotkeys` class |
| `index.d.ts` | TypeScript declarations (`HotkeyEvent`, `Hotkeys`, default singleton export) |
| `src/hotkeys_napi.cc` | C++20 Node-API implementation (`HotkeysManager`, Win32 `WH_KEYBOARD_LL` loop, thread-safe callbacks) |
| `src/win_delay_load_hook.cc` | Windows delay-load hook resolving Node-API symbols from `node.exe`, `electron.exe`, or `node.dll` |

---

## API Reference

```ts
import hotkeys, { type HotkeyEvent } from "./native/hotkeys";

// Start listening for global keyboard events
hotkeys.start();

// Listen to raw key transitions
hotkeys.on("keydown", (event: HotkeyEvent) => {
  console.log(event.rawcode, event.ctrlKey, event.shiftKey);
});

// Register a multi-key shortcut (Windows virtual-key codes)
const id = hotkeys.registerShortcut([162, 160, 77], (event) => {
  // Ctrl + Shift + M triggered
});

// Unregister by ID or key array
hotkeys.unregisterShortcut(id);
hotkeys.unregisterShortcut([162, 160, 77]);

// Remove all shortcuts and stop the background hook thread
hotkeys.unregisterAllShortcuts();
hotkeys.stop();
```

### `HotkeyEvent` Fields

| Field | Type | Description |
| --- | --- | --- |
| `type` | `"keydown" \| "keyup" \| "shortcut"` | Event category |
| `keycode` | `number` | Hardware scan code |
| `rawcode` | `number` | OS virtual-key code (`vkCode` on Windows) |
| `keychar` | `number` | Character code (currently `0` on low-level hook path) |
| `mask` | `number` | Modifier bitmask (`Shift=1`, `Ctrl=2`, `Meta=4`, `Alt=8`) |
| `time` | `number` | Event timestamp in milliseconds |
| `altKey` / `ctrlKey` / `shiftKey` / `metaKey` | `boolean` | Decoded modifier flags |
| `shortcutId` | `number?` | Present on `"shortcut"` events |
| `keys` | `number[]?` | Present on `"shortcut"` events |

### Methods

| Method | Signature | Description |
| --- | --- | --- |
| `start()` | `() => boolean` | Spawns the Win32 hook thread and waits until `SetWindowsHookExW` succeeds. Safe to call repeatedly. |
| `stop()` | `() => void` | Posts `WM_QUIT` to the hook thread, joins it cleanly, and clears pressed-key state. |
| `registerShortcut(keys, cb)` | `(number[], (e: HotkeyEvent) => void) => number` | Registers a chord shortcut and returns its numeric `shortcutId`. |
| `unregisterShortcut(keysOrId)` | `(number[] \| number) => boolean` | Unregisters a matching shortcut by ID or key array. |
| `unregisterAllShortcuts()` | `() => void` | Releases all shortcut `ThreadSafeFunction` handles and clears the table. |

---

## Architecture & Threading Model

- **Dedicated Win32 Hook Thread**: `HotkeysManager::Start()` spawns a background `std::thread`, forces creation of a message queue (`PeekMessageW`), registers `WH_KEYBOARD_LL`, and signals a condition variable before returning.
- **Pass-Through Guarantee**: `LowLevelKeyboardProc` always calls `CallNextHookEx(...)` so games and foreground apps continue receiving every keystroke unmodified.
- **Edge-Triggered Shortcuts**: Tracks currently pressed keys in `std::unordered_set<int32_t>` and fires each shortcut once per press cycle until one of its keys is released.
- **Thread-Safe JS Marshaling**: Events are pushed to JavaScript via `Napi::ThreadSafeFunction::NonBlockingCall`, so the OS hook callback never blocks waiting on the JS event loop.
- **ABI Stability**: Uses Node-API (`NAPI_VERSION=8`) with `@node_addon_api` and `@node_api_headers` (MIT) plus `src/win_delay_load_hook.cc` so the same compiled `hotkeys.node` loads inside both `node.exe` and `electron.exe`.
- **Clean Shutdown**: Registers `env.AddCleanupHook(...)` so the hook thread and callbacks tear down automatically when the environment exits.

> **Platform note**: Full global hooking is currently implemented on Windows (`_WIN32`). On non-Windows platforms, the addon compiles cleanly as a no-op stub so cross-platform Bazel/JS graphs remain valid.

---

## Building with Bazel

```powershell
# Build the native N-API addon (outputs bazel-bin/ui/native/hotkeys/hotkeys.node)
bazel build //ui/native/hotkeys:hotkeys_js
```

Electron packaging (`//ui:package`) copies `hotkeys.node` and `index.js` into `resources/native/hotkeys/`.
