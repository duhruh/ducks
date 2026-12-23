#include <napi.h>
#include <uiohook.h>

#include <algorithm>
#include <atomic>
#include <cstdarg>
#include <cstdint>
#include <memory>
#include <mutex>
#include <set>
#include <thread>
#include <unordered_set>
#include <vector>

namespace {

struct KeyEventData {
  std::string type;
  uint16_t keycode;
  uint16_t rawcode;
  uint16_t keychar;
  uint16_t mask;
  uint64_t time;
  std::vector<int32_t> shortcut_keys;
  bool is_shortcut;
  int32_t shortcut_id;
};

struct ShortcutEntry {
  int32_t id;
  std::vector<int32_t> keys;
  std::set<int32_t> key_set;
  bool triggered;
  Napi::ThreadSafeFunction tsfn;
};

class UiohookManager {
 public:
  static UiohookManager& Instance() {
    static UiohookManager instance;
    return instance;
  }

  bool Start() {
    std::lock_guard<std::mutex> lock(lifecycle_mutex_);
    if (running_.load()) {
      return true;
    }

    hook_set_logger_proc(&LogProc);
    hook_set_dispatch_proc(&DispatchProc);

    running_.store(true);
    hook_thread_ = std::thread([this]() {
      int status = hook_run();
      running_.store(false);
      (void)status;
    });
    return true;
  }

  void Stop() {
    std::lock_guard<std::mutex> lock(lifecycle_mutex_);
    if (running_.load()) {
      hook_stop();
    }
    if (hook_thread_.joinable()) {
      hook_thread_.join();
    }
    running_.store(false);

    std::lock_guard<std::mutex> state_lock(state_mutex_);
    pressed_keys_.clear();
    for (auto& entry : shortcuts_) {
      entry->triggered = false;
    }
  }

  void SetEventCallback(Napi::Env env, Napi::Function cb) {
    std::lock_guard<std::mutex> lock(state_mutex_);
    if (has_event_tsfn_) {
      event_tsfn_.Release();
      has_event_tsfn_ = false;
    }
    event_tsfn_ = Napi::ThreadSafeFunction::New(
        env, cb, "uiohook_event_callback", 0, 1);
    has_event_tsfn_ = true;
  }

  void ClearEventCallback() {
    std::lock_guard<std::mutex> lock(state_mutex_);
    if (has_event_tsfn_) {
      event_tsfn_.Release();
      has_event_tsfn_ = false;
    }
  }

  int32_t RegisterShortcut(Napi::Env env,
                           const std::vector<int32_t>& keys,
                           Napi::Function cb) {
    if (keys.empty()) {
      return -1;
    }

    auto entry = std::make_shared<ShortcutEntry>();
    entry->keys = keys;
    entry->key_set.insert(keys.begin(), keys.end());
    entry->triggered = false;
    entry->tsfn = Napi::ThreadSafeFunction::New(
        env, cb, "uiohook_shortcut_callback", 0, 1);

    std::lock_guard<std::mutex> lock(state_mutex_);
    entry->id = next_shortcut_id_++;
    shortcuts_.push_back(std::move(entry));
    return shortcuts_.back()->id;
  }

  bool UnregisterShortcut(const std::vector<int32_t>& keys) {
    std::set<int32_t> target(keys.begin(), keys.end());
    std::lock_guard<std::mutex> lock(state_mutex_);
    bool removed = false;
    auto it = shortcuts_.begin();
    while (it != shortcuts_.end()) {
      if ((*it)->key_set == target) {
        (*it)->tsfn.Release();
        it = shortcuts_.erase(it);
        removed = true;
      } else {
        ++it;
      }
    }
    return removed;
  }

  bool UnregisterShortcutById(int32_t id) {
    std::lock_guard<std::mutex> lock(state_mutex_);
    for (auto it = shortcuts_.begin(); it != shortcuts_.end(); ++it) {
      if ((*it)->id == id) {
        (*it)->tsfn.Release();
        shortcuts_.erase(it);
        return true;
      }
    }
    return false;
  }

  void UnregisterAllShortcuts() {
    std::lock_guard<std::mutex> lock(state_mutex_);
    for (auto& entry : shortcuts_) {
      entry->tsfn.Release();
    }
    shortcuts_.clear();
  }

  void Shutdown() {
    Stop();
    UnregisterAllShortcuts();
    ClearEventCallback();
  }

 private:
  UiohookManager() = default;
  ~UiohookManager() { Shutdown(); }

  static bool LogProc(unsigned int /*level*/, const char* /*format*/, ...) {
    return true;
  }

  static int32_t NormalizeKeyCode(const keyboard_event_data& kb) {
#ifdef _WIN32
    return kb.rawcode != 0 ? static_cast<int32_t>(kb.rawcode)
                           : static_cast<int32_t>(kb.keycode);
#else
    return kb.keycode != 0 ? static_cast<int32_t>(kb.keycode)
                           : static_cast<int32_t>(kb.rawcode);
#endif
  }

  static void EmitKeyEvent(Napi::Env env,
                           Napi::Function js_cb,
                           KeyEventData* data) {
    std::unique_ptr<KeyEventData> owned(data);
    if (env == nullptr || js_cb == nullptr) {
      return;
    }

    Napi::Object obj = Napi::Object::New(env);
    obj.Set("type", Napi::String::New(env, owned->type));
    obj.Set("keycode", Napi::Number::New(env, owned->keycode));
    obj.Set("rawcode", Napi::Number::New(env, owned->rawcode));
    obj.Set("keychar", Napi::Number::New(env, owned->keychar));
    obj.Set("mask", Napi::Number::New(env, owned->mask));
    obj.Set("time", Napi::Number::New(env, static_cast<double>(owned->time)));
    obj.Set("altKey", Napi::Boolean::New(env, (owned->mask & MASK_ALT) != 0));
    obj.Set("ctrlKey", Napi::Boolean::New(env, (owned->mask & MASK_CTRL) != 0));
    obj.Set("shiftKey", Napi::Boolean::New(env, (owned->mask & MASK_SHIFT) != 0));
    obj.Set("metaKey", Napi::Boolean::New(env, (owned->mask & MASK_META) != 0));

    if (owned->is_shortcut) {
      obj.Set("shortcutId", Napi::Number::New(env, owned->shortcut_id));
      Napi::Array keys = Napi::Array::New(env, owned->shortcut_keys.size());
      for (size_t i = 0; i < owned->shortcut_keys.size(); ++i) {
        keys.Set(static_cast<uint32_t>(i),
                 Napi::Number::New(env, owned->shortcut_keys[i]));
      }
      obj.Set("keys", keys);
    }

    js_cb.Call({obj});
  }

  static void DispatchProc(uiohook_event* const event) {
    if (event == nullptr) {
      return;
    }

    UiohookManager& self = Instance();
    if (event->type != EVENT_KEY_PRESSED && event->type != EVENT_KEY_RELEASED) {
      return;
    }

    const int32_t key = NormalizeKeyCode(event->data.keyboard);
    const std::string event_type =
        event->type == EVENT_KEY_PRESSED ? "keydown" : "keyup";

    std::lock_guard<std::mutex> lock(self.state_mutex_);

    if (self.has_event_tsfn_) {
      auto* ev = new KeyEventData{
          event_type,
          event->data.keyboard.keycode,
          event->data.keyboard.rawcode,
          event->data.keyboard.keychar,
          event->mask,
          event->time,
          {},
          false,
          -1,
      };
      napi_status status = self.event_tsfn_.NonBlockingCall(ev, EmitKeyEvent);
      if (status != napi_ok) {
        delete ev;
      }
    }

    if (event->type == EVENT_KEY_PRESSED) {
      self.pressed_keys_.insert(key);
      for (auto& entry : self.shortcuts_) {
        if (entry->triggered) {
          continue;
        }
        bool all_pressed = true;
        for (int32_t required_key : entry->key_set) {
          if (self.pressed_keys_.find(required_key) == self.pressed_keys_.end()) {
            all_pressed = false;
            break;
          }
        }
        if (all_pressed) {
          entry->triggered = true;
          auto* sc_ev = new KeyEventData{
              "shortcut",
              event->data.keyboard.keycode,
              event->data.keyboard.rawcode,
              event->data.keyboard.keychar,
              event->mask,
              event->time,
              entry->keys,
              true,
              entry->id,
          };
          napi_status status = entry->tsfn.NonBlockingCall(sc_ev, EmitKeyEvent);
          if (status != napi_ok) {
            delete sc_ev;
          }
        }
      }
    } else if (event->type == EVENT_KEY_RELEASED) {
      self.pressed_keys_.erase(key);
      for (auto& entry : self.shortcuts_) {
        if (entry->triggered &&
            entry->key_set.find(key) != entry->key_set.end()) {
          entry->triggered = false;
        }
      }
    }
  }

  std::mutex lifecycle_mutex_;
  std::mutex state_mutex_;
  std::atomic<bool> running_{false};
  std::thread hook_thread_;

  bool has_event_tsfn_{false};
  Napi::ThreadSafeFunction event_tsfn_;

  int32_t next_shortcut_id_{1};
  std::vector<std::shared_ptr<ShortcutEntry>> shortcuts_;
  std::unordered_set<int32_t> pressed_keys_;
};

std::vector<int32_t> ExtractKeyArray(Napi::Env env, const Napi::Value& val) {
  std::vector<int32_t> result;
  if (!val.IsArray()) {
    Napi::TypeError::New(env, "Expected an array of numeric key codes")
        .ThrowAsJavaScriptException();
    return result;
  }
  Napi::Array arr = val.As<Napi::Array>();
  result.reserve(arr.Length());
  for (uint32_t i = 0; i < arr.Length(); ++i) {
    Napi::Value item = arr.Get(i);
    if (!item.IsNumber()) {
      Napi::TypeError::New(env, "Key codes must be numbers")
          .ThrowAsJavaScriptException();
      return {};
    }
    result.push_back(item.As<Napi::Number>().Int32Value());
  }
  return result;
}

Napi::Value StartHook(const Napi::CallbackInfo& info) {
  Napi::Env env = info.Env();
  if (info.Length() > 0 && info[0].IsFunction()) {
    UiohookManager::Instance().SetEventCallback(env, info[0].As<Napi::Function>());
  }
  bool ok = UiohookManager::Instance().Start();
  return Napi::Boolean::New(env, ok);
}

Napi::Value StopHook(const Napi::CallbackInfo& info) {
  UiohookManager::Instance().Stop();
  return info.Env().Undefined();
}

Napi::Value RegisterShortcut(const Napi::CallbackInfo& info) {
  Napi::Env env = info.Env();
  if (info.Length() < 2 || !info[0].IsArray() || !info[1].IsFunction()) {
    Napi::TypeError::New(env, "Expected (keys: number[], callback: function)")
        .ThrowAsJavaScriptException();
    return env.Undefined();
  }

  std::vector<int32_t> keys = ExtractKeyArray(env, info[0]);
  if (env.IsExceptionPending()) {
    return env.Undefined();
  }
  if (keys.empty()) {
    Napi::RangeError::New(env, "Shortcut key list must not be empty")
        .ThrowAsJavaScriptException();
    return env.Undefined();
  }

  int32_t id = UiohookManager::Instance().RegisterShortcut(
      env, keys, info[1].As<Napi::Function>());
  return Napi::Number::New(env, id);
}

Napi::Value UnregisterShortcut(const Napi::CallbackInfo& info) {
  Napi::Env env = info.Env();
  if (info.Length() < 1) {
    Napi::TypeError::New(env, "Expected keys array or shortcut id")
        .ThrowAsJavaScriptException();
    return env.Undefined();
  }

  if (info[0].IsNumber()) {
    bool removed = UiohookManager::Instance().UnregisterShortcutById(
        info[0].As<Napi::Number>().Int32Value());
    return Napi::Boolean::New(env, removed);
  }

  std::vector<int32_t> keys = ExtractKeyArray(env, info[0]);
  if (env.IsExceptionPending()) {
    return env.Undefined();
  }
  bool removed = UiohookManager::Instance().UnregisterShortcut(keys);
  return Napi::Boolean::New(env, removed);
}

Napi::Value UnregisterAllShortcuts(const Napi::CallbackInfo& info) {
  UiohookManager::Instance().UnregisterAllShortcuts();
  return info.Env().Undefined();
}

Napi::Object Init(Napi::Env env, Napi::Object exports) {
  env.AddCleanupHook([]() { UiohookManager::Instance().Shutdown(); });

  exports.Set("start", Napi::Function::New(env, StartHook));
  exports.Set("stop", Napi::Function::New(env, StopHook));
  exports.Set("registerShortcut", Napi::Function::New(env, RegisterShortcut));
  exports.Set("unregisterShortcut", Napi::Function::New(env, UnregisterShortcut));
  exports.Set("unregisterAllShortcuts",
              Napi::Function::New(env, UnregisterAllShortcuts));
  return exports;
}

}  // namespace

NODE_API_MODULE(uiohook, Init)
