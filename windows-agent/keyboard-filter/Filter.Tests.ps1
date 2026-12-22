# Offline tests for Windows PowerShell 5.1. Every write uses local test doubles.
$ErrorActionPreference = 'Stop'
. (Join-Path $PSScriptRoot 'Food-Kiosk-Lock.ps1')
$backupPath = 'Fixture:FoodKeyboard'
function Test-Path($LiteralPath) { return $null -ne $script:saved }
function New-Item($Path,$ItemType,[switch]$Force) { if ($Path -ne $backupPath) { throw 'Invalid test path' } }
function New-ItemProperty($LiteralPath,$Name,$Value,$PropertyType) { $script:saved = $Value }
function Get-ItemProperty($LiteralPath,$Name) { return @{Previous=$script:saved} }
function Remove-Item($LiteralPath,$ErrorAction) { $script:saved = $null }
function Get-CimInstance($Namespace,$ClassName,$Filter) {
    if ($ClassName -eq 'WEKF_CustomKey' -or $ClassName -eq 'WEKF_Scancode') {
        if ($script:custom) { [PSCustomObject]@{ Enabled=$true } }
        return
    }
    if ($Namespace -ne 'root\standardcimv2\embedded') { throw 'Unknown namespace' }
    $section = if ($ClassName -eq 'WEKF_Settings') { 'Settings' } else { 'Keys' }
    foreach ($key in $script:device[$section].Keys) {
        if ($Filter -and $Filter.Split("'")[1] -ne $key) { continue }
        [PSCustomObject]@{ Section=$section; Name=$key; Id=$key; Enabled=$script:device[$section][$key]; Value=$script:device[$section][$key] }
    }
}
function Set-CimInstance($InputObject,$Property,$ErrorAction) {
    $section=$InputObject.Section
    $name=$InputObject.Name
    if ($name -eq $script:fail) { $script:fail=''; throw 'Mock write failure' }
    if ($section -eq 'Keys') { $script:device.Keys[$name]=$Property.Enabled }
    else { $script:device.Settings[$name]=$Property.Value }
}

function Assert-FoodCheck([bool]$Ok,[string]$Label) { if (!$Ok) { throw "FAILED $Label" } }
function Test-FoodRefusal([scriptblock]$Task,[string]$Expected) {
    try { & $Task } catch { if ($_.Exception.Message -match $Expected) { return }; throw }
    throw "No refusal for $Expected"
}
foreach ($edition in 'Enterprise','EnterpriseS','IoTEnterprise','IoTEnterpriseS','EducationN') {
    Assert-FoodCheck (Test-FoodEdition $edition) $edition
}
foreach ($edition in 'Professional','CoreSingleLanguage','Core','ServerStandard','ProfessionalEducation') {
    Assert-FoodCheck (!(Test-FoodEdition $edition)) $edition
}
$script:device=@{
    Keys=@{Ctrl=$false;Shift=$false;Windows=$false;Alt=$false;Application=$false;'Ctrl+Esc'=$false;
        'Ctrl+Alt+Del'=$false;'Shift+Ctrl+Esc'=$false;'Win+R'=$true;'Win+L'=$false;'Alt+Tab'=$false;
        'Ctrl+Tab'=$false;'Alt+F4'=$false;'Alt+Space'=$false;'Ctrl+F4'=$false;LaunchApp1=$false;
        Other=$false }
    Settings=@{DisableKeyboardFilterForAdministrators='true';BreakoutKeyScanCode='91';ForceOffAccessibility='false'}
}
$before=$script:device | ConvertTo-Json -Depth 4
$script:custom=$true
Test-FoodRefusal { Install-FoodRules } 'custom keyboard filters'
$script:custom=$false
$script:device.Settings.DisableKeyboardFilterForAdministrators='false'
Test-FoodRefusal { Install-FoodRules } 'administrators'
$script:device.Settings.DisableKeyboardFilterForAdministrators='true'
$script:device.Keys.Ctrl=$true
Test-FoodRefusal { Install-FoodRules } 'Ctrl or Shift'
$script:device.Keys.Ctrl=$false
$script:fail='Ctrl+Esc'
Test-FoodRefusal { Install-FoodRules } 'Rolled back'
Assert-FoodCheck (($script:device | ConvertTo-Json -Depth 4) -eq $before) 'rollback'
Install-FoodRules
$backup=$script:saved
Install-FoodRules
Assert-FoodCheck ($script:saved -eq $backup -and !!$backup) 'first backup kept'
foreach ($key in 'Ctrl+Alt+Del','Shift+Ctrl+Esc','Windows','Alt+Tab','Alt+F4','Win+L','LaunchApp1') {
    Assert-FoodCheck $script:device.Keys[$key] $key
}
Assert-FoodCheck (!$script:device.Keys.Shift -and !$script:device.Keys.Ctrl -and !$script:device.Keys.Other) 'exit keys preserved'
Assert-FoodCheck ($script:device.Settings.BreakoutKeyScanCode -eq '0') 'five Windows presses'
Assert-FoodCheck ($script:device.Settings.DisableKeyboardFilterForAdministrators -eq 'true') 'admin exempt'
Restore-FoodRules
Assert-FoodCheck (($script:device | ConvertTo-Json -Depth 4) -eq $before) 'restore old rules'
Write-Output 'PASS Windows edition, setup, exemptions, restore, rejection, partial failure and repeated setup'
