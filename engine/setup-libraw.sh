#!/usr/bin/env bash
# setup-libraw.sh -- the POSIX twin of setup-libraw.ps1.
#
# Fetches the one LibRaw snapshot the native RAW path is validated against
# (0.23.0-Snapshot202611, the version that decodes Nikon HE/HE*) into a
# gitignored dependency directory, and verifies it before it is used:
#
#   1. the commit zip from codeload.github.com, checked against a SHA-256
#      before anything is extracted; or, when that host is unreachable (some
#      egress proxies refuse it),
#   2. a shallow fetch of the pinned commit, checked against the commit id
#      *and* its tree id -- a content hash over every file -- so a moved ref
#      or a different tree is refused exactly as a bad zip is.
#
# An existing tree is re-verified and never overwritten, so a locally patched
# LibRaw cannot silently become "the pinned source".
#
#   engine/setup-libraw.sh [deps-dir]      (default: <repo>/build/deps)
#
# The last line of stdout is the source directory, for SPEKTRALAB_LIBRAW_SOURCE.
set -euo pipefail

here="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
deps="${1:-$here/../build/deps}"
mkdir -p "$deps"
deps="$(cd "$deps" && pwd)"

version=0.23.0-Snapshot202611
git_url="https://github.com/LibRaw/LibRaw.git"
git_commit=42f89c165763272a5482a254c446337f8048e0df
git_tree=865b3ac461d5b734e5bc54683e914ff8dd82b7da
url="https://codeload.github.com/LibRaw/LibRaw/zip/$git_commit"
zip_sha256=95a5c092fd12c16359b8a13afac58bf1b4aaad50e27d2c9221f275c496b79ca2
archive="$deps/LibRaw-$version.zip"
source="$deps/LibRaw-$version"

verify_git_tree() {   # $1 = a checkout; succeeds only on the pinned commit+tree, clean
  local dir="$1"
  [[ "$(git -C "$dir" rev-parse HEAD)" == "$git_commit" ]] || return 1
  [[ "$(git -C "$dir" rev-parse 'HEAD^{tree}')" == "$git_tree" ]] || return 1
  [[ -z "$(git -C "$dir" status --porcelain --ignored)" ]] || return 1
}

verify_zip_tree() {   # the extracted tree against the verified archive, byte for byte
  python3 - "$archive" "$deps" "$version" <<'PY'
import hashlib, os, sys, zipfile
archive, deps, version = sys.argv[1], sys.argv[2], sys.argv[3]
z = zipfile.ZipFile(archive)
top = z.namelist()[0].split('/')[0]
root = os.path.join(deps, f"LibRaw-{version}")
expected = set()
for info in z.infolist():
    if info.is_dir():
        continue
    rel = info.filename[len(top) + 1:]
    path = os.path.normpath(os.path.join(root, rel))
    expected.add(path)
    if not os.path.isfile(path):
        sys.exit(f"Incomplete LibRaw source tree: {path}")
    if hashlib.sha256(z.read(info)).digest() != hashlib.sha256(open(path, 'rb').read()).digest():
        sys.exit(f"Modified LibRaw source file: {path}. Existing files were not overwritten.")
for dirpath, _, files in os.walk(root):
    for f in files:
        p = os.path.normpath(os.path.join(dirpath, f))
        if p not in expected:
            sys.exit(f"Unexpected file in pinned LibRaw source: {p}")
PY
}

if [[ -d "$source" ]]; then
  if [[ -d "$source/.git" ]]; then
    verify_git_tree "$source" || { echo "LibRaw at $source is not the pinned, clean $version tree; not touched." >&2; exit 1; }
  elif [[ -f "$archive" ]]; then
    verify_zip_tree
  else
    echo "LibRaw at $source has no archive or git metadata to verify it against; remove it and re-run." >&2
    exit 1
  fi
  echo "LibRaw $version: existing source verified." >&2
  echo "$source"
  exit 0
fi

if [[ ! -f "$archive" ]] && curl -fsSL --retry 2 -o "$archive.partial" "$url" 2>/dev/null; then
  mv "$archive.partial" "$archive"
fi
rm -f "$archive.partial"

if [[ -f "$archive" ]]; then
  actual="$(sha256sum "$archive" | cut -d' ' -f1)"
  if [[ "$actual" != "$zip_sha256" ]]; then
    echo "LibRaw archive checksum mismatch ($actual); nothing was extracted or changed." >&2
    exit 1
  fi
  python3 - "$archive" "$deps" "$version" <<'PY'
import os, sys, zipfile
archive, deps, version = sys.argv[1:]
z = zipfile.ZipFile(archive)
top = z.namelist()[0].split('/')[0]
for n in z.namelist():
    parts = n.rstrip('/').split('/')
    if parts[0] != top or '..' in parts or n.startswith('/'):
        sys.exit(f"Unsafe LibRaw archive path: {n}")
z.extractall(deps)
# A commit zip is named after the commit; the source directory is named after
# the version the pins talk about.
if top != f"LibRaw-{version}":
    os.rename(os.path.join(deps, top), os.path.join(deps, f"LibRaw-{version}"))
PY
  echo "LibRaw $version: archive SHA256 verified and extracted." >&2
else
  echo "codeload.github.com unreachable; falling back to a pinned git fetch." >&2
  tmp="$source.partial"
  rm -rf "$tmp"
  git init -q "$tmp"
  git -C "$tmp" remote add origin "$git_url"
  git -C "$tmp" fetch -q --depth 1 origin "$git_commit"
  git -C "$tmp" checkout -q FETCH_HEAD
  if ! verify_git_tree "$tmp"; then
    rm -rf "$tmp"
    echo "LibRaw git fetch does not match the pinned commit $git_commit / tree $git_tree." >&2
    exit 1
  fi
  mv "$tmp" "$source"
  echo "LibRaw $version: git commit and tree id verified." >&2
fi
echo "$source"
