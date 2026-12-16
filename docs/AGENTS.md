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
- Stars and flags are library data, not edits: the catalog (`Catalog/catalog.sqlite`
  in app data) is authoritative in the Library, and the Develop folder reads it
  over the older `Library/marks.json` fallback. Never put them in the
  Mac-compatible sidecar.
- Catalog paths are stored as chosen, **not** `stdio` canonicalised: Windows
  canonical paths carry a `\\?\` prefix that no other layer uses. The catalog
  is disposable; edits live in sidecars, so a rebuild loses only the index.
- The interface follows `docs/DESIGN-SAFELIGHT.md` (the Safelight system;
  `DESIGN.md` is the previous Linear-derived contract). Add a token to
  `desktop/src/styles/tokens.css` instead of a hex value in a component; user
  text goes through `t()` or `tz()`, never a bare English literal.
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

**14. The engine may pick a compute card on a multi-GPU machine.** The device
is scored by type and memory, so a 16 GB Tesla T10 wins over a 6 GB RTX 2060
— and the compute card is the one that fails. The engine's index order is not
`vulkaninfo`'s. Pin with Settings ▸ Rendering ▸ Graphics card (stored in the
app's settings and passed as `--device` to the host) or
`SPEKTRALAB_VULKAN_DEVICE=<n>` before blaming the engine for a device's
results.

**15. A test that samples exactly at a CCTF knee is a test of `pow`.**
`spk_vulkan_pointwise`'s BT.709 case uses the host-computed breakpoint as a
sample; the kernel recomputes that breakpoint on the device, and NVIDIA's
`pow` lands one ULP away, so the sample takes the other branch and misses by
0.3 %. Two different NVIDIA cards produce the identical wrong value. Decide
where the breakpoint is computed (constant versus device `pow`) before
widening the tolerance.

**16. The host can be ready before the webview is listening.** `onState`
registers `listen()` asynchronously; `boot()` then reads `host_state` once. If
the engine comes up inside that window, the ready event is delivered to nobody
and the snapshot still says `starting`, so the canvas waits forever while the
filmstrip (which issues requests) works. `boot()` polls until the phase leaves
`starting`. A first run that works and a second that hangs is this race, not
the image or the sidecar.

**17. Tauri's `resource_dir()` is a `\\?\` path, and the engine joins with
`/`.** The bundled build passed `\\?\E:\...\host\engine` to the host; the
engine then asked for `.../minilab/index.json` with a forward slash, which an
extended-length path rejects, and reported `missing or invalid v2 print
catalog` for a file that exists. The Rust side strips the prefix before it
becomes an argument (`plain_path`). The dev path (`SPEKTRALAB_HOST_DIR`) has
no prefix, so this only appears in a packaged build.

**18. NSIS `installMode: both` ignores `/D` in a silent install.** The
MultiUser macro resets `$INSTDIR` for the mode it picks (Program Files, or
`%LOCALAPPDATA%\Programs`), so `setup.exe /S /D=E:\BromoilInstall` installs to
C: anyway. For a scripted deployment build the installer with
`"nsis": { "installMode": "perMachine" }` (or `currentUser`); per-machine
accepts `/D`. The shipped installer stays `both` so an interactive user can
choose; `npm run package:win-machine` builds the deployable variant.

**19. A YAML step name with a second colon breaks the whole workflow.**
`- name: Known: negative_hue ...` is parsed as a mapping inside a scalar; the
run fails with "error in your yaml syntax" and **no jobs are created**, so
the Actions API shows an empty job list and looks like a runner problem. The
annotation on the run page names the line; quote the name.

**20. LibRaw's HE decoder trades memory for a format; the pin matters.**
0.23.0-Snapshot202611 is the first LibRaw that decodes Nikon HE/HE*
(Z6-III/Z8/Z9/Zf). Its three passes need roughly 8 bytes per final pixel of
intermediate buffers (about 200 MB at 25 MP, 400 MB at 45 MP) and are freed
after unpack. The host builds LibRaw with `LIBRAW_NOTHREADS` (its internal
thread pool stays off) but with OpenMP for its tile loops, so unpack and AHD
do run in parallel (trap 21). 0.22.3 is a bugfix release with **no** HE
support, so a "downgrade to the newest release" breaks these files.

**21. OpenMP with MinGW needs a define and the driver flag; the CMake target
breaks self-containment.** LibRaw enables `LIBRAW_USE_OPENMP` on `_WIN32` only
for MSVC and Intel, so a MinGW build needs `-DLIBRAW_FORCE_OPENMP` (the option
adds it) or `_OPENMP` is ignored. `OpenMP::OpenMP_CXX` lists
`libgomp.dll.a` by absolute path on MinGW, and an explicitly named import
library defeats `-static`: the staged host then imports `libgomp-1.dll` and
fails to start without the MinGW runtime on PATH. Pass `${OpenMP_CXX_FLAGS}` as
compile and link options instead. On Linux the same target would add a
`libgomp.so.1` dependency; with `SPEKTRALAB_STATIC_RUNTIME` the build names
`libgomp.a` (from `-print-file-name`) so the host keeps needing only
glibc, libm and the Vulkan loader.

**22. A half-size session must be upgraded before anything prints.** The
desktop opens RAW with `decode.half_size` (LibRaw's binning, no AHD) so the
preview appears in about a third of the time; the host's `open` reply then has
half `width`/`height` and the file's own `source_width`/`source_height`. A
full render, export or redecode on that session must not silently produce half
pixels: `ensure_full_size()` re-decodes at native size and swaps in a new
engine session under the same id (main.cpp). Any new method that renders
`"full"` needs the same call, and `redecode` must keep the session's current
size instead of trusting the client's flag. `nativeSize` in the desktop follows
the render it receives, while `sourceSize` keeps the file's dimensions for the
title bar.

**24. Every edit door must record a history step with the NEXT state.** The
history stores the state *after* each step; `recordStep(kind, label, next)` is
called before the store is updated, and a new mutator that writes `sidecar`
directly is invisible to undo/redo. Controls name the step through
`noteEdit(label)` (PillMenu, Checkbox, NumberField, stocks), `beginGesture(label)`
/`endGesture()` (drags), or fall back to the changed key. Coalescing joins by
gesture or by the same changed key within 600ms; a drag without
`endGesture()` stays one step but the next click merges into it. `jumpTo`
restores a step and truncates the future on the next edit.

**25. A white-balance pick works on the negative, not the display.** The shader
value under the cursor includes the film and the grade, so `wb_pick` decodes the
file again with the session's settings, averages a 5x5 patch of the linear
ProPhoto frame, inverts `rgb_cam` to recover the post-WB camera response, and
solves the multipliers that neutralise it (`cam_xyz` -> xy -> Robertson). Picks
on a cut, pair or double session are refused because their frames no longer map
to the raw decode; a clipped or near-black spot is `decode_failed`, not a
temperature.

**26. Scene layers are engine state with a stamp, and a session swap loses
them.** The desktop rasterises each mask to a 16-bit coverage plane and sends
it with `scene_layers`; the render's wire must then name the returned stamp.
Masks live in the sidecar as `bromoilMasks` (the Mac's `masks` key stays
untouched), and one is re-sent whenever a decode or a full-size upgrade replaces
the engine session — the host keeps the last set for exactly that. A mask edit
is a history step like any other (the snapshot carries `masks`), and it costs a
film run, not a decode.

**27. A relinked photograph must land under a root that owns its new path.**
`catalog_relink` moves the row to the longest matching root, because the next
scan of the old root would otherwise mark it missing again. A file moved outside
every root needs that folder added as a root first; the catalog never invents
one, and `missing=0` alone does not make a row survive a scan.

**28. A stored layout value is a design unit, not a CSS pixel.** `leftWidth`,
`rightWidth` and `filmstripHeight` are 100 %-scale values; EditorWindow
multiplies them by `--ui-scale` before they reach the grid, and the Resizer
divides the pointer delta by the same scale. The library grid constants and
icons follow `useUiScale()` / `var(--ui-scale)`. A new fixed `px` width or icon
size will look undersized on a 4K/5K screen and break Auto.

**29. `setMinSize` is not free while a window is fullscreen.** The settings
store notifies on every change, including `leftTab`; applying the native minimum
size there moved a maximized/fullscreen window when a rail tab was clicked.
`uiScale.ts` now calls `setMinSize` only when the resolved scale itself changes.

**30. A superseded render is cancelled on the host, not waited out.** The host's worker runs requests in order; `render` accepts `progress_id` and the reader thread answers `cancel` immediately. `scheduler.ts` sends one for every live/full render, cancels a full render when an edit arrives and cancels the active render when the engine session closes or a white-balance decode is scheduled. A `cancelled` `HostCallError` is quiet, never `noteError`; cancelled live passes retry when the wanted generation moved. The live edge is viewport-aware (`adaptivePreviewEdge`, capped by Settings, changed only after a 180 ms resize settle) and tracked in `runtime.sentPreviewEdge`; a new path that changes `preview_long_edge` or resets the live tier must keep that field in sync, or the next render becomes stale/oversized. Any new long host request that can be superseded needs the same token; blocking `requestPrint` on a render from another session stalls a frame switch behind the old full render.

**31. The thumbnail cache is disposable and keyed by file identity.** `<app data>/Cache/Thumbs` entries hash the standardized path + size + mtime, so a modified file misses instead of showing a stale frame; `ThumbCache::load` removes a non-JPEG entry, and prune keeps the newest 1 000 once the directory passes 2 000. `thumbs.ts` bumps its generation on `reset()` so a folder switch drops in-flight results from the old folder. Do not put user data here; edits stay in sidecars.

**23. A collapsed rail still owns its grid cells.** `.editor` is five
columns (left, handle, canvas, handle, right); auto-placement assigns children
in order. Rendering nothing for a collapsed rail or its handle moves the canvas
into the zero-width column and the window looks blank. Always render the
placeholder `<div />` for the missing cells. The drag handles commit
`base + total delta` from the pointer-down width — committing the previewed
value plus the last delta double-counts, and the rail runs away.
