# Launch the Windows build against the staged host, open an image, and capture
# the window. G0 evidence, and the quickest way to see whether a change broke
# the window before building an installer.
#
#   tools/win-smoke.ps1
#   tools/win-smoke.ps1 -Image samples\gradient.png -Shot C:\temp\shot.png
#
# The debug executable comes from:
#   cd desktop; npm run tauri build -- --debug --no-bundle
[CmdletBinding()]
param(
    [string]$Image = "samples\gradient.png",
    [string]$HostDir = "build\host-win-x64",
    [string]$Exe = "desktop\src-tauri\target\debug\bromoil.exe",
    [string]$Shot = (Join-Path $env:TEMP "bromoil-window.png"),
    [int]$WaitSeconds = 12,
    [switch]$KeepOpen
)

$ErrorActionPreference = "Stop"
$root = Split-Path -Parent $PSScriptRoot
$exePath = Join-Path $root $Exe
$imagePath = Join-Path $root $Image
$hostPath = Join-Path $root $HostDir

foreach ($p in @($exePath, $imagePath, $hostPath)) {
    if (-not (Test-Path -LiteralPath $p)) { throw "missing $p" }
}

$env:SPEKTRALAB_HOST_DIR = (Resolve-Path -LiteralPath $hostPath).Path
$stderr = Join-Path $env:TEMP "bromoil-window-stderr.log"
$stdout = Join-Path $env:TEMP "bromoil-window-stdout.log"

Write-Host "host:  $env:SPEKTRALAB_HOST_DIR"
Write-Host "image: $imagePath"
$proc = Start-Process -FilePath $exePath -ArgumentList @("`"$imagePath`"") -PassThru `
    -RedirectStandardError $stderr -RedirectStandardOutput $stdout
Start-Sleep -Seconds $WaitSeconds

if ($proc.HasExited) {
    Write-Host "exited early: $($proc.ExitCode)"
    if (Test-Path $stderr) { Get-Content $stderr -Tail 30 }
    exit 1
}

Add-Type -AssemblyName System.Windows.Forms, System.Drawing
Add-Type @"
using System;
using System.Runtime.InteropServices;
public static class Win32 {
    [DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr hWnd);
    [DllImport("user32.dll")] public static extern bool ShowWindow(IntPtr hWnd, int nCmdShow);
}
"@
$proc.Refresh()
if ($proc.MainWindowHandle -ne [IntPtr]::Zero) {
    [Win32]::ShowWindow($proc.MainWindowHandle, 9) | Out-Null   # SW_RESTORE
    [Win32]::SetForegroundWindow($proc.MainWindowHandle) | Out-Null
    Start-Sleep -Milliseconds 800
}

$bounds = [System.Windows.Forms.Screen]::PrimaryScreen.Bounds
$bmp = New-Object System.Drawing.Bitmap $bounds.Width, $bounds.Height
$g = [System.Drawing.Graphics]::FromImage($bmp)
$g.CopyFromScreen($bounds.Location, [System.Drawing.Point]::Empty, $bounds.Size)
$bmp.Save($Shot, [System.Drawing.Imaging.ImageFormat]::Png)
$g.Dispose(); $bmp.Dispose()

Write-Host "window handle: $($proc.MainWindowHandle)"
Write-Host "screenshot:    $Shot"
Write-Host "stderr tail:"
if (Test-Path $stderr) { Get-Content $stderr -Tail 15 }

if (-not $KeepOpen) {
    Stop-Process -Id $proc.Id -ErrorAction SilentlyContinue
    Write-Host "closed (pass -KeepOpen to leave the window up)"
}
