param(
    [string]$OutputDirectory = (Join-Path ([System.IO.Path]::GetTempPath()) ('vs-diagnosis-' + [guid]::NewGuid().ToString('N'))),
    [string]$PreviousDirectory
)
$ErrorActionPreference = 'Stop'
$here = $PSScriptRoot
$current = [IO.Path]::GetFullPath($OutputDirectory)
if ((Test-Path -LiteralPath $current) -and (Get-ChildItem -LiteralPath $current -Force | Select-Object -First 1)) {
    throw "Use a new or empty run directory: $current"
}
New-Item -ItemType Directory -Path $current -Force | Out-Null
if (-not $PreviousDirectory) {
    $PreviousDirectory = Join-Path $current 'previous'
    Expand-Archive -LiteralPath (Join-Path $here '../data/raw-runs.zip') -DestinationPath $PreviousDirectory
}
function Invoke-GameTest([string]$Runner, [string[]]$Options) {
    & node (Join-Path $here $Runner) @Options
    if ($LASTEXITCODE -ne 0) { throw "Game experiment failed: $Runner $Options" }
}
$profiles = 'A','B','C','D','E'
foreach ($seedId in 61101..61105) {
    $key = "seed=$seedId"
    Invoke-GameTest 'experiment.cjs' @($key,'ids=ABCDE','jobs=2',"out=$current/matrix")
    Invoke-GameTest 'experiment.cjs' @($key,'ids=E','assist=1',"out=$current/steer")
    Invoke-GameTest 'shop-trial.cjs' @($key,'ids=E',"out=$current/fast")
    Invoke-GameTest 'shop-trial.cjs' @($key,'ids=E','assist=1',"out=$current/both")
    Invoke-GameTest 'experiment.cjs' @($key,'ids=A','policy=reserve',"out=$current/relay")
    $longProfile = $profiles[$seedId-61101]
    Invoke-GameTest 'experiment.cjs' @($key,"ids=$longProfile",'mode=endless','cap=5400',"out=$current/long")
}
foreach ($test in 'A:61105','C:61101','C:61103','D:61103','D:61104') {
    $pair=$test.Split(':')
    Invoke-GameTest 'salvage-trial.cjs' @("ids=$($pair[0])","seed=$($pair[1])","out=$current/budget")
}
Invoke-GameTest 'entry-check.cjs' @("$current/matrix")
& python (Join-Path $here 'analyze.py') $current $PreviousDirectory --zip
if ($LASTEXITCODE -ne 0) { throw 'Evidence reconciliation failed' }
& python (Join-Path $here 'figures.py')
if ($LASTEXITCODE -ne 0) { throw 'Figure generation failed' }
Write-Output "Verified data: $current"
