# Download the pinned LibRaw snapshot, verify it, and extract it into a
# directory named after the version. No Python needed.
#
# 0.23.0-Snapshot202611 is the first LibRaw that decodes Nikon HE/HE*.
[CmdletBinding()]
param([string]$DependencyDirectory = (Join-Path $PSScriptRoot '..\..\deps'))
$ErrorActionPreference = 'Stop'
$DependencyDirectory = [IO.Path]::GetFullPath($DependencyDirectory)
New-Item -ItemType Directory -Path $DependencyDirectory -Force | Out-Null

$version = '0.23.0-Snapshot202611'
$commit = '42f89c165763272a5482a254c446337f8048e0df'
$url = "https://codeload.github.com/LibRaw/LibRaw/zip/$commit"
$expected = '95a5c092fd12c16359b8a13afac58bf1b4aaad50e27d2c9221f275c496b79ca2'
$archive = Join-Path $DependencyDirectory "LibRaw-$version.zip"
$source = Join-Path $DependencyDirectory "LibRaw-$version"

if (-not (Test-Path -LiteralPath $archive)) { Invoke-WebRequest -Uri $url -OutFile $archive }
if ((Get-FileHash -LiteralPath $archive -Algorithm SHA256).Hash.ToLowerInvariant() -ne $expected) {
    throw 'LibRaw archive checksum mismatch; existing files were not extracted or changed.'
}

Add-Type -AssemblyName System.IO.Compression.FileSystem
$zip = [IO.Compression.ZipFile]::OpenRead($archive)
try {
    # A commit zip's top directory is named after the commit, not the version.
    $top = $zip.Entries[0].FullName.Split('/')[0]
    $entries = @($zip.Entries | Where-Object { $_.Name })
    if (Test-Path -LiteralPath $source) {
        $expectedPaths = [Collections.Generic.HashSet[string]]::new([StringComparer]::OrdinalIgnoreCase)
        foreach ($entry in $entries) {
            $relative = $entry.FullName.Substring($top.Length + 1)
            $target = [IO.Path]::GetFullPath((Join-Path $source $relative))
            if (-not $target.StartsWith($source + [IO.Path]::DirectorySeparatorChar, [StringComparison]::OrdinalIgnoreCase)) {
                throw 'Unsafe LibRaw archive path'
            }
            [void]$expectedPaths.Add($target)
            if (-not (Test-Path -LiteralPath $target -PathType Leaf)) { throw "Incomplete LibRaw source tree: $target" }
            $stream = $entry.Open()
            $hasher = [Security.Cryptography.SHA256]::Create()
            try { $digest = [BitConverter]::ToString($hasher.ComputeHash($stream)).Replace('-', '').ToLowerInvariant() }
            finally { $hasher.Dispose(); $stream.Dispose() }
            if ((Get-FileHash -LiteralPath $target -Algorithm SHA256).Hash.ToLowerInvariant() -ne $digest) {
                throw "Modified LibRaw source file: $target. Existing files were not overwritten."
            }
        }
        foreach ($file in Get-ChildItem -LiteralPath $source -File -Recurse) {
            if (-not $expectedPaths.Contains($file.FullName)) { throw "Unexpected file in pinned LibRaw source: $($file.FullName)" }
        }
    } else {
        New-Item -ItemType Directory -Path $source -Force | Out-Null
        foreach ($entry in $entries) {
            $relative = $entry.FullName.Substring($top.Length + 1)
            $target = [IO.Path]::GetFullPath((Join-Path $source $relative))
            if (-not $target.StartsWith($source + [IO.Path]::DirectorySeparatorChar, [StringComparison]::OrdinalIgnoreCase)) {
                throw 'Unsafe LibRaw archive path'
            }
            New-Item -ItemType Directory -Path (Split-Path -Parent $target) -Force | Out-Null
            [IO.Compression.ZipFileExtensions]::ExtractToFile($entry, $target, $true)
        }
    }
} finally { $zip.Dispose() }

Write-Output "LibRaw $version: $source (archive SHA256 and existing source verified)."
