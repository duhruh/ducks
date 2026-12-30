#Requires -Version 5.1
<#
.SYNOPSIS
    End-to-end guest test script executed inside the isolated Windows 11 Hyper-V VM
    by `bazel test //driver/ducks_vac:ducks_vac_vm_e2e_test`.
#>

Set-StrictMode -Version Latest
$ErrorActionPreference = "Stop"

$TestDir = "C:\DucksTest"
$Installer = Join-Path $TestDir "ducks-vac-installer.exe"
$Probe = Join-Path $TestDir "ducks_vac_e2e_probe.exe"
$Inf = Join-Path $TestDir "ducks_vac.inf"
$Cer = Join-Path $TestDir "ducks_vac_test.cer"

function Assert-True([bool]$Condition, [string]$Message) {
    if (-not $Condition) {
        throw "ASSERTION FAILED: $Message"
    }
}

Write-Host "=== [1/6] Ensuring Windows audio services are running ==="
Start-Service AudioEndpointBuilder -ErrorAction SilentlyContinue
Start-Service Audiosrv -ErrorAction SilentlyContinue

Write-Host "=== [2/6] Pre-install status check ==="
$preRaw = & $Installer --status --inf $Inf
Write-Host $preRaw
$pre = $preRaw | ConvertFrom-Json
Assert-True $pre.testSigningEnabled "Windows Test Signing must be enabled inside the VM."
Assert-True $pre.packageFound "Staged ducks_vac.sys package not found."
Assert-True (-not $pre.driverInstalled) "Driver should not be installed before test starts."

Write-Host "=== [3/6] Trusting local test certificate inside VM ==="
$trustRaw = & $Installer --trust-test-cert $Cer
Write-Host $trustRaw
Assert-True ($LASTEXITCODE -eq 0) "Failed to trust test certificate."

Write-Host "=== [4/6] Installing ducks_vac.sys ==="
$installRaw = & $Installer --install $Inf
Write-Host $installRaw
Assert-True ($LASTEXITCODE -eq 0) "Driver install failed."
$install = $installRaw | ConvertFrom-Json
Assert-True $install.ok "Installer reported ok=false."

Start-Sleep -Seconds 3

$postRaw = & $Installer --status --inf $Inf
Write-Host $postRaw
$post = $postRaw | ConvertFrom-Json
Assert-True $post.driverInstalled "Driver did not report driverInstalled=true after install."
Assert-True ($post.problemCode -eq 0) "Device Manager reported non-zero problem code: $($post.problemCode)"

Write-Host "=== [5/6] Running live WASAPI <-> shared-memory E2E audio probe ==="
$probeRaw = & $Probe
Write-Host $probeRaw
Assert-True ($LASTEXITCODE -eq 0) "Live audio probe failed."
$probe = $probeRaw | ConvertFrom-Json
Assert-True $probe.ok "Audio probe reported ok=false."

Write-Host "=== [6/6] Uninstalling ducks_vac.sys cleanly ==="
$uninstallRaw = & $Installer --uninstall
Write-Host $uninstallRaw
Assert-True ($LASTEXITCODE -eq 0) "Driver uninstall failed."

$afterRaw = & $Installer --status
Write-Host $afterRaw
$after = $afterRaw | ConvertFrom-Json
Assert-True (-not $after.driverInstalled) "Driver still reports installed after uninstall."
Assert-True (-not $after.deviceNodePresent) "ROOT\DucksVac device node still present after uninstall."

Write-Host "=== ALL E2E DRIVER CHECKS PASSED ==="
exit 0
