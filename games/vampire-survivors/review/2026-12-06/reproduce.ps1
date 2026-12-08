[CmdletBinding()]
param([switch]$Collect, [string]$RawDir)

$ErrorActionPreference = 'Stop'
if (-not $RawDir) {
    $folder = if ($Collect) { 'vs-balance-recheck-' + (Get-Date -Format 'yyyyMMdd-HHmmss') } else { 'vs-balance-20261206' }
    $RawDir = Join-Path $env:USERPROFILE ('.codex/task-artifacts/' + $folder)
}
$RawDir = [IO.Path]::GetFullPath($RawDir)
function Invoke-Checked([string]$Program, [string[]]$Arguments) {
    & $Program @Arguments
    if ($LASTEXITCODE -ne 0) { throw "$Program $($Arguments -join ' ') exited with $LASTEXITCODE" }
}
function Invoke-Run([string[]]$Options, [string]$Destination=$RawDir) {
    Invoke-Checked node (@('run.cjs', "out=$Destination") + $Options)
}
Push-Location -LiteralPath $PSScriptRoot
try {
    if ($Collect) {
        foreach ($profile in 'old','trial','loop') {
            foreach ($mode in 'campaign','endless') {
                foreach ($pilot in 'circle','route') {
                    $settings = @("profile=$profile", "mode=$mode", "pilot=$pilot")
                    Invoke-Run $settings
                    Invoke-Run ($settings + 'timing=1')
                }
            }
        }
        foreach ($seed in 61101,61105) {
            Invoke-Run @('profile=old','mode=campaign','pilot=route','ids=C',"seed=$seed",'tag=seedcontrol')
        }
        foreach ($profile in 'old','loop') {
            Invoke-Run @("profile=$profile",'mode=campaign','pilot=route','ids=C','batch=60')
        }
        Invoke-Run @('profile=old','mode=endless','pilot=circle','ids=D','batch=60')
        foreach ($profile in 'old','trial','loop') {
            Invoke-Run @("profile=$profile",'lab=1')
        }
        foreach ($preset in 'gentle','firm') {
            Invoke-Run @('profile=loop','mode=endless','pilot=route',"preset=$preset") (Join-Path $RawDir "presets/$preset")
        }
        $scope = @('profile=loop','mode=campaign','pilot=route','aim=visible')
        Invoke-Run $scope (Join-Path $RawDir 'aim-visible')
        Invoke-Run ($scope + 'timing=1') (Join-Path $RawDir 'aim-visible')
        Invoke-Run @('profile=loop','mode=campaign','pilot=route','ids=C') (Join-Path $RawDir 'verification')
        Invoke-Run @('live=1')
    }
    if (-not (Test-Path -LiteralPath (Join-Path $RawDir 'old-campaign-C-61103-b240-route/run.json'))) {
        throw "Raw run directory missing: $RawDir. Extract data/raw-runs.zip or use -Collect."
    }
    Invoke-Checked python @('-X','utf8','analyze.py',$RawDir)
    Invoke-Checked python @('-X','utf8','clearance.py',$RawDir)
    Invoke-Checked python @('-X','utf8','validate.py',$RawDir)
    Invoke-Checked python @('-X','utf8','package_data.py',$RawDir,'--tables-only')
    Invoke-Checked python @('-X','utf8','visualize.py')
    Invoke-Checked node @('check-dashboard.cjs',$RawDir)
    Invoke-Checked python @('-X','utf8','package_data.py',$RawDir)
} finally {
    Pop-Location
}
