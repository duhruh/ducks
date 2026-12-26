#Requires -Version 5.1
<#
.SYNOPSIS
    Builds, catalogs, test-signs, and prints install steps for the Ducks Virtual Audio Driver.

.DESCRIPTION
    Checks for Windows Driver Kit (WDK) + Visual Studio MSBuild, optionally builds
    a WDK .vcxproj project, generates a catalog via inf2cat.exe, creates a local
    self-signed code signing certificate (for Windows Test Signing mode), signs
    ducks_vac.sys / ducks_vac.cat with signtool.exe, and prints pnputil install
    commands.

.NOTES
    Do not run this driver in production with a self-signed cert. Public releases
    require an EV Code Signing Certificate and Microsoft Partner Center attestation
    signing. See README.md for details.
#>

[CmdletBinding()]
param(
    [ValidateSet("Debug", "Release")]
    [string]$Configuration = "Release",

    [ValidateSet("x64", "ARM64")]
    [string]$Platform = "x64",

    [string]$ProjectPath = "",

    [string]$CertSubject = "CN=Ducks Audio Test Driver Signing",

    [switch]$SkipSign,

    [switch]$CheckOnly
)

Set-StrictMode -Version Latest
$ErrorActionPreference = "Stop"

$DriverDir = Split-Path -Parent $MyInvocation.MyCommand.Path
$OutDir = Join-Path $DriverDir "out\$Platform\$Configuration"
$InfPath = Join-Path $DriverDir "ducks_vac.inf"

function Find-WdkRoot {
    $kitsRoot = Join-Path ${env:ProgramFiles(x86)} "Windows Kits\10"
    if (-not (Test-Path $kitsRoot)) {
        return $null
    }

    $includeRoot = Join-Path $kitsRoot "Include"
    if (-not (Test-Path $includeRoot)) {
        return $null
    }

    $versions = Get-ChildItem -Path $includeRoot -Directory |
        Sort-Object Name -Descending
    foreach ($ver in $versions) {
        $portcls = Join-Path $ver.FullName "km\portcls.h"
        if (Test-Path $portcls) {
            return @{
                KitsRoot = $kitsRoot
                Version  = $ver.Name
                BinRoot  = Join-Path $kitsRoot "bin\$($ver.Name)\x64"
            }
        }
    }
    return $null
}

function Find-MSBuild {
    $cmd = Get-Command msbuild.exe -ErrorAction SilentlyContinue
    if ($cmd) { return $cmd.Source }

    $vswhere = Join-Path ${env:ProgramFiles(x86)} "Microsoft Visual Studio\Installer\vswhere.exe"
    if (Test-Path $vswhere) {
        $found = & $vswhere -latest -requires Microsoft.Component.MSBuild -find "MSBuild\**\Bin\MSBuild.exe" |
            Select-Object -First 1
        if ($found -and (Test-Path $found)) {
            return $found
        }
    }
    return $null
}

function Find-KitTool([hashtable]$Wdk, [string]$ToolName) {
    $candidate = Join-Path $Wdk.BinRoot $ToolName
    if (Test-Path $candidate) { return $candidate }

    $selfSign = Join-Path $Wdk.KitsRoot "bin\x64\$ToolName"
    if (Test-Path $selfSign) { return $selfSign }

    $inf2catAlt = Join-Path $Wdk.KitsRoot "bin\x86\$ToolName"
    if (Test-Path $inf2catAlt) { return $inf2catAlt }

    $cmd = Get-Command $ToolName -ErrorAction SilentlyContinue
    if ($cmd) { return $cmd.Source }
    return $null
}

Write-Host "=== Ducks Virtual Audio Driver Build Helper ===" -ForegroundColor Cyan
Write-Host "Driver directory : $DriverDir"
Write-Host "Target           : $Platform / $Configuration"

$wdk = Find-WdkRoot
if (-not $wdk) {
    Write-Host ""
    Write-Host "[ERROR] Windows Driver Kit (WDK) kernel headers (km\portcls.h) not found." -ForegroundColor Red
    Write-Host "Install Visual Studio 2022 + Desktop C++ + Windows 11 WDK:"
    Write-Host "  https://learn.microsoft.com/windows-hardware/drivers/download-the-wdk"
    Write-Host ""
    exit 1
}
Write-Host "WDK version      : $($wdk.Version)" -ForegroundColor Green

$msbuild = Find-MSBuild
if ($msbuild) {
    Write-Host "MSBuild          : $msbuild" -ForegroundColor Green
} else {
    Write-Host "[WARN] MSBuild not found. Install Visual Studio Build Tools or VS 2022." -ForegroundColor Yellow
}

$signtool = Find-KitTool $wdk "signtool.exe"
$inf2cat = Find-KitTool $wdk "inf2cat.exe"
Write-Host "signtool.exe     : $(if ($signtool) { $signtool } else { 'not found' })"
Write-Host "inf2cat.exe      : $(if ($inf2cat) { $inf2cat } else { 'not found' })"

if ($CheckOnly) {
    Write-Host "`nEnvironment check completed (-CheckOnly)." -ForegroundColor Cyan
    exit 0
}

# 1. Build via MSBuild if a WDK .vcxproj is present
if ([string]::IsNullOrWhiteSpace($ProjectPath)) {
    $detected = Get-ChildItem -Path $DriverDir -Filter "*.vcxproj" -ErrorAction SilentlyContinue |
        Select-Object -First 1
    if ($detected) {
        $ProjectPath = $detected.FullName
    }
}

if (-not $ProjectPath -or -not (Test-Path $ProjectPath)) {
    Write-Host ""
    Write-Host "[INFO] No .vcxproj file found in $DriverDir." -ForegroundColor Yellow
    Write-Host "This repository ships the C++ source kit (driver.cpp, adapter.cpp, miniport_wavert.cpp,"
    Write-Host "endpoints.h, shared_ring.h, ducks_vac.inf). To compile ducks_vac.sys:"
    Write-Host "  1. Create a WDM/SysVAD Kernel Mode Driver project in Visual Studio 2022."
    Write-Host "  2. Add driver.cpp, adapter.cpp, miniport_wavert.cpp, endpoints.h, shared_ring.h, ducks_vac.inf."
    Write-Host "  3. Link against portcls.lib, ksguid.lib, stdunk.lib."
    Write-Host "  4. Re-run: .\build-driver.ps1 -ProjectPath .\ducks_vac.vcxproj -Configuration $Configuration -Platform $Platform"
    exit 2
}

if (-not $msbuild) {
    throw "MSBuild is required to build $ProjectPath."
}

New-Item -ItemType Directory -Force -Path $OutDir | Out-Null

Write-Host "`n[1/4] Building $ProjectPath..." -ForegroundColor Cyan
& $msbuild $ProjectPath `
    "/p:Configuration=$Configuration" `
    "/p:Platform=$Platform" `
    "/p:OutDir=$OutDir\" `
    "/m"
if ($LASTEXITCODE -ne 0) {
    throw "MSBuild failed with exit code $LASTEXITCODE."
}

$sysPath = Join-Path $OutDir "ducks_vac.sys"
if (-not (Test-Path $sysPath)) {
    throw "Expected driver binary not found at $sysPath."
}
Copy-Item -Path $InfPath -Destination (Join-Path $OutDir "ducks_vac.inf") -Force

# 2. Generate catalog file via inf2cat.exe
$catPath = Join-Path $OutDir "ducks_vac.cat"
if ($inf2cat) {
    Write-Host "`n[2/4] Generating catalog via inf2cat.exe..." -ForegroundColor Cyan
    $osTarget = if ($Platform -eq "ARM64") { "10_VB_ARM64" } else { "10_VB_X64" }
    & $inf2cat "/driver:$OutDir" "/os:$osTarget"
    if ($LASTEXITCODE -ne 0) {
        throw "inf2cat failed with exit code $LASTEXITCODE."
    }
} else {
    Write-Host "`n[2/4] Skipping inf2cat (not found on PATH or WDK bin)." -ForegroundColor Yellow
}

# 3. Create/reuse self-signed certificate & sign for local Test Signing
if (-not $SkipSign) {
    if (-not $signtool) {
        throw "signtool.exe not found. Pass -SkipSign or install Windows SDK signing tools."
    }

    Write-Host "`n[3/4] Ensuring local test signing certificate ($CertSubject)..." -ForegroundColor Cyan
    $cert = Get-ChildItem -Path "Cert:\CurrentUser\My" -CodeSigningCert -ErrorAction SilentlyContinue |
        Where-Object { $_.Subject -eq $CertSubject -and $_.NotAfter -gt (Get-Date) } |
        Select-Object -First 1

    if (-not $cert) {
        $cert = New-SelfSignedCertificate `
            -Type CodeSigningCert `
            -Subject $CertSubject `
            -CertStoreLocation "Cert:\CurrentUser\My" `
            -HashAlgorithm SHA256 `
            -NotAfter (Get-Date).AddYears(2)
        Write-Host "Created self-signed cert thumbprint: $($cert.Thumbprint)" -ForegroundColor Green
    } else {
        Write-Host "Reusing existing cert thumbprint: $($cert.Thumbprint)" -ForegroundColor Green
    }

    $cerPath = Join-Path $OutDir "ducks_vac_test.cer"
    Export-Certificate -Cert $cert -FilePath $cerPath -Force | Out-Null
    Write-Host "Exported public test cert to: $cerPath"

    Write-Host "Signing ducks_vac.sys..."
    & $signtool sign /v /sha1 $cert.Thumbprint /fd SHA256 /tr "http://timestamp.digicert.com" /td SHA256 $sysPath
    if ($LASTEXITCODE -ne 0) {
        Write-Host "[WARN] Timestamped signing failed; retrying without timestamp..." -ForegroundColor Yellow
        & $signtool sign /v /sha1 $cert.Thumbprint /fd SHA256 $sysPath
        if ($LASTEXITCODE -ne 0) {
            throw "signtool failed on $sysPath."
        }
    }

    if (Test-Path $catPath) {
        Write-Host "Signing ducks_vac.cat..."
        & $signtool sign /v /sha1 $cert.Thumbprint /fd SHA256 $catPath
        if ($LASTEXITCODE -ne 0) {
            throw "signtool failed on $catPath."
        }
    }
} else {
    Write-Host "`n[3/4] Skipping signing (-SkipSign)." -ForegroundColor Yellow
}

# 4. Print installation instructions
Write-Host "`n[4/4] Next steps (run in an Administrator PowerShell):" -ForegroundColor Cyan
Write-Host @"
  # 1. Enable Windows Test Signing (one-time, requires reboot):
  bcdedit /set testsigning on

  # 2. Trust the local test certificate (one-time):
  certutil -addstore Root "$OutDir\ducks_vac_test.cer"
  certutil -addstore TrustedPublisher "$OutDir\ducks_vac_test.cer"

  # 3. Stage & install the driver package:
  pnputil /add-driver "$OutDir\ducks_vac.inf" /install

  # 4. Create the root-enumerated device node (using WDK devcon.exe):
  devcon install "$OutDir\ducks_vac.inf" ROOT\DucksVac

  # To uninstall later:
  devcon remove ROOT\DucksVac
  pnputil /delete-driver oemXX.inf /uninstall /force
"@
