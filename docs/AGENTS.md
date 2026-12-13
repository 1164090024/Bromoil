# AGENTS.md — Bromoil

Conventions and the traps that have already cost time in this repository. Read
the traps before debugging: each one presents as something else.

## Conventions

- `engine/` and `desktop/` are **vendored** from SpektraLab. Change them only
  when the change is ours, and record every such change in
  `vendor/UPSTREAM.md`. A change that is not listed there will be lost on the
  next sync.
- The product name is Bromoil. Internal identifiers that upstream owns
  (`SPEKTRALAB_*` environment variables, the `spektralab-host` sidecar, the
  `.spektra.json` sidecar suffix) stay until a deliberate rename; do not
  half-rename them.
- Comments explain **why**. A comment that restates the code is deleted.
- Tests: engine `ctest`, host `engine/tests/host_smoke.py`, frontend
  `npm run check` and `npm run test:e2e`.

## Traps

**1. A Windows checkout hands WSL CRLF shell scripts.** Git on Windows checks
out `*.sh` with CRLF unless `.gitattributes` says otherwise; bash then reads
`set -euo pipefail\r` and fails with a message that names the wrong thing. The
repository normalises to LF; after copying files from upstream, check with
`file engine/*.sh` or re-run the normaliser before building in WSL.

**2. Root's git refuses a checkout on `/mnt/e`.** Running the build as root
gives `fatal: detected dubious ownership in repository at ...`. Run the build
as the WSL user; only `apt-get` needs `sudo` (once).

**3. `build-linux.sh` configures the repository root, not `engine/`.** The
upstream repository has a root `CMakeLists.txt` that does
`add_subdirectory(engine)`. Vendoring `engine/` alone gives
`CMake Error: The source directory ... does not appear to contain
CMakeLists.txt`. The root file is part of the baseline.

**4. `stage-host.sh` reads two licence files from the macOS app.** Upstream
keeps `Profiles-and-LUTs-*.txt` inside `modern_UI/.../Resources/Licenses`,
which this repository does not vendor. They are copied into `license/` and the
script points there; a sync that resets the script will fail at the last step
of the build, after the compile succeeds.

**5. lavapipe is a device, not a benchmark.** CTest on lavapipe validates
maths, not speed; a 12 MP NEF preview takes seconds. Performance numbers must
come from a real GPU.

**6. Five features are refused on Vulkan.** Contrast mask, scene latitude
mapping, Cineon DI, film edge/overscan and the date back are rejected by the
engine by name; the desktop shows disabled controls with the reason. Do not
wire them up "because the UI is there".

**7. The canvas is sRGB 8-bit.** The host performs the output transform; there
is no monitor-profile awareness. A wide-gamut screen sees sRGB. Say so in the
release notes; the 3D-LUT display transform is a v1.1 item.

**8. The sidecar suffix is `.spektra.json`.** It is upstream's format and is
kept for compatibility. Renaming it is a migration, not a find-and-replace.

**9. A staged host is required to package.** `desktop/scripts/package.mjs`
refuses to build without `build/host-<os>-x64/`; a frontend-only build is
`npm run dev:mock` and is not a release candidate.

**10. The engine's node timings are only honest with a synchronous read.**
Host-side timings are measured around the host call, not per kernel; do not
present per-node numbers that were not measured on the device.

**11. Rocky Linux 10's desktop window needs EPEL.** `webkit2gtk4.1` is not in
BaseOS/AppStream; `dnf install epel-release` first, then
`webkit2gtk4.1-devel`. The host and the engine do not need it. A machine that
only installed BaseOS will build the host and fail to start the window.

**12. The same parameter can be accepted on one platform and refused on
another.** `overscan_active` and `date_imprint_active` are accepted by the
Linux build and refused by the Windows build ("no edge fonts"). Do not assume
a capability from the UI: read `capabilities.backend.unsupported_features`
per platform, and run the host smoke on both before claiming a feature.

**13. Static libstdc++ is a separate package on EL.** `-static-libstdc++`
is deliberate: the staged host must depend only on glibc and the Vulkan
loader. On Debian the archive ships with g++; on Rocky/RHEL the link stops at
`cannot find -lstdc++` until `libstdc++-static` (CRB) is installed.
