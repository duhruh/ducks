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
Set-Service -Name AudioEndpointBuilder -StartupType Automatic
Set-Service -Name Audiosrv -StartupType Automatic
Start-Service -Name AudioEndpointBuilder
Start-Service -Name Audiosrv
Get-Service AudioEndpointBuilder, Audiosrv | Format-Table Name, Status, StartType -AutoSize | Out-String | Write-Host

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
Get-PnpDevice | Where-Object { $_.Class -eq 'AudioEndpoint' -or $_.InstanceId -like 'ROOT\MEDIA*' } |
    Select-Object Status, Class, InstanceId, FriendlyName |
    Format-Table -AutoSize | Out-String | Write-Host

$listOut = (& $Probe --list-only | Out-String).Trim()
Write-Host "Endpoints: $listOut"

if ($listOut -notlike '*"state":1*') {
    Write-Host "--- Diagnostics: no active (state=1) endpoints detected ---"
    foreach ($flow in @("Render", "Capture")) {
        $mmPath = "HKLM:\SOFTWARE\Microsoft\Windows\CurrentVersion\MMDevices\Audio\$flow"
        if (Test-Path $mmPath) {
            Get-ChildItem $mmPath -ErrorAction SilentlyContinue | ForEach-Object {
                $props = Get-ItemProperty $_.PSPath -ErrorAction SilentlyContinue
                $ds = if ($null -ne $props -and $null -ne $props.PSObject.Properties["DeviceState"]) { $props.DeviceState } else { "(none)" }
                Write-Host "  $flow\$($_.PSChildName) DeviceState=$ds"
            }
        }
    }
    try {
        Get-WinEvent -LogName "Microsoft-Windows-Audio/Operational" -MaxEvents 15 -ErrorAction Stop |
            Select-Object TimeCreated, Id, LevelDisplayName, Message |
            Format-List | Out-String | Write-Host
    } catch {
        Write-Host "(No Audio/Operational events: $($_.Exception.Message))"
    }
    try {
        $since = (Get-Date).AddMinutes(-3)
        Get-WinEvent -FilterHashtable @{ LogName = 'System'; Level = 1, 2, 3; StartTime = $since } -MaxEvents 20 -ErrorAction Stop |
            Select-Object TimeCreated, ProviderName, Id, LevelDisplayName, Message |
            Format-List | Out-String | Write-Host
    } catch {
        Write-Host "(No recent System error/warning events: $($_.Exception.Message))"
    }
}

$micConsentPaths = @(
    "HKLM:\SOFTWARE\Microsoft\Windows\CurrentVersion\CapabilityAccessManager\ConsentStore\microphone",
    "HKLM:\SOFTWARE\Microsoft\Windows\CurrentVersion\CapabilityAccessManager\ConsentStore\microphone\NonPackaged"
)
foreach ($p in $micConsentPaths) {
    if (-not (Test-Path $p)) {
        New-Item -Path $p -Force | Out-Null
    }
    Set-ItemProperty -Path $p -Name "Value" -Value "Allow" -Type String
}

$probeOutFile = Join-Path $TestDir "probe_out.json"
if (Test-Path $probeOutFile) {
    Remove-Item $probeOutFile -Force
}

$explorerProcs = @(Get-Process explorer -ErrorAction SilentlyContinue | Where-Object { $_.SessionId -gt 0 })
if ($explorerProcs.Count -gt 0) {
    $interactiveUser = (Get-CimInstance Win32_ComputerSystem -ErrorAction SilentlyContinue).UserName
    if ([string]::IsNullOrWhiteSpace($interactiveUser)) {
        $interactiveUser = "$env:COMPUTERNAME\User"
    }
    Write-Host "Running Shared Mode probe in interactive session ($interactiveUser, SessionId=$($explorerProcs[0].SessionId))..."
    $taskName = "DucksVacE2EProbe"
    $action = New-ScheduledTaskAction -Execute $Probe -Argument "--output-file $probeOutFile"
    $principal = New-ScheduledTaskPrincipal -UserId $interactiveUser -LogonType Interactive -RunLevel Highest
    Register-ScheduledTask -TaskName $taskName -Action $action -Principal $principal -Force | Out-Null
    Start-ScheduledTask -TaskName $taskName

    $deadline = (Get-Date).AddSeconds(25)
    do {
        Start-Sleep -Milliseconds 500
        $taskState = (Get-ScheduledTask -TaskName $taskName).State
    } while ($taskState -eq 'Running' -and (Get-Date) -lt $deadline)

    $taskInfo = Get-ScheduledTaskInfo -TaskName $taskName
    Write-Host "Scheduled task state=$taskState LastTaskResult=$($taskInfo.LastTaskResult)"
    Unregister-ScheduledTask -TaskName $taskName -Confirm:$false -ErrorAction SilentlyContinue

    Assert-True (Test-Path $probeOutFile) "Interactive probe did not write $probeOutFile."
    $probeRaw = (Get-Content $probeOutFile -Raw).Trim()
    $probeExit = [int]$taskInfo.LastTaskResult
} else {
    Write-Host "Running headless in Session 0 (Windows 11 silences Shared Mode audiodg.exe in Session 0); using --exclusive against the WaveRT MDL buffer."
    $probeRaw = (& $Probe --exclusive --output-file $probeOutFile | Out-String).Trim()
    $probeExit = $LASTEXITCODE
}

Write-Host $probeRaw
Assert-True ($probeExit -eq 0) "Live audio probe failed (exit=$probeExit)."
$probe = $probeRaw | ConvertFrom-Json
Assert-True $probe.ok "Audio probe reported ok=false."
Assert-True (@($probe.endpointsFound).Count -eq 5) "Expected 5 active endpoints, found $(@($probe.endpointsFound).Count)."
Assert-True (@($probe.missingEndpoints).Count -eq 0) "Missing endpoints: $(@($probe.missingEndpoints) -join ', ')"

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
