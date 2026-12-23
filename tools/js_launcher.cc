#define WIN32_LEAN_AND_MEAN
#include <windows.h>
#include <shellapi.h>

#include <atomic>
#include <cstdio>
#include <cstdlib>
#include <cwchar>
#include <string>
#include <utility>
#include <vector>

namespace {

HANDLE g_ctrl_event = nullptr;
std::atomic<bool> g_interrupted{false};
std::atomic<bool> g_is_close{false};

BOOL WINAPI ConsoleCtrlHandler(DWORD ctrl_type) {
  switch (ctrl_type) {
    case CTRL_C_EVENT:
    case CTRL_BREAK_EVENT:
    case CTRL_CLOSE_EVENT:
    case CTRL_LOGOFF_EVENT:
    case CTRL_SHUTDOWN_EVENT:
      g_is_close.store(ctrl_type == CTRL_CLOSE_EVENT);
      g_interrupted.store(true);
      if (g_ctrl_event != nullptr) {
        SetEvent(g_ctrl_event);
      }
      return TRUE;
    default:
      return FALSE;
  }
}

std::wstring Utf8ToWide(const std::string& s) {
  if (s.empty()) {
    return L"";
  }
  int len = MultiByteToWideChar(CP_UTF8, 0, s.data(), static_cast<int>(s.size()),
                                nullptr, 0);
  if (len <= 0) {
    return L"";
  }
  std::wstring out(len, L'\0');
  MultiByteToWideChar(CP_UTF8, 0, s.data(), static_cast<int>(s.size()),
                      out.data(), len);
  return out;
}

std::wstring ReplaceSlashes(std::wstring s) {
  for (wchar_t& ch : s) {
    if (ch == L'/') {
      ch = L'\\';
    }
  }
  return s;
}

bool PathExists(const std::wstring& path) {
  if (path.empty()) {
    return false;
  }
  return GetFileAttributesW(path.c_str()) != INVALID_FILE_ATTRIBUTES;
}

bool DirectoryExists(const std::wstring& path) {
  if (path.empty()) {
    return false;
  }
  DWORD attrs = GetFileAttributesW(path.c_str());
  return attrs != INVALID_FILE_ATTRIBUTES && (attrs & FILE_ATTRIBUTE_DIRECTORY);
}

std::wstring GetEnvVar(const wchar_t* name) {
  DWORD needed = GetEnvironmentVariableW(name, nullptr, 0);
  if (needed == 0) {
    return L"";
  }
  std::wstring value(needed, L'\0');
  DWORD written = GetEnvironmentVariableW(name, value.data(), needed);
  if (written == 0 || written >= needed) {
    return L"";
  }
  value.resize(written);
  return value;
}

std::wstring DirName(const std::wstring& path) {
  size_t pos = path.find_last_of(L"\\/");
  if (pos == std::wstring::npos) {
    return L"";
  }
  return path.substr(0, pos);
}

std::wstring GetFullPath(const std::wstring& path) {
  DWORD needed = GetFullPathNameW(path.c_str(), 0, nullptr, nullptr);
  if (needed == 0) {
    return path;
  }
  std::wstring buf(needed, L'\0');
  DWORD written = GetFullPathNameW(path.c_str(), needed, buf.data(), nullptr);
  if (written == 0 || written >= needed) {
    return path;
  }
  buf.resize(written);
  return buf;
}

std::wstring GetModulePath() {
  std::wstring buf(MAX_PATH, L'\0');
  for (;;) {
    DWORD len = GetModuleFileNameW(nullptr, buf.data(),
                                   static_cast<DWORD>(buf.size()));
    if (len == 0) {
      return L"";
    }
    if (len < buf.size()) {
      buf.resize(len);
      return buf;
    }
    buf.resize(buf.size() * 2);
  }
}

bool ReadFileUtf8(const std::wstring& path, std::string* out) {
  HANDLE h = CreateFileW(path.c_str(), GENERIC_READ, FILE_SHARE_READ, nullptr,
                         OPEN_EXISTING, FILE_ATTRIBUTE_NORMAL, nullptr);
  if (h == INVALID_HANDLE_VALUE) {
    return false;
  }
  out->clear();
  char buffer[4096];
  DWORD read = 0;
  bool ok = true;
  while (ReadFile(h, buffer, sizeof(buffer), &read, nullptr)) {
    if (read == 0) {
      break;
    }
    out->append(buffer, read);
  }
  if (GetLastError() != ERROR_SUCCESS && GetLastError() != ERROR_HANDLE_EOF) {
    ok = false;
  }
  CloseHandle(h);
  return ok;
}

std::vector<std::string> SplitLines(const std::string& content) {
  std::vector<std::string> lines;
  size_t start = 0;
  while (start < content.size()) {
    size_t nl = content.find('\n', start);
    std::string line = (nl == std::string::npos)
                           ? content.substr(start)
                           : content.substr(start, nl - start);
    if (!line.empty() && line.back() == '\r') {
      line.pop_back();
    }
    if (!line.empty()) {
      lines.push_back(std::move(line));
    }
    if (nl == std::string::npos) {
      break;
    }
    start = nl + 1;
  }
  return lines;
}

std::wstring QuoteWindowsArg(const std::wstring& arg) {
  if (!arg.empty() && arg.find_first_of(L" \t\n\v\"") == std::wstring::npos) {
    return arg;
  }
  std::wstring out;
  out.push_back(L'"');
  for (size_t i = 0;; ++i) {
    size_t backslashes = 0;
    while (i < arg.size() && arg[i] == L'\\') {
      ++i;
      ++backslashes;
    }
    if (i == arg.size()) {
      out.append(backslashes * 2, L'\\');
      break;
    } else if (arg[i] == L'"') {
      out.append(backslashes * 2 + 1, L'\\');
      out.push_back(arg[i]);
    } else {
      out.append(backslashes, L'\\');
      out.push_back(arg[i]);
    }
  }
  out.push_back(L'"');
  return out;
}

struct LaunchConfig {
  std::wstring workspace;
  std::wstring node;
  std::wstring entry_point;
  std::wstring chdir;
  std::vector<std::wstring> node_opts;
  std::vector<std::pair<std::wstring, std::wstring>> envs;
  std::vector<std::wstring> args;
};

bool ParseConfig(const std::string& content, LaunchConfig* cfg) {
  for (const std::string& line : SplitLines(content)) {
    size_t eq = line.find('=');
    if (eq == std::string::npos) {
      continue;
    }
    std::string key = line.substr(0, eq);
    std::string val = line.substr(eq + 1);
    if (key == "WORKSPACE") {
      cfg->workspace = Utf8ToWide(val);
    } else if (key == "NODE") {
      cfg->node = Utf8ToWide(val);
    } else if (key == "ENTRY_POINT") {
      cfg->entry_point = Utf8ToWide(val);
    } else if (key == "CHDIR") {
      cfg->chdir = Utf8ToWide(val);
    } else if (key == "NODE_OPT") {
      cfg->node_opts.push_back(Utf8ToWide(val));
    } else if (key == "ARG") {
      cfg->args.push_back(Utf8ToWide(val));
    } else if (key == "ENV") {
      size_t env_eq = val.find('=');
      if (env_eq != std::string::npos) {
        cfg->envs.emplace_back(Utf8ToWide(val.substr(0, env_eq)),
                               Utf8ToWide(val.substr(env_eq + 1)));
      }
    }
  }
  return !cfg->node.empty() && !cfg->entry_point.empty();
}

std::wstring LookupInManifest(const std::wstring& manifest_file,
                              const std::wstring& rlocation) {
  std::string content;
  if (!ReadFileUtf8(manifest_file, &content)) {
    return L"";
  }
  std::string needle_utf8;
  int len = WideCharToMultiByte(CP_UTF8, 0, rlocation.data(),
                                static_cast<int>(rlocation.size()), nullptr, 0,
                                nullptr, nullptr);
  if (len <= 0) {
    return L"";
  }
  needle_utf8.resize(len);
  WideCharToMultiByte(CP_UTF8, 0, rlocation.data(),
                      static_cast<int>(rlocation.size()), needle_utf8.data(),
                      len, nullptr, nullptr);
  needle_utf8.push_back(' ');

  for (const std::string& line : SplitLines(content)) {
    if (line.size() > needle_utf8.size() &&
        line.compare(0, needle_utf8.size(), needle_utf8) == 0) {
      return ReplaceSlashes(Utf8ToWide(line.substr(needle_utf8.size())));
    }
  }
  return L"";
}

std::wstring ResolveRunfile(const std::wstring& runfiles_dir,
                            const std::wstring& manifest_file,
                            const std::wstring& rlocation) {
  if (rlocation.empty()) {
    return L"";
  }
  if (!runfiles_dir.empty()) {
    std::wstring candidate = runfiles_dir + L"\\" + ReplaceSlashes(rlocation);
    if (PathExists(candidate)) {
      return candidate;
    }
  }
  if (!manifest_file.empty()) {
    std::wstring mapped = LookupInManifest(manifest_file, rlocation);
    if (!mapped.empty() && PathExists(mapped)) {
      return mapped;
    }
  }
  return L"";
}

}  // namespace

int main() {
  int argc = 0;
  LPWSTR* argv = CommandLineToArgvW(GetCommandLineW(), &argc);
  if (argv == nullptr || argc < 1) {
    std::fwprintf(stderr, L"js_launcher: failed to parse command line\n");
    return 1;
  }

  std::vector<std::wstring> exe_candidates;
  std::wstring argv0_full = GetFullPath(argv[0]);
  if (!argv0_full.empty()) {
    exe_candidates.push_back(argv0_full);
    if (argv0_full.size() < 4 ||
        _wcsicmp(argv0_full.c_str() + argv0_full.size() - 4, L".exe") != 0) {
      exe_candidates.push_back(argv0_full + L".exe");
    }
  }
  std::wstring module_path = GetModulePath();
  if (!module_path.empty()) {
    exe_candidates.push_back(module_path);
  }

  std::wstring exe_path;
  std::wstring cfg_path;
  for (const std::wstring& cand : exe_candidates) {
    std::wstring try_cfg = cand + L".launch.cfg";
    if (PathExists(try_cfg)) {
      exe_path = cand;
      cfg_path = try_cfg;
      break;
    }
  }

  if (cfg_path.empty()) {
    std::fwprintf(stderr, L"js_launcher: could not find .launch.cfg next to %ls\n",
                  argv0_full.c_str());
    LocalFree(argv);
    return 1;
  }

  std::string cfg_content;
  if (!ReadFileUtf8(cfg_path, &cfg_content)) {
    std::fwprintf(stderr, L"js_launcher: failed to read %ls\n", cfg_path.c_str());
    LocalFree(argv);
    return 1;
  }

  LaunchConfig cfg;
  if (!ParseConfig(cfg_content, &cfg)) {
    std::fwprintf(stderr, L"js_launcher: invalid config in %ls\n",
                  cfg_path.c_str());
    LocalFree(argv);
    return 1;
  }

  std::wstring runfiles_dir = GetEnvVar(L"RUNFILES_DIR");
  if (!DirectoryExists(runfiles_dir)) {
    runfiles_dir.clear();
    for (const std::wstring& cand : exe_candidates) {
      std::wstring try_dir = cand + L".runfiles";
      if (DirectoryExists(try_dir)) {
        runfiles_dir = try_dir;
        break;
      }
    }
  }

  std::wstring manifest_file = GetEnvVar(L"RUNFILES_MANIFEST_FILE");
  if (!PathExists(manifest_file)) {
    manifest_file.clear();
    for (const std::wstring& cand : exe_candidates) {
      std::wstring try_mf1 = cand + L".runfiles_manifest";
      if (PathExists(try_mf1)) {
        manifest_file = try_mf1;
        break;
      }
      std::wstring try_mf2 = cand + L".runfiles\\MANIFEST";
      if (PathExists(try_mf2)) {
        manifest_file = try_mf2;
        break;
      }
    }
  }

  std::wstring node_exe =
      ResolveRunfile(runfiles_dir, manifest_file, cfg.node);
  if (node_exe.empty()) {
    std::fwprintf(stderr, L"js_launcher: failed to resolve NODE runfile: %ls\n",
                  cfg.node.c_str());
    LocalFree(argv);
    return 1;
  }

  std::wstring entry_point =
      ResolveRunfile(runfiles_dir, manifest_file, cfg.entry_point);
  if (entry_point.empty()) {
    std::fwprintf(stderr,
                  L"js_launcher: failed to resolve ENTRY_POINT runfile: %ls\n",
                  cfg.entry_point.c_str());
    LocalFree(argv);
    return 1;
  }

  std::wstring cwd;
  if (!cfg.chdir.empty()) {
    if (!runfiles_dir.empty() && !cfg.workspace.empty()) {
      cwd = runfiles_dir + L"\\" + cfg.workspace + L"\\" +
            ReplaceSlashes(cfg.chdir);
    }
    if (!DirectoryExists(cwd)) {
      std::fwprintf(stderr,
                    L"js_launcher: working directory does not exist: %ls\n",
                    cwd.c_str());
      LocalFree(argv);
      return 1;
    }
  }

  if (!runfiles_dir.empty()) {
    SetEnvironmentVariableW(L"RUNFILES_DIR", runfiles_dir.c_str());
    SetEnvironmentVariableW(L"JS_BINARY__RUNFILES", runfiles_dir.c_str());
  }
  if (!manifest_file.empty()) {
    SetEnvironmentVariableW(L"RUNFILES_MANIFEST_FILE", manifest_file.c_str());
  }
  SetEnvironmentVariableW(L"JS_BINARY__NODE_BINARY", node_exe.c_str());
  SetEnvironmentVariableW(L"JS_BINARY__PATCH_NODE_FS", L"0");

  std::wstring node_dir = DirName(node_exe);
  if (!node_dir.empty()) {
    std::wstring current_path = GetEnvVar(L"PATH");
    std::wstring new_path =
        current_path.empty() ? node_dir : (node_dir + L";" + current_path);
    SetEnvironmentVariableW(L"PATH", new_path.c_str());
  }

  for (const auto& kv : cfg.envs) {
    SetEnvironmentVariableW(kv.first.c_str(), kv.second.c_str());
  }

  HANDLE job = CreateJobObjectW(nullptr, nullptr);
  if (job != nullptr) {
    JOBOBJECT_EXTENDED_LIMIT_INFORMATION jeli = {};
    jeli.BasicLimitInformation.LimitFlags = JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE;
    if (!SetInformationJobObject(job, JobObjectExtendedLimitInformation, &jeli,
                                 sizeof(jeli))) {
      CloseHandle(job);
      job = nullptr;
    }
  }

  g_ctrl_event = CreateEventW(nullptr, TRUE, FALSE, nullptr);
  SetConsoleCtrlHandler(ConsoleCtrlHandler, TRUE);

  std::wstring cmdline = QuoteWindowsArg(node_exe);
  for (const std::wstring& opt : cfg.node_opts) {
    cmdline.push_back(L' ');
    cmdline.append(QuoteWindowsArg(opt));
  }
  cmdline.append(L" -- ");
  cmdline.append(QuoteWindowsArg(entry_point));
  for (const std::wstring& arg : cfg.args) {
    cmdline.push_back(L' ');
    cmdline.append(QuoteWindowsArg(arg));
  }
  for (int i = 1; i < argc; ++i) {
    cmdline.push_back(L' ');
    cmdline.append(QuoteWindowsArg(argv[i]));
  }
  LocalFree(argv);

  STARTUPINFOW si = {};
  si.cb = sizeof(si);
  PROCESS_INFORMATION pi = {};
  std::vector<wchar_t> cmd_buf(cmdline.begin(), cmdline.end());
  cmd_buf.push_back(L'\0');

  BOOL created = CreateProcessW(
      node_exe.c_str(), cmd_buf.data(), nullptr, nullptr, TRUE,
      CREATE_SUSPENDED, nullptr, cwd.empty() ? nullptr : cwd.c_str(), &si, &pi);
  if (!created) {
    DWORD err = GetLastError();
    std::fwprintf(stderr, L"js_launcher: CreateProcessW failed (%lu): %ls\n",
                  err, node_exe.c_str());
    if (job != nullptr) {
      CloseHandle(job);
    }
    if (g_ctrl_event != nullptr) {
      CloseHandle(g_ctrl_event);
    }
    return 1;
  }

  if (job != nullptr) {
    if (!AssignProcessToJobObject(job, pi.hProcess)) {
      CloseHandle(job);
      job = nullptr;
    }
  }

  ResumeThread(pi.hThread);
  CloseHandle(pi.hThread);

  HANDLE handles[2] = {pi.hProcess, g_ctrl_event};
  DWORD wait_res = WaitForMultipleObjects(2, handles, FALSE, INFINITE);

  int exit_code = 0;
  if (wait_res == WAIT_OBJECT_0) {
    DWORD proc_exit = 0;
    if (GetExitCodeProcess(pi.hProcess, &proc_exit)) {
      exit_code = static_cast<int>(proc_exit);
    }
  } else if (wait_res == WAIT_OBJECT_0 + 1 || g_interrupted.load()) {
    DWORD grace_ms = g_is_close.load() ? 1500 : 3000;
    DWORD child_wait = WaitForSingleObject(pi.hProcess, grace_ms);
    if (child_wait == WAIT_TIMEOUT) {
      if (job != nullptr) {
        TerminateJobObject(job, 0);
      } else {
        TerminateProcess(pi.hProcess, 0);
      }
      WaitForSingleObject(pi.hProcess, 1000);
    }
    exit_code = 0;
  } else {
    exit_code = 1;
  }

  CloseHandle(pi.hProcess);
  if (job != nullptr) {
    CloseHandle(job);
  }
  if (g_ctrl_event != nullptr) {
    CloseHandle(g_ctrl_event);
  }
  return exit_code;
}
