param(
    [Parameter(Mandatory=$true)][string]$Results,
    [Parameter(Mandatory=$true)][string]$OldSource,
    [ValidateSet('all','old','campaign','late','endless','controls')][string]$Suite='all'
)
$ErrorActionPreference = 'Stop'
$destination = [IO.Path]::GetFullPath($Results)
$baseline = (Resolve-Path -LiteralPath $OldSource).Path
$runner = Join-Path $PSScriptRoot 'vs-field-run.cjs'
function Invoke-GameGroup([string]$Group, [string]$Ids, [string[]]$Settings, [bool]$ExtraSeed) {
    $common = @('jobs=2', ('out=' + (Join-Path $destination $Group))) + $Settings
    & node $runner ('ids=' + $Ids) @common
    if ($LASTEXITCODE -ne 0) { throw "Failed group $Group" }
    if ($ExtraSeed) {
        & node $runner 'ids=C' 'seed=61105' @common
        if ($LASTEXITCODE -ne 0) { throw "Failed extra seed in $Group" }
    }
}
if ($Suite -in 'all','old') {
    Invoke-GameGroup 'old-active' 'ABCDE' @(('source='+$baseline)) $true
    Invoke-GameGroup 'old-idle19' 'ABCDE' @(('source='+$baseline), 'idleAt=1140') $true
}
if ($Suite -in 'all','campaign') {
    Invoke-GameGroup 'new-active' 'ABCDE' @() $true
    Invoke-GameGroup 'new-idle19' 'ABCDE' @('idleAt=1140') $true
}
if ($Suite -in 'all','late') {
    Invoke-GameGroup 'new-convoy-idle' 'ABCD' @('idleChapter=5') $true
    Invoke-GameGroup 'new-shield-idle' 'ABCD' @('idleShield=1') $true
}
if ($Suite -in 'all','endless') {
    Invoke-GameGroup 'endless-active' 'ABCDE' @('mode=endless','cap=3600') $false
    Invoke-GameGroup 'endless-idle20' 'ABCDE' @('mode=endless','cap=3600','idleAt=1200') $false
    Invoke-GameGroup 'endless-idle35' 'CD' @('mode=endless','cap=3600','idleAt=2100') $false
}
if ($Suite -in 'all','controls') {
    Invoke-GameGroup 'speed-control' 'C' @('batch=60') $false
    Invoke-GameGroup 'fast' 'C' @('branch=fast') $false
    Invoke-GameGroup 'shelter' 'C' @('branch=safe') $false
}
