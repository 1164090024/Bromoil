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
    [switch]$KeepOpen,
    [switch]$NoHostDir
)

$ErrorActionPreference = "Stop"
$root = Split-Path -Parent $PSScriptRoot
$exePath = if ([System.IO.Path]::IsPathRooted($Exe)) { $Exe } else { Join-Path $root $Exe }
$imagePath = Join-Path $root $Image
$hostPath = Join-Path $root $HostDir

foreach ($p in @($exePath, $imagePath)) {
    if (-not (Test-Path -LiteralPath $p)) { throw "missing $p" }
}
if (-not $NoHostDir) {
    if (-not (Test-Path -LiteralPath $hostPath)) { throw "missing $hostPath" }
    $env:SPEKTRALAB_HOST_DIR = (Resolve-Path -LiteralPath $hostPath).Path
} else {
    Remove-Item Env:SPEKTRALAB_HOST_DIR -ErrorAction SilentlyContinue
}
$stderr = Join-Path $env:TEMP "bromoil-window-stderr.log"
$stdout = Join-Path $env:TEMP "bromoil-window-stdout.log"

Write-Host "host:  $(if ($NoHostDir) { 'beside the exe (packaged layout)' } else { $env:SPEKTRALAB_HOST_DIR })"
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
    [StructLayout(LayoutKind.Sequential)] public struct RECT { public int Left, Top, Right, Bottom; }
    [DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr hWnd);
    [DllImport("user32.dll")] public static extern bool ShowWindow(IntPtr hWnd, int nCmdShow);
    [DllImport("user32.dll")] public static extern bool GetWindowRect(IntPtr hWnd, out RECT rect);
    [DllImport("user32.dll")] public static extern bool SetWindowPos(IntPtr hWnd, IntPtr after, int x, int y, int cx, int cy, uint flags);
}
"@
$proc.Refresh()
$handle = $proc.MainWindowHandle
if ($handle -ne [IntPtr]::Zero) {
    # HWND_TOPMOST = -1, SWP_NOMOVE|SWP_NOSIZE|SWP_SHOWWINDOW = 0x0001|0x0002|0x0040
    [Win32]::SetWindowPos($handle, [IntPtr](-1), 0, 0, 0, 0, 0x43) | Out-Null
    [Win32]::ShowWindow($handle, 9) | Out-Null   # SW_RESTORE
    [Win32]::SetForegroundWindow($handle) | Out-Null
    Start-Sleep -Milliseconds 1200
}

$rect = New-Object Win32+RECT
if ($handle -ne [IntPtr]::Zero -and [Win32]::GetWindowRect($handle, [ref]$rect)) {
    $width = [Math]::Max(1, $rect.Right - $rect.Left)
    $height = [Math]::Max(1, $rect.Bottom - $rect.Top)
    $point = [System.Drawing.Point]::new($rect.Left, $rect.Top)
    $size = [System.Drawing.Size]::new($width, $height)
} else {
    $bounds = [System.Windows.Forms.Screen]::PrimaryScreen.Bounds
    $point = $bounds.Location
    $size = $bounds.Size
}
$bmp = New-Object System.Drawing.Bitmap $size.Width, $size.Height
$g = [System.Drawing.Graphics]::FromImage($bmp)
$g.CopyFromScreen($point, [System.Drawing.Point]::Empty, $size)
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
