# Sync engine/ and desktop/ from a pinned SpektraLab ref.
#
#   tools/sync-upstream.ps1                 # fetch main, show what changed
#   tools/sync-upstream.ps1 -Ref v2.4.3     # a tag or commit
#   tools/sync-upstream.ps1 -Apply          # copy the files into this repo
#
# The script never commits. Review `git diff` and the new SHA, update
# vendor/UPSTREAM.md, then run tools/g0-linux.sh before committing.

[CmdletBinding()]
param(
    [string]$Ref = "main",
    [string]$Upstream = "https://github.com/JamesQiu2005/SpektraLab.git",
    [string]$Work = "E:\_upstream\SpektraLab",
    [switch]$Apply
)

$ErrorActionPreference = "Stop"
$repo = Split-Path -Parent $PSScriptRoot

if (-not (Test-Path -LiteralPath $Work)) {
    git clone --filter=blob:none --sparse $Upstream $Work
}
git -C $Work fetch --depth 1 origin $Ref
git -C $Work sparse-checkout set engine desktop license
git -C $Work checkout --detach FETCH_HEAD

$sha = (git -C $Work rev-parse HEAD).Trim()
$subject = (git -C $Work log -1 --format="%s").Trim()
Write-Host "upstream: $sha  $subject"

foreach ($dir in @("engine", "desktop", "license")) {
    $from = Join-Path $Work $dir
    $to = Join-Path $repo $dir
    if ($Apply) {
        $rc = robocopy $from $to /E /XD build .git __pycache__ node_modules dist target /XF *.pyc /NFL /NDL /NJH /NJS /NP
        if ($rc -ge 8) { throw "robocopy $dir failed ($rc)" }
    } else {
        $out = robocopy $from $to /E /XD build .git __pycache__ node_modules dist target /XF *.pyc /L /NFL /NDL /NJH /NJS /NP
        Write-Host ("{0}: {1} file(s) differ or are new" -f $dir, (($out | Select-String -Pattern "\S" | Measure-Object).Count))
    }
}

if (-not $Apply) {
    Write-Host "dry run; pass -Apply to copy. Then update vendor/UPSTREAM.md with:"
    Write-Host "  commit $sha"
    return
}

Write-Host "copied. Next: git diff, update vendor/UPSTREAM.md, run tools/g0-linux.sh"
