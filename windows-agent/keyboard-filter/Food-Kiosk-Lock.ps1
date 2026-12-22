#Requires -Version 5.1
# Dedicated Mini PCs only. Microsoft Keyboard Filter is a machine-wide feature.
[CmdletBinding()]
param([ValidateSet('Menu','Status','Apply','Restore')][string]$Action = 'Menu')

$ErrorActionPreference = 'Stop'
$namespace = 'root\standardcimv2\embedded'
$backupPath = 'HKLM:\SOFTWARE\Aarya Innovtech\Food Kiosk\KeyboardFilterV1'
$featureName = 'Client-KeyboardFilter'

function Test-FoodEdition([string]$Edition) {
    return $Edition -match '^(IoTEnterprise|Enterprise|Education)(S|SN|N|Eval|SEval|NEval|SNEval|K|KN)?$'
}

function Get-FoodFilterState {
    $settings = @{}
    foreach ($item in Get-CimInstance -Namespace $namespace -ClassName WEKF_Settings) {
        $settings[$item.Name] = $item.Value
    }
    $keys = @{}
    foreach ($item in Get-CimInstance -Namespace $namespace -ClassName WEKF_PredefinedKey) {
        $keys[$item.Id] = [bool]$item.Enabled
    }
    return @{ Keys = $keys; Settings = $settings }
}

function Get-FoodPlan($State) {
    if ($State.Settings.DisableKeyboardFilterForAdministrators -notin @('true','1')) {
        throw 'Windows administrators must already be exempt. Check the existing Windows lockdown policy.'
    }
    if ($State.Keys.Ctrl -or $State.Keys.Shift) {
        throw 'An existing policy blocks Ctrl or Shift. Resolve it first so staff can open the keypad.'
    }
    $required = @('Windows','Ctrl+Alt+Del','Shift+Ctrl+Esc','Ctrl+Esc','Alt+Tab','Alt+F4','Alt+Space','Alt','Application','Ctrl+F4','Ctrl+Tab')
    $plan = @{ Keys = @{}; Settings = @{ BreakoutKeyScanCode = '0'; ForceOffAccessibility = 'true' } }
    foreach ($name in $required) {
        if (!$State.Keys.ContainsKey($name)) { throw "Windows rule missing: $name. No rules applied." }
        $plan.Keys[$name] = $true
    }
    foreach ($name in $State.Keys.Keys) {
        if ($name -match '^(Win\+|Ctrl\+Win\+|Launch|Browser|Media|Volume|LShift\+LAlt\+)') { $plan.Keys[$name] = $true }
    }
    foreach ($name in $plan.Settings.Keys) {
        if (!$State.Settings.ContainsKey($name)) { throw "Missing Windows setting: $name." }
    }
    return $plan
}

function Get-FoodDelta($State,$Plan) {
    foreach ($section in 'Keys','Settings') {
        foreach ($name in ($Plan[$section].Keys | Sort-Object)) {
            if (!$State[$section].ContainsKey($name)) { throw "Cannot verify $name." }
            $value = $State[$section][$name]
            $target = $Plan[$section][$name]
            if ($name -eq 'ForceOffAccessibility' -and $value -in @('1','true') -and $target -in @('1','true')) { continue }
            if ($value -ne $target) {
                [PSCustomObject]@{ Section=$section; Name=$name; Value=$target; Old=$value }
            }
        }
    }
}

function Set-FoodRules($Plan) {
    $state = Get-FoodFilterState
    foreach ($change in Get-FoodDelta $state $Plan) {
        if ($change.Section -eq 'Keys') {
            $class = 'WEKF_PredefinedKey'
            $field = 'Id'
            $property = @{ Enabled = [bool]$change.Value }
        } else {
            $class = 'WEKF_Settings'
            $field = 'Name'
            $property = @{ Value = [string]$change.Value }
        }
        $rule = Get-CimInstance -Namespace $namespace -ClassName $class -Filter "$field='$($change.Name)'"
        if (@($rule).Count -ne 1) { throw "Cannot find Windows rule $($change.Name)." }
        Set-CimInstance -InputObject $rule -Property $property -ErrorAction Stop
    }
    $missing = @(Get-FoodDelta (Get-FoodFilterState) $Plan)
    if ($missing.Count) { throw "Windows did not confirm $($missing[0].Name)." }
}

function Save-FoodBackup($State,$Plan) {
    $original = @{ Keys=@{}; Settings=@{} }
    foreach ($change in Get-FoodDelta $State $Plan) {
        $original[$change.Section][$change.Name] = $change.Old
    }
    if (Test-Path -LiteralPath $backupPath) {
        throw 'Backup already exists. Use Restore before changing a partially applied policy.'
    }
    $json = $original | ConvertTo-Json -Depth 4 -Compress
    New-Item -Path $backupPath -Force | Out-Null
    New-ItemProperty -LiteralPath $backupPath -Name Previous -Value $json -PropertyType String | Out-Null
}

function Restore-FoodRules {
    if (!(Test-Path -LiteralPath $backupPath)) { throw 'No previous Food Kiosk rules to restore.' }
    $record = (Get-ItemProperty -LiteralPath $backupPath -Name Previous).Previous | ConvertFrom-Json
    $original = @{ Keys=@{}; Settings=@{} }
    foreach ($section in 'Keys','Settings') {
        foreach ($property in $record.$section.PSObject.Properties) {
            $original[$section][$property.Name] = $property.Value
        }
    }
    Set-FoodRules $original
    Remove-Item -LiteralPath $backupPath -ErrorAction Stop
    Write-Host 'Previous rules restored. Restart Windows. The optional component stays installed.'
}

function Install-FoodRules {
    $state = Get-FoodFilterState
    $plan = Get-FoodPlan $state
    $pending = @(Get-FoodDelta $state $plan)
    if (!$pending.Count) { Write-Host 'Rules already match. Test the standard account after restart.'; return }
    # Do not combine an unknown custom filter with the staff exit keys.
    foreach ($class in 'WEKF_CustomKey','WEKF_Scancode') {
        if (Get-CimInstance -Namespace $namespace -ClassName $class | Where-Object Enabled) {
            throw 'This PC has active custom keyboard filters. Review them with your Windows administrator first.'
        }
    }
    Save-FoodBackup $state $plan
    try { Set-FoodRules $plan }
    catch {
        $reason = $_.Exception.Message
        try { Restore-FoodRules }
        catch { throw "Setup failed ($reason). Restore failed. Keep the admin session open and run Restore. $($_.Exception.Message)" }
        throw "Setup failed. Rolled back. $reason"
    }
    Write-Host 'Rules verified. Restart the Mini PC and test as the Standard kiosk user.' -ForegroundColor Green
}

function Start-FoodSetup([string]$Choice) {
    $edition = (Get-ItemProperty 'HKLM:\SOFTWARE\Microsoft\Windows NT\CurrentVersion').EditionID
    $os = Get-CimInstance Win32_OperatingSystem
    Write-Host "Windows edition: $($os.Caption) ($edition)"
    if (!(Test-FoodEdition $edition)) {
        Write-Host 'Windows Keyboard Filter is unavailable on this edition. No settings changed.' -ForegroundColor Yellow
        Write-Host 'RC5 protects the app. Windows keys and Ctrl+Alt+Delete remain controlled by Windows.'
        Write-Host 'Full filtering requires Enterprise, IoT Enterprise or Education on the Mini PC.'
        return
    }
    $principal = New-Object Security.Principal.WindowsPrincipal([Security.Principal.WindowsIdentity]::GetCurrent())
    if (!$principal.IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator) -or ![Environment]::Is64BitProcess) {
        Write-Host 'Supported edition. Right-click SETUP.bat and select Run as administrator (64-bit Windows PowerShell).'
        return
    }
    $state = (Get-WindowsOptionalFeature -Online -FeatureName $featureName -ErrorAction Stop).State
    Write-Host "Microsoft Keyboard Filter: $state"
    if ($state -notin @('Enabled','Disabled','DisabledWithPayloadRemoved')) {
        Write-Host 'Restart Windows and check again. No settings changed.'
        return
    }
    if ($Choice -eq 'Menu') {
        Write-Host '1   Check only'
        Write-Host '2   Set up kiosk shortcut protection'
        Write-Host '3   Restore previous keyboard rules'
        $Choice = switch (Read-Host 'Choose 1, 2 or 3') { '2' {'Apply'} '3' {'Restore'} default {'Status'} }
    }
    if ($Choice -eq 'Status') {
        if ($state -eq 'Enabled') {
            $rules = Get-FoodFilterState
            $plan = Get-FoodPlan $rules
            $pending = @(Get-FoodDelta $rules $plan)
            if ($pending.Count) { Write-Host "Rules still to apply: $($pending.Count)" }
            else { Write-Host 'Rules match. Test the kiosk account after restart.' }
        }
        Write-Host 'Check only. No settings changed.'
        return
    }
    if ($Choice -eq 'Restore') {
        if ($state -ne 'Enabled') { Write-Host 'Keyboard Filter is already inactive.'; return }
        if ((Read-Host 'Type RESTORE to undo the Food Kiosk rules') -ceq 'RESTORE') { Restore-FoodRules }
        return
    }
    Write-Host 'ONLY on a dedicated kiosk. Applies to ALL standard accounts even after app exit.'
    Write-Host 'Blocks Windows keys, Ctrl+Alt+Del, task switching, the five-key breakout and Ease of Access shortcuts.'
    Write-Host 'Administrators stay exempt. Test a separate admin sign-in independent of the kiosk first.'
    Write-Host 'Verify Ctrl+Shift+X and the setup passcode work on RC5. Do not type your passcode here.'
    if ((Read-Host 'Type KIOSK only after checking both recovery paths') -cne 'KIOSK') { Write-Host 'Cancelled.'; return }
    if ($state -ne 'Enabled') {
        Enable-WindowsOptionalFeature -Online -FeatureName $featureName -All -NoRestart -ErrorAction Stop | Out-Null
        Write-Host 'Component enabled. Restart Windows. Run SETUP.bat as administrator and choose 2 again to apply rules.'
        return
    }
    Install-FoodRules
}

if ($MyInvocation.InvocationName -ne '.') {
    try { Start-FoodSetup $Action }
    catch { Write-Host "Stopped. $($_.Exception.Message)" -ForegroundColor Red; exit 1 }
}
