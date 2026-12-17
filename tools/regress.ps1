# Regression baseline wrapper for Windows. See docs/REGRESSION.md.
param(
    [string]$HostPath = "build/host-win-x64/spektralab-host.exe",
    [string]$Resources = "build/host-win-x64/engine",
    [string]$Expect = "",
    [string]$Fixture = ""
)
$ErrorActionPreference = "Stop"
$root = Split-Path -Parent $PSScriptRoot
Push-Location $root
try {
    $pyArgs = @("tools/regress.py", "--host", $HostPath, "--resources", $Resources)
    if ($Expect) { $pyArgs += @("--expect", $Expect) }
    if ($Fixture) { $pyArgs += @("--fixture", $Fixture) }
    & python @pyArgs
    exit $LASTEXITCODE
} finally {
    Pop-Location
}
