# Regression baselines

The engine's pixel output is a function of the staged host binary, the resource
tree and the parameters sent on the wire. Before changing scheduling, caches,
resolution tiers, thread counts or `striped`, prove the output did not move.

## 1. Success criterion

Any change that claims to be schedule/cache/resolution-only must produce the
same 16-bit result, byte for byte. `tools/regress.py` runs a deterministic
96×64 synthetic frame through the real host: open → `grain_seed=12345` and
`glare_active=false` → `tier=full`, `format=rgba16`, twice in the same session.

| field | baseline |
|---|---|
| input | generated 96×64 RGB ramp (`tools/regress.py`, no external file) |
| params | default film/paper + `grain_seed = 12345`, `glare_active = false` |
| hash (Linux / WSL, lavapipe LLVM 20.1.2) | **`f8b18883eccf055f`** (FNV-1a 64 over the little-endian RGBA16 payload) |
| hash (Windows x64 cross host on AMD Radeon RX 9070, 2026-12-17) | **`bb3631b295f5f4c1`** (same input/params; GPU float math differs) |
| mean | `22968 / 22579 / 22650` (0–65535, both platforms) |

The repeat-render check matters: if a stochastic field is added, two renders
in the same session will differ and the script fails before comparing the
baseline. **The hash belongs to the host build + GPU/driver**: the Linux and
Windows builds agree on rounded means but not bit-for-bit, so compare against
the baseline for that platform/GPU, never across them.

Run it:

```bash
# Linux / WSL after engine/build-linux.sh
python3 tools/regress.py \
  --host build/host-linux-x64/spektralab-host \
  --resources build/host-linux-x64/engine \
  --expect f8b18883eccf055f

# Windows after staging the host
python tools/regress.py \
  --host build/host-win-x64/spektralab-host.exe \
  --resources build/host-win-x64/engine \
  --expect bb3631b295f5f4c1
# or: powershell -File tools/regress.ps1 -Expect bb3631b295f5f4c1
```

`tools/regress.sh` is the shorthand wrapper for the Linux paths. A different
fixture can be passed with `--fixture path/to/image.png`; its hash is not this
baseline and must be recorded with its own expectation.

## 2. When the hash is allowed to change

Only a deliberate pixel change: a new/edited shader or CPU math, a profile or
resource update, or a parameter default change. Record the old hash, the new
hash, why, and the commit in this file. A refactor that changes the hash is a
bug until explained.

## 3. Full gate

The one-command baseline is the fast check while iterating. Before merging an
engine change, the full gate is:

```bash
ctest --test-dir build/linux --output-on-failure -E 'spk_vulkan_negative_hue'
python3 engine/tests/host_smoke.py \
  --host build/host-linux-x64/spektralab-host \
  --resources build/host-linux-x64/engine
python3 tools/regress.py \
  --host build/host-linux-x64/spektralab-host \
  --resources build/host-linux-x64/engine \
  --expect f8b18883eccf055f
```

`spk_export_check` is part of CTest and verifies the exported JPEG/TIFF/PNG
bytes structurally before the host publishes them.

The same host binary unchanged ⇒ the baseline hash is unchanged; UI-only
changes do not need an engine rerun, but the packaging manifest still records
the host SHA-256 (see `tools/check-deps.mjs` and `desktop/scripts/package.mjs`).

## 4. Baseline history

| date | host | hash | change |
|---|---|---|---|
| 2026-12-17 | 2.4.3 vendored baseline, Linux lavapipe | `f8b18883eccf055f` | initial recorded baseline |
| 2026-12-17 | 2.4.3 vendored baseline, Windows x64 cross host | `bb3631b295f5f4c1` | platform baseline (not a mismatch) |
