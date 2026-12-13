# G0 on Windows: run the host smoke against the staged host.
#
#   tools/g0-windows.ps1                    # build/host-win-x64
#   tools/g0-windows.ps1 -HostDir <dir>     # another staged directory
#
# The staged directory comes from either
#   engine/build-windows-cross.sh   (Linux/WSL, MinGW; what packages ship)
# or
#   engine/build-windows.ps1        (native MinGW on Windows)
# It must contain spektralab-host.exe, engine/ (resources + SPIR-V + sRGB.icc)
# and licenses/.
[CmdletBinding()]
param(
    [string]$HostDir = (Join-Path (Split-Path -Parent $PSScriptRoot) "build\host-win-x64")
)

$ErrorActionPreference = "Stop"
$exe = Join-Path $HostDir "spektralab-host.exe"
$resources = Join-Path $HostDir "engine"
foreach ($path in @($exe, $resources)) {
    if (-not (Test-Path -LiteralPath $path)) {
        throw "missing $path; build the host first (engine/build-windows-cross.sh)"
    }
}

Write-Host "host:       $exe"
Write-Host "resources:  $resources"
python (Join-Path (Split-Path -Parent $PSScriptRoot) "engine\tests\host_smoke.py") `
    --host $exe --resources $resources
if ($LASTEXITCODE -ne 0) { throw "host smoke failed ($LASTEXITCODE)" }
Write-Host "G0 WINDOWS OK"
