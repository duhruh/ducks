#include <cstdlib>
#include <iostream>
#include <string>
#include <vector>

#ifndef _WIN32

int main(int argc, char **argv)
{
    (void)argc;
    (void)argv;
    std::cout << R"({"ok":false,"driverInstalled":false,"deviceNodePresent":false,"deviceStatus":0,"problemCode":0,"testSigningEnabled":false,"secureBootEnabled":false,"isElevated":false,"packageFound":false,"packageSignature":"missing","endpoints":["Ducks Microphone","Ducks Game","Ducks Chat","Ducks Media","Ducks Stream"],"message":"Virtual audio driver installer is Windows-only."})"
              << std::endl;
    return 1;
}

#else

#ifndef WIN32_LEAN_AND_MEAN
#define WIN32_LEAN_AND_MEAN
#endif
#ifndef NOMINMAX
#define NOMINMAX
#endif

#include <windows.h>
#include <advpub.h>
#include <cfgmgr32.h>
#include <initguid.h>
#include <devguid.h>
#include <newdev.h>
#include <setupapi.h>
#include <softpub.h>
#include <wincrypt.h>
#include <winternl.h>
#include <wintrust.h>

#include <algorithm>
#include <cwctype>
#include <filesystem>
#include <fstream>
#include <sstream>

namespace fs = std::filesystem;

namespace
{
    constexpr wchar_t kHardwareId[] = L"ROOT\\DucksVac";
    constexpr wchar_t kDeviceDesc[] = L"Ducks Virtual Audio Driver";
    constexpr ULONG kSystemCodeIntegrityInfoClass = 103;
    constexpr ULONG kCodeIntegrityOptionTestSign = 0x02;

    struct SystemCodeIntegrityInfo
    {
        ULONG Length;
        ULONG CodeIntegrityOptions;
    };

    using NtQuerySystemInformationFn = NTSTATUS(NTAPI *)(
        ULONG SystemInformationClass,
        PVOID SystemInformation,
        ULONG SystemInformationLength,
        PULONG ReturnLength);

    std::string escapeJson(const std::string &s)
    {
        std::string out;
        out.reserve(s.size() + 8);
        for (char c : s)
        {
            switch (c)
            {
            case '\\': out += "\\\\"; break;
            case '"': out += "\\\""; break;
            case '\b': out += "\\b"; break;
            case '\f': out += "\\f"; break;
            case '\n': out += "\\n"; break;
            case '\r': out += "\\r"; break;
            case '\t': out += "\\t"; break;
            default:
                if (static_cast<unsigned char>(c) < 0x20)
                {
                    char buf[8];
                    snprintf(buf, sizeof(buf), "\\u%04x", static_cast<unsigned char>(c));
                    out += buf;
                }
                else
                {
                    out += c;
                }
                break;
            }
        }
        return out;
    }

    std::string wideToUtf8(const std::wstring &w)
    {
        if (w.empty())
        {
            return {};
        }
        const int len = WideCharToMultiByte(
            CP_UTF8, 0, w.data(), static_cast<int>(w.size()), nullptr, 0, nullptr, nullptr);
        if (len <= 0)
        {
            return {};
        }
        std::string out(static_cast<std::size_t>(len), '\0');
        WideCharToMultiByte(
            CP_UTF8, 0, w.data(), static_cast<int>(w.size()), out.data(), len, nullptr, nullptr);
        return out;
    }

    std::wstring utf8ToWide(const std::string &s)
    {
        if (s.empty())
        {
            return {};
        }
        const int len = MultiByteToWideChar(
            CP_UTF8, 0, s.data(), static_cast<int>(s.size()), nullptr, 0);
        if (len <= 0)
        {
            return {};
        }
        std::wstring out(static_cast<std::size_t>(len), L'\0');
        MultiByteToWideChar(
            CP_UTF8, 0, s.data(), static_cast<int>(s.size()), out.data(), len);
        return out;
    }

    std::wstring toLowerWide(std::wstring s)
    {
        std::transform(s.begin(), s.end(), s.begin(), [](wchar_t ch) {
            return static_cast<wchar_t>(std::towlower(ch));
        });
        return s;
    }

    bool isProcessElevated()
    {
        BOOL elevated = FALSE;
        HANDLE token = nullptr;
        if (OpenProcessToken(GetCurrentProcess(), TOKEN_QUERY, &token))
        {
            TOKEN_ELEVATION elev{};
            DWORD size = sizeof(elev);
            if (GetTokenInformation(token, TokenElevation, &elev, sizeof(elev), &size))
            {
                elevated = elev.TokenIsElevated;
            }
            CloseHandle(token);
        }
        return elevated != FALSE;
    }

    bool isTestSigningEnabled()
    {
        HMODULE ntdll = GetModuleHandleW(L"ntdll.dll");
        if (!ntdll)
        {
            return false;
        }
        auto fn = reinterpret_cast<NtQuerySystemInformationFn>(
            GetProcAddress(ntdll, "NtQuerySystemInformation"));
        if (!fn)
        {
            return false;
        }
        SystemCodeIntegrityInfo info{};
        info.Length = sizeof(info);
        ULONG retLen = 0;
        if (fn(kSystemCodeIntegrityInfoClass, &info, sizeof(info), &retLen) == 0)
        {
            return (info.CodeIntegrityOptions & kCodeIntegrityOptionTestSign) != 0;
        }
        return false;
    }

    bool isSecureBootEnabled()
    {
        DWORD val = 0;
        DWORD size = sizeof(val);
        LONG rc = RegGetValueW(
            HKEY_LOCAL_MACHINE,
            L"SYSTEM\\CurrentControlSet\\Control\\SecureBoot\\State",
            L"UEFISecureBootEnabled",
            RRF_RT_REG_DWORD,
            nullptr,
            &val,
            &size);
        return rc == ERROR_SUCCESS && val == 1;
    }

    struct DevNodeInfo
    {
        bool present = false;
        DWORD status = 0;
        DWORD problemCode = 0;
    };

    bool hardwareIdMatches(HDEVINFO devInfoSet, SP_DEVINFO_DATA *devInfoData)
    {
        DWORD regType = 0;
        DWORD needed = 0;
        SetupDiGetDeviceRegistryPropertyW(
            devInfoSet, devInfoData, SPDRP_HARDWAREID, &regType, nullptr, 0, &needed);
        if (needed == 0)
        {
            return false;
        }
        std::vector<wchar_t> buf((needed / sizeof(wchar_t)) + 2, L'\0');
        if (!SetupDiGetDeviceRegistryPropertyW(
                devInfoSet,
                devInfoData,
                SPDRP_HARDWAREID,
                &regType,
                reinterpret_cast<PBYTE>(buf.data()),
                needed,
                nullptr))
        {
            return false;
        }

        const std::wstring target = toLowerWide(kHardwareId);
        const wchar_t *p = buf.data();
        while (*p != L'\0')
        {
            if (toLowerWide(p) == target)
            {
                return true;
            }
            p += wcslen(p) + 1;
        }
        return false;
    }

    DevNodeInfo findDucksVacDevNode()
    {
        DevNodeInfo info;
        HDEVINFO hDevInfo = SetupDiGetClassDevsW(&GUID_DEVCLASS_MEDIA, nullptr, nullptr, 0);
        if (hDevInfo == INVALID_HANDLE_VALUE)
        {
            return info;
        }

        SP_DEVINFO_DATA devData{};
        devData.cbSize = sizeof(devData);
        for (DWORD idx = 0; SetupDiEnumDeviceInfo(hDevInfo, idx, &devData); ++idx)
        {
            if (hardwareIdMatches(hDevInfo, &devData))
            {
                info.present = true;
                CM_Get_DevNode_Status(&info.status, &info.problemCode, devData.DevInst, 0);
                break;
            }
        }
        SetupDiDestroyDeviceInfoList(hDevInfo);
        return info;
    }

    std::string detectFileSignature(const fs::path &filePath)
    {
        std::error_code ec;
        if (filePath.empty() || !fs::exists(filePath, ec))
        {
            return "missing";
        }

        const std::wstring widePath = filePath.wstring();
        DWORD encoding = 0;
        DWORD contentType = 0;
        DWORD formatType = 0;
        HCERTSTORE hStore = nullptr;
        HCRYPTMSG hMsg = nullptr;

        BOOL hasSig = CryptQueryObject(
            CERT_QUERY_OBJECT_FILE,
            widePath.c_str(),
            CERT_QUERY_CONTENT_FLAG_PKCS7_SIGNED_EMBED,
            CERT_QUERY_FORMAT_FLAG_BINARY,
            0,
            &encoding,
            &contentType,
            &formatType,
            &hStore,
            &hMsg,
            nullptr);

        if (!hasSig || !hMsg)
        {
            if (hStore) CertCloseStore(hStore, 0);
            if (hMsg) CryptMsgClose(hMsg);
            return "unsigned";
        }

        std::string result = "test";
        // Check WinVerifyTrust first to distinguish trusted Microsoft WHQL/Attestation signatures.
        WINTRUST_FILE_INFO fileInfo{};
        fileInfo.cbStruct = sizeof(fileInfo);
        fileInfo.pcwszFilePath = widePath.c_str();

        WINTRUST_DATA trustData{};
        trustData.cbStruct = sizeof(trustData);
        trustData.dwUIChoice = WTD_UI_NONE;
        trustData.fdwRevocationChecks = WTD_REVOKE_NONE;
        trustData.dwUnionChoice = WTD_CHOICE_FILE;
        trustData.pFile = &fileInfo;
        trustData.dwStateAction = WTD_STATEACTION_VERIFY;
        trustData.dwProvFlags = WTD_CACHE_ONLY_URL_RETRIEVAL;

        GUID policyGuid = WINTRUST_ACTION_GENERIC_VERIFY_V2;
        LONG wvtStatus = WinVerifyTrust(nullptr, &policyGuid, &trustData);

        if (wvtStatus == ERROR_SUCCESS && hStore)
        {
            // Look for Microsoft Hardware Compatibility Publisher in embedded certs.
            PCCERT_CONTEXT cert = nullptr;
            while ((cert = CertEnumCertificatesInStore(hStore, cert)) != nullptr)
            {
                wchar_t subjectName[256]{};
                CertGetNameStringW(
                    cert,
                    CERT_NAME_SIMPLE_DISPLAY_TYPE,
                    0,
                    nullptr,
                    subjectName,
                    static_cast<DWORD>(sizeof(subjectName) / sizeof(wchar_t)));
                std::wstring lower = toLowerWide(subjectName);
                if (lower.find(L"microsoft windows hardware compatibility") != std::wstring::npos ||
                    lower.find(L"microsoft windows") != std::wstring::npos)
                {
                    result = "microsoft";
                    CertFreeCertificateContext(cert);
                    break;
                }
            }
        }

        trustData.dwStateAction = WTD_STATEACTION_CLOSE;
        WinVerifyTrust(nullptr, &policyGuid, &trustData);
        if (hStore) CertCloseStore(hStore, 0);
        if (hMsg) CryptMsgClose(hMsg);
        return result;
    }

    std::string inspectPackageSignature(const fs::path &infPath)
    {
        std::error_code ec;
        if (infPath.empty() || !fs::exists(infPath, ec))
        {
            return "missing";
        }
        fs::path dir = infPath.parent_path();
        fs::path sysPath = dir / "ducks_vac.sys";
        if (!fs::exists(sysPath, ec))
        {
            return "missing";
        }
        return detectFileSignature(sysPath);
    }

    std::string buildStatusJson(const fs::path &infPath)
    {
        const DevNodeInfo dev = findDucksVacDevNode();
        const bool testSign = isTestSigningEnabled();
        const bool secureBoot = isSecureBootEnabled();
        const bool elevated = isProcessElevated();
        const std::string pkgSig = inspectPackageSignature(infPath);
        const bool pkgFound = (pkgSig != "missing");
        const bool driverInstalled = dev.present && dev.problemCode == 0;

        std::ostringstream oss;
        oss << "{"
            << "\"ok\":true,"
            << "\"driverInstalled\":" << (driverInstalled ? "true" : "false") << ","
            << "\"deviceNodePresent\":" << (dev.present ? "true" : "false") << ","
            << "\"deviceStatus\":" << dev.status << ","
            << "\"problemCode\":" << dev.problemCode << ","
            << "\"testSigningEnabled\":" << (testSign ? "true" : "false") << ","
            << "\"secureBootEnabled\":" << (secureBoot ? "true" : "false") << ","
            << "\"isElevated\":" << (elevated ? "true" : "false") << ","
            << "\"packageFound\":" << (pkgFound ? "true" : "false") << ","
            << "\"packageSignature\":\"" << escapeJson(pkgSig) << "\","
            << "\"infPath\":\"" << escapeJson(wideToUtf8(infPath.wstring())) << "\","
            << "\"endpoints\":[\"Ducks Microphone\",\"Ducks Game\",\"Ducks Chat\",\"Ducks Media\",\"Ducks Stream\"]"
            << "}";
        return oss.str();
    }

    std::string makeResultJson(bool ok,
                               const std::string &code,
                               const std::string &message,
                               bool rebootRequired = false,
                               DWORD win32Error = 0)
    {
        std::ostringstream oss;
        oss << "{"
            << "\"ok\":" << (ok ? "true" : "false") << ","
            << "\"code\":\"" << escapeJson(code) << "\","
            << "\"message\":\"" << escapeJson(message) << "\","
            << "\"rebootRequired\":" << (rebootRequired ? "true" : "false") << ","
            << "\"win32Error\":" << win32Error
            << "}";
        return oss.str();
    }

    int emitResult(const std::string &json, const fs::path &outFile, int exitCode)
    {
        if (!outFile.empty())
        {
            std::ofstream ofs(outFile, std::ios::binary | std::ios::trunc);
            if (ofs)
            {
                ofs << json << "\n";
            }
        }
        std::cout << json << std::endl;
        return exitCode;
    }

    std::string formatWin32Error(DWORD err)
    {
        LPWSTR msgBuf = nullptr;
        DWORD len = FormatMessageW(
            FORMAT_MESSAGE_ALLOCATE_BUFFER | FORMAT_MESSAGE_FROM_SYSTEM | FORMAT_MESSAGE_IGNORE_INSERTS,
            nullptr,
            err,
            MAKELANGID(LANG_NEUTRAL, SUBLANG_DEFAULT),
            reinterpret_cast<LPWSTR>(&msgBuf),
            0,
            nullptr);
        std::string out;
        if (len > 0 && msgBuf)
        {
            out = wideToUtf8(std::wstring(msgBuf, len));
            while (!out.empty() && (out.back() == '\r' || out.back() == '\n' || out.back() == ' '))
            {
                out.pop_back();
            }
            LocalFree(msgBuf);
        }
        else
        {
            out = "Windows error " + std::to_string(err);
        }
        return out;
    }

    int installDriver(const fs::path &infPath, const fs::path &outFile)
    {
        if (!isProcessElevated())
        {
            return emitResult(
                makeResultJson(false, "ELEVATION_REQUIRED", "Administrator privileges are required to install the virtual audio driver."),
                outFile,
                2);
        }

        std::error_code ec;
        if (infPath.empty() || !fs::exists(infPath, ec))
        {
            return emitResult(
                makeResultJson(false, "INF_NOT_FOUND", "Driver INF file was not found: " + wideToUtf8(infPath.wstring())),
                outFile,
                3);
        }

        const fs::path absInf = fs::absolute(infPath, ec);
        const std::string pkgSig = inspectPackageSignature(absInf);
        if (pkgSig == "missing")
        {
            return emitResult(
                makeResultJson(false, "SYS_NOT_FOUND", "ducks_vac.sys was not found next to the INF file."),
                outFile,
                3);
        }
        if (pkgSig == "unsigned")
        {
            return emitResult(
                makeResultJson(false, "DRIVER_UNSIGNED", "ducks_vac.sys is unsigned and cannot be loaded by Windows."),
                outFile,
                4);
        }
        if (pkgSig == "test" && !isTestSigningEnabled())
        {
            return emitResult(
                makeResultJson(false, "TEST_SIGNING_REQUIRED", "This driver package is test-signed. Windows Test Signing must be enabled before installing, or use a Microsoft-signed release build."),
                outFile,
                5);
        }

        const DevNodeInfo existing = findDucksVacDevNode();
        if (!existing.present)
        {
            HDEVINFO hDevInfo = SetupDiCreateDeviceInfoList(&GUID_DEVCLASS_MEDIA, nullptr);
            if (hDevInfo == INVALID_HANDLE_VALUE)
            {
                const DWORD err = GetLastError();
                return emitResult(
                    makeResultJson(false, "CREATE_DEVINFO_FAILED", formatWin32Error(err), false, err),
                    outFile,
                    6);
            }

            SP_DEVINFO_DATA devData{};
            devData.cbSize = sizeof(devData);
            if (!SetupDiCreateDeviceInfoW(
                    hDevInfo,
                    L"MEDIA",
                    &GUID_DEVCLASS_MEDIA,
                    kDeviceDesc,
                    nullptr,
                    DICD_GENERATE_ID,
                    &devData))
            {
                const DWORD err = GetLastError();
                SetupDiDestroyDeviceInfoList(hDevInfo);
                return emitResult(
                    makeResultJson(false, "CREATE_DEVICE_FAILED", formatWin32Error(err), false, err),
                    outFile,
                    6);
            }

            std::vector<wchar_t> multiSz(std::begin(kHardwareId), std::end(kHardwareId));
            multiSz.push_back(L'\0'); // double-null terminator for REG_MULTI_SZ
            if (!SetupDiSetDeviceRegistryPropertyW(
                    hDevInfo,
                    &devData,
                    SPDRP_HARDWAREID,
                    reinterpret_cast<const BYTE *>(multiSz.data()),
                    static_cast<DWORD>(multiSz.size() * sizeof(wchar_t))))
            {
                const DWORD err = GetLastError();
                SetupDiDestroyDeviceInfoList(hDevInfo);
                return emitResult(
                    makeResultJson(false, "SET_HWID_FAILED", formatWin32Error(err), false, err),
                    outFile,
                    6);
            }

            if (!SetupDiCallClassInstaller(DIF_REGISTERDEVICE, hDevInfo, &devData))
            {
                const DWORD err = GetLastError();
                SetupDiDestroyDeviceInfoList(hDevInfo);
                return emitResult(
                    makeResultJson(false, "REGISTER_DEVICE_FAILED", formatWin32Error(err), false, err),
                    outFile,
                    6);
            }

            SetupDiDestroyDeviceInfoList(hDevInfo);
        }

        BOOL rebootRequired = FALSE;
        const std::wstring infWide = absInf.wstring();
        if (!UpdateDriverForPlugAndPlayDevicesW(
                nullptr,
                kHardwareId,
                infWide.c_str(),
                INSTALLFLAG_FORCE,
                &rebootRequired))
        {
            const DWORD err = GetLastError();
            return emitResult(
                makeResultJson(false, "UPDATE_DRIVER_FAILED", formatWin32Error(err), rebootRequired != FALSE, err),
                outFile,
                7);
        }

        return emitResult(
            makeResultJson(
                true,
                "INSTALLED",
                rebootRequired
                    ? "Ducks Virtual Audio Driver installed. Reboot Windows to complete setup."
                    : "Ducks Virtual Audio Driver installed successfully.",
                rebootRequired != FALSE),
            outFile,
            0);
    }

    int uninstallDriver(const fs::path &outFile)
    {
        if (!isProcessElevated())
        {
            return emitResult(
                makeResultJson(false, "ELEVATION_REQUIRED", "Administrator privileges are required to uninstall the virtual audio driver."),
                outFile,
                2);
        }

        bool rebootRequired = false;
        int removedCount = 0;

        HDEVINFO hDevInfo = SetupDiGetClassDevsW(&GUID_DEVCLASS_MEDIA, nullptr, nullptr, 0);
        if (hDevInfo != INVALID_HANDLE_VALUE)
        {
            SP_DEVINFO_DATA devData{};
            devData.cbSize = sizeof(devData);
            for (DWORD idx = 0; SetupDiEnumDeviceInfo(hDevInfo, idx, &devData); ++idx)
            {
                if (!hardwareIdMatches(hDevInfo, &devData))
                {
                    continue;
                }

                BOOL needReboot = FALSE;
                if (DiUninstallDevice(nullptr, hDevInfo, &devData, 0, &needReboot))
                {
                    ++removedCount;
                    if (needReboot) rebootRequired = true;
                }
                else
                {
                    SP_REMOVEDEVICE_PARAMS rmParams{};
                    rmParams.ClassInstallHeader.cbSize = sizeof(SP_CLASSINSTALL_HEADER);
                    rmParams.ClassInstallHeader.InstallFunction = DIF_REMOVE;
                    rmParams.Scope = DI_REMOVEDEVICE_GLOBAL;
                    SetupDiSetClassInstallParamsW(
                        hDevInfo, &devData, &rmParams.ClassInstallHeader, sizeof(rmParams));
                    if (SetupDiCallClassInstaller(DIF_REMOVE, hDevInfo, &devData))
                    {
                        ++removedCount;
                    }
                }
            }
            SetupDiDestroyDeviceInfoList(hDevInfo);
        }

        // Remove any matching ducks_vac.inf packages staged in the Driver Store.
        wchar_t infDir[MAX_PATH]{};
        if (GetWindowsDirectoryW(infDir, MAX_PATH) > 0)
        {
            std::error_code ec;
            const fs::path windowsInfDir = fs::path(infDir) / "INF";
            for (const auto &entry : fs::directory_iterator(windowsInfDir, ec))
            {
                if (!entry.is_regular_file(ec)) continue;
                const std::wstring name = toLowerWide(entry.path().filename().wstring());
                if (name.rfind(L"oem", 0) != 0 || entry.path().extension() != L".inf") continue;

                std::ifstream ifs(entry.path(), std::ios::binary);
                if (!ifs) continue;
                std::string text((std::istreambuf_iterator<char>(ifs)), std::istreambuf_iterator<char>());
                if (text.find("ROOT\\DucksVac") != std::string::npos &&
                    text.find("ducks_vac.sys") != std::string::npos)
                {
                    SetupUninstallOEMInfW(entry.path().filename().c_str(), SUOI_FORCEDELETE, nullptr);
                }
            }
        }

        const std::string msg = removedCount > 0
            ? "Ducks Virtual Audio Driver removed cleanly."
            : "No active Ducks Virtual Audio Driver device node was present.";
        return emitResult(makeResultJson(true, "UNINSTALLED", msg, rebootRequired), outFile, 0);
    }

    int trustTestCert(const fs::path &cerPath, const fs::path &outFile)
    {
        if (!isProcessElevated())
        {
            return emitResult(
                makeResultJson(false, "ELEVATION_REQUIRED", "Administrator privileges are required to trust a test certificate."),
                outFile,
                2);
        }

        std::error_code ec;
        if (cerPath.empty() || !fs::exists(cerPath, ec))
        {
            return emitResult(
                makeResultJson(false, "CERT_NOT_FOUND", "Certificate file not found: " + wideToUtf8(cerPath.wstring())),
                outFile,
                3);
        }

        std::ifstream ifs(cerPath, std::ios::binary);
        std::vector<BYTE> data((std::istreambuf_iterator<char>(ifs)), std::istreambuf_iterator<char>());
        if (data.empty())
        {
            return emitResult(makeResultJson(false, "CERT_EMPTY", "Certificate file is empty."), outFile, 3);
        }

        PCCERT_CONTEXT ctx = CertCreateCertificateContext(
            X509_ASN_ENCODING | PKCS_7_ASN_ENCODING,
            data.data(),
            static_cast<DWORD>(data.size()));
        if (!ctx)
        {
            const DWORD err = GetLastError();
            return emitResult(
                makeResultJson(false, "CERT_PARSE_FAILED", formatWin32Error(err), false, err),
                outFile,
                4);
        }

        const wchar_t *stores[] = { L"ROOT", L"TrustedPublisher" };
        for (const wchar_t *storeName : stores)
        {
            HCERTSTORE hStore = CertOpenStore(
                CERT_STORE_PROV_SYSTEM_W,
                0,
                0,
                CERT_SYSTEM_STORE_LOCAL_MACHINE,
                storeName);
            if (!hStore)
            {
                const DWORD err = GetLastError();
                CertFreeCertificateContext(ctx);
                return emitResult(
                    makeResultJson(false, "CERT_STORE_OPEN_FAILED", formatWin32Error(err), false, err),
                    outFile,
                    5);
            }
            if (!CertAddCertificateContextToStore(hStore, ctx, CERT_STORE_ADD_REPLACE_EXISTING, nullptr))
            {
                const DWORD err = GetLastError();
                CertCloseStore(hStore, 0);
                CertFreeCertificateContext(ctx);
                return emitResult(
                    makeResultJson(false, "CERT_STORE_ADD_FAILED", formatWin32Error(err), false, err),
                    outFile,
                    5);
            }
            CertCloseStore(hStore, 0);
        }

        CertFreeCertificateContext(ctx);
        return emitResult(
            makeResultJson(true, "CERT_TRUSTED", "Test certificate added to LocalMachine\\ROOT and LocalMachine\\TrustedPublisher."),
            outFile,
            0);
    }
} // namespace

int main(int argc, char **argv)
{
    std::string command;
    fs::path infPath;
    fs::path cerPath;
    fs::path outFile;

    for (int i = 1; i < argc; ++i)
    {
        const std::string arg = argv[i];
        if (arg == "--status")
        {
            command = "status";
        }
        else if (arg == "--install" && i + 1 < argc)
        {
            command = "install";
            infPath = utf8ToWide(argv[++i]);
        }
        else if (arg == "--uninstall")
        {
            command = "uninstall";
        }
        else if (arg == "--trust-test-cert" && i + 1 < argc)
        {
            command = "trust";
            cerPath = utf8ToWide(argv[++i]);
        }
        else if (arg == "--inf" && i + 1 < argc)
        {
            infPath = utf8ToWide(argv[++i]);
        }
        else if (arg == "--output-file" && i + 1 < argc)
        {
            outFile = utf8ToWide(argv[++i]);
        }
    }

    if (command == "status" || command.empty())
    {
        return emitResult(buildStatusJson(infPath), outFile, 0);
    }
    if (command == "install")
    {
        return installDriver(infPath, outFile);
    }
    if (command == "uninstall")
    {
        return uninstallDriver(outFile);
    }
    if (command == "trust")
    {
        return trustTestCert(cerPath, outFile);
    }

    return emitResult(
        makeResultJson(false, "UNKNOWN_COMMAND", "Usage: ducks-vac-installer.exe [--status [--inf <path>] | --install <inf> | --uninstall | --trust-test-cert <cer>] [--output-file <path>]"),
        outFile,
        1);
}

#endif
