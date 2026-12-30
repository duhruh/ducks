#Requires -Version 5.1
<#
.SYNOPSIS
    Builds, validates, catalogs, optionally test-signs, and packages the Ducks
    Virtual Audio Driver (`ducks_vac.sys`) using portable WDK NuGet packages.

.DESCRIPTION
    1. Restores Microsoft.Windows.WDK.x64 + Microsoft.Windows.SDK.CPP(.x64) via
       NuGet (auto-bootstrapping nuget.exe under driver\ducks_vac\.nuget\ if not
       already installed).
    2. Compiles driver\ducks_vac\ducks_vac.vcxproj via VS MSBuild with /W4 /WX.
    3. Stamps current UTC DriverVer into the staged ducks_vac.inf.
    4. Runs InfVerif.exe (when present in the WDK package) and Inf2Cat.exe.
    5. With -TestSign: creates/reuses a local user-store self-signed certificate
       and signs ducks_vac.sys + ducks_vac.cat WITHOUT touching machine cert
       stores or bcdedit.
    6. With -BuildCab: generates ducks_vac_submission.cab for Microsoft Partner
       Center Hardware Dev Center Attestation Signing.

.NOTES
    Never ship a self-signed kernel driver to end users. Public Windows 10/11
    releases with Secure Boot enabled require Microsoft Partner Center
    attestation signing (using an EV Code Signing Certificate).
#>

[CmdletBinding()]
param(
    [ValidateSet("Debug", "Release")]
    [string]$Configuration = "Release",

    [ValidateSet("x64")]
    [string]$Platform = "x64",

    [string]$ProjectPath = "",

    [string]$CertSubject = "CN=Ducks Audio Test Driver Signing",

    [switch]$TestSign,

    [switch]$BuildCab,

    [switch]$SkipSign,

    [switch]$CheckOnly
)

Set-StrictMode -Version Latest
$ErrorActionPreference = "Stop"

$DriverDir = Split-Path -Parent $MyInvocation.MyCommand.Path
$OutDir = Join-Path $DriverDir "out\$Platform\$Configuration"
$InfPath = Join-Path $DriverDir "ducks_vac.inf"
$DdfPath = Join-Path $DriverDir "ducks_vac.ddf"
$PackagesConfig = Join-Path $DriverDir "packages.config"
$PackagesDir = Join-Path $DriverDir "packages"
$LocalNugetDir = Join-Path $DriverDir ".nuget"
$KitVersion = "10.0.26100.6584"
$KitPlatVersion = "10.0.26100.0"

if ([string]::IsNullOrWhiteSpace($ProjectPath)) {
    $ProjectPath = Join-Path $DriverDir "ducks_vac.vcxproj"
}

function Find-MSBuild {
    $cmd = Get-Command msbuild.exe -ErrorAction SilentlyContinue
    if ($cmd) { return $cmd.Source }

    $candidates = @(
        "C:\Program Files\Microsoft Visual Studio\18\Community\MSBuild\Current\Bin\MSBuild.exe",
        "C:\Program Files\Microsoft Visual Studio\18\Professional\MSBuild\Current\Bin\MSBuild.exe",
        "C:\Program Files\Microsoft Visual Studio\18\Enterprise\MSBuild\Current\Bin\MSBuild.exe",
        "C:\Program Files\Microsoft Visual Studio\18\BuildTools\MSBuild\Current\Bin\MSBuild.exe"
    )
    foreach ($c in $candidates) {
        if (Test-Path $c) { return $c }
    }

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

function Ensure-NuGet {
    $cmd = Get-Command nuget.exe -ErrorAction SilentlyContinue
    if ($cmd) { return $cmd.Source }

    $localNuget = Join-Path $LocalNugetDir "nuget.exe"
    if (Test-Path $localNuget) { return $localNuget }

    Write-Host "[NuGet] Downloading nuget.exe to $localNuget..." -ForegroundColor Cyan
    New-Item -ItemType Directory -Force -Path $LocalNugetDir | Out-Null
    Invoke-WebRequest -Uri "https://dist.nuget.org/win-x86-commandline/latest/nuget.exe" -OutFile $localNuget -UseBasicParsing
    return $localNuget
}

function Restore-WdkNuGet {
    $portclsHeader = Join-Path $PackagesDir "Microsoft.Windows.WDK.x64.$KitVersion\c\Include\$KitPlatVersion\km\portcls.h"
    $portclsLib = Join-Path $PackagesDir "Microsoft.Windows.WDK.x64.$KitVersion\c\Lib\$KitPlatVersion\km\x64\portcls.lib"
    $sdkHeader = Join-Path $PackagesDir "Microsoft.Windows.SDK.CPP.$KitVersion\c\Include\$KitPlatVersion\shared\ntdef.h"

    if ((Test-Path $portclsHeader) -and (Test-Path $portclsLib) -and (Test-Path $sdkHeader)) {
        Write-Host "WDK NuGet packages already restored ($KitVersion)." -ForegroundColor Green
        return
    }

    $nuget = Ensure-NuGet
    Write-Host "[NuGet] Restoring WDK + SDK packages into $PackagesDir..." -ForegroundColor Cyan
    New-Item -ItemType Directory -Force -Path $PackagesDir | Out-Null
    & $nuget install $PackagesConfig -OutputDirectory $PackagesDir -NonInteractive
    if ($LASTEXITCODE -ne 0) {
        throw "nuget install failed with exit code $LASTEXITCODE."
    }

    if (-not (Test-Path $portclsHeader)) {
        throw "Expected WDK header not found after restore: $portclsHeader"
    }
}

function Find-WdkTool([string]$ToolName) {
    $searchDirs = @(
        (Join-Path $PackagesDir "Microsoft.Windows.WDK.x64.$KitVersion\c\bin\$KitPlatVersion\x64"),
        (Join-Path $PackagesDir "Microsoft.Windows.WDK.x64.$KitVersion\c\bin\$KitPlatVersion\x86"),
        (Join-Path $PackagesDir "Microsoft.Windows.WDK.x64.$KitVersion\c\Tools\$KitPlatVersion\x64"),
        (Join-Path $PackagesDir "Microsoft.Windows.WDK.x64.$KitVersion\c\Tools\x64"),
        (Join-Path $PackagesDir "Microsoft.Windows.SDK.CPP.$KitVersion\c\bin\$KitPlatVersion\x64"),
        (Join-Path ${env:ProgramFiles(x86)} "Windows Kits\10\bin\$KitPlatVersion\x64"),
        (Join-Path ${env:ProgramFiles(x86)} "Windows Kits\10\bin\x64"),
        (Join-Path ${env:ProgramFiles(x86)} "Windows Kits\10\bin\x86")
    )

    foreach ($dir in $searchDirs) {
        $candidate = Join-Path $dir $ToolName
        if (Test-Path $candidate) { return $candidate }
    }

    $wdkPkg = Join-Path $PackagesDir "Microsoft.Windows.WDK.x64.$KitVersion"
    if (Test-Path $wdkPkg) {
        $found = Get-ChildItem -Path $wdkPkg -Filter $ToolName -Recurse -ErrorAction SilentlyContinue |
            Where-Object { $_.FullName -match "\\x64\\" } |
            Select-Object -First 1
        if ($found) { return $found.FullName }
    }

    $cmd = Get-Command $ToolName -ErrorAction SilentlyContinue
    if ($cmd) { return $cmd.Source }
    return $null
}

Write-Host "=== Ducks Virtual Audio Driver Build Helper ===" -ForegroundColor Cyan
Write-Host "Driver directory : $DriverDir"
Write-Host "Target           : $Platform / $Configuration"

$msbuild = Find-MSBuild
if (-not $msbuild) {
    throw "MSBuild.exe not found. Install Visual Studio 2022/2026 Desktop C++."
}
Write-Host "MSBuild          : $msbuild" -ForegroundColor Green

if ($CheckOnly) {
    $wdkHeader = Join-Path $PackagesDir "Microsoft.Windows.WDK.x64.$KitVersion\c\Include\$KitPlatVersion\km\portcls.h"
    Write-Host "WDK NuGet ready  : $(Test-Path $wdkHeader)"
    Write-Host "inf2cat.exe      : $(if ($t = Find-WdkTool 'inf2cat.exe') { $t } else { 'not found' })"
    Write-Host "infverif.exe     : $(if ($t = Find-WdkTool 'infverif.exe') { $t } else { 'not found' })"
    Write-Host "signtool.exe     : $(if ($t = Find-WdkTool 'signtool.exe') { $t } else { 'not found' })"
    Write-Host "makecab.exe      : $(if ($t = Find-WdkTool 'makecab.exe') { $t } else { 'not found' })"
    exit 0
}

Restore-WdkNuGet

New-Item -ItemType Directory -Force -Path $OutDir | Out-Null

# 1. Build ducks_vac.sys via MSBuild
Write-Host "`n[1/5] Building $ProjectPath..." -ForegroundColor Cyan
& $msbuild $ProjectPath `
    "/p:Configuration=$Configuration" `
    "/p:Platform=$Platform" `
    "/p:OutDir=$OutDir\" `
    "/m" `
    "/v:minimal"
if ($LASTEXITCODE -ne 0) {
    throw "MSBuild failed with exit code $LASTEXITCODE."
}

$sysPath = Join-Path $OutDir "ducks_vac.sys"
if (-not (Test-Path $sysPath)) {
    throw "Expected driver binary not found at $sysPath."
}
Write-Host "Built: $sysPath ($((Get-Item $sysPath).Length) bytes)" -ForegroundColor Green

# 2. Stage ducks_vac.inf and stamp current UTC DriverVer date + repo version
Write-Host "`n[2/5] Staging and stamping ducks_vac.inf..." -ForegroundColor Cyan
$stagedInf = Join-Path $OutDir "ducks_vac.inf"
$infContent = Get-Content -Path $InfPath -Raw
$utcDate = (Get-Date).ToUniversalTime().ToString("MM/dd/yyyy")
$repoPkgJson = Join-Path $DriverDir "..\..\ui\package.json"
$driverVer = "0.7.0.0"
if (Test-Path $repoPkgJson) {
    $pkg = Get-Content -Path $repoPkgJson -Raw | ConvertFrom-Json
    if ($pkg.version -match "^(\d+)\.(\d+)\.(\d+)") {
        $driverVer = "$($Matches[1]).$($Matches[2]).$($Matches[3]).0"
    }
}
$infContent = $infContent -replace "DriverVer\s*=\s*[^\r\n]+", "DriverVer   = $utcDate,$driverVer"
Set-Content -Path $stagedInf -Value $infContent -Encoding Ascii -NoNewline
Write-Host "Stamped DriverVer = $utcDate,$driverVer" -ForegroundColor Green

# 3. Validate INF via InfVerif (when present) and generate catalog via Inf2Cat
$infverif = Find-WdkTool "infverif.exe"
$inf2cat = Find-WdkTool "inf2cat.exe"
Write-Host "`n[3/5] Validating INF and generating catalog..." -ForegroundColor Cyan
if ($infverif) {
    Write-Host "Running InfVerif: $infverif"
    & $infverif /w $stagedInf
    if ($LASTEXITCODE -ne 0) {
        throw "InfVerif failed with exit code $LASTEXITCODE."
    }
} else {
    Write-Host "[WARN] infverif.exe not found in WDK package; skipping InfVerif." -ForegroundColor Yellow
}

$catPath = Join-Path $OutDir "ducks_vac.cat"
if ($inf2cat) {
    Write-Host "Running Inf2Cat: $inf2cat"
    & $inf2cat "/driver:$OutDir" "/os:10_VB_X64" "/uselocaltime"
    if ($LASTEXITCODE -ne 0) {
        throw "inf2cat failed with exit code $LASTEXITCODE."
    }
} else {
    Write-Host "[WARN] inf2cat.exe not found; skipping catalog generation." -ForegroundColor Yellow
}

# 4. Build unsigned Partner Center submission .cab (optional)
if ($BuildCab) {
    Write-Host "`n[4/5] Building Microsoft Partner Center submission CAB..." -ForegroundColor Cyan
    $makecab = Find-WdkTool "makecab.exe"
    if (-not $makecab) {
        throw "makecab.exe not found."
    }
    Push-Location $OutDir
    try {
        & $makecab /f $DdfPath
        if ($LASTEXITCODE -ne 0) {
            throw "makecab failed with exit code $LASTEXITCODE."
        }
    } finally {
        Pop-Location
    }
    $cabPath = Join-Path $OutDir "ducks_vac_submission.cab"
    if (Test-Path $cabPath) {
        Write-Host "Created Partner Center CAB: $cabPath ($((Get-Item $cabPath).Length) bytes)" -ForegroundColor Green
    }
} else {
    Write-Host "`n[4/5] Skipping CAB creation (pass -BuildCab to generate)." -ForegroundColor DarkGray
}

# 5. Local Test Signing (user cert store only; NEVER modifies machine stores or bcdedit)
if ($TestSign -and -not $SkipSign) {
    Write-Host "`n[5/5] Test-signing driver package (user cert store only)..." -ForegroundColor Cyan
    $signtool = Find-WdkTool "signtool.exe"
    if (-not $signtool) {
        throw "signtool.exe not found."
    }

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
        & $signtool sign /v /sha1 $cert.Thumbprint /fd SHA256 /tr "http://timestamp.digicert.com" /td SHA256 $catPath
        if ($LASTEXITCODE -ne 0) {
            & $signtool sign /v /sha1 $cert.Thumbprint /fd SHA256 $catPath
            if ($LASTEXITCODE -ne 0) {
                throw "signtool failed on $catPath."
            }
        }
    }
    Write-Host "Test-signed artifacts ready in: $OutDir" -ForegroundColor Green
} else {
    Write-Host "`n[5/5] Skipping test signing (pass -TestSign to sign for local/VM testing)." -ForegroundColor DarkGray
}

Write-Host "`nDone. Host bcdedit / Secure Boot / machine cert stores were NOT modified." -ForegroundColor Cyan
