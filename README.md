<p align="center">
  <img src="desktop/src/assets/brand/bromoil-icon.svg" alt="Bromoil app icon" width="96" height="96">
</p>

<h1 align="center">Bromoil</h1>

<p align="center">
  A physically modelled film and print simulator for Windows and Linux.
</p>

<p align="center">
  <a href="README.zh-CN.md">简体中文</a> · <strong>English</strong>
</p>

<p align="center">
  <img alt="License: GPL-3.0-or-later" src="https://img.shields.io/badge/license-GPL--3.0--or--later-blue.svg">
  <img alt="Platforms: Windows and Linux x64" src="https://img.shields.io/badge/platform-Windows%20%7C%20Linux%20x64-lightgrey.svg">
  <img alt="Status: pre-release 0.1.0" src="https://img.shields.io/badge/status-pre--release%200.1.0-orange.svg">
</p>

Bromoil opens a RAW, TIFF, JPEG or PNG photograph, lets you choose a film stock and a photographic paper, and develops and prints it with spectral film and paper profiles, grain, halation, anti-halation layers, DIR couplers, enlargement filter packs and print curves. It exports 8-bit and 16-bit files with embedded colour profiles, plus `.cube` LUTs.

Bromoil is an unofficial, GPL-3.0-or-later fork of [SpektraLab](https://github.com/JamesQiu2005/SpektraLab), which in turn builds on [spektrafilm](https://github.com/andreavolpato/spektrafilm) by Andrea Volpato. The engine, the film and paper profiles, the print LUTs and the original desktop application are derived from SpektraLab. See [`NOTICE.md`](NOTICE.md), [`vendor/UPSTREAM.md`](vendor/UPSTREAM.md) and [`license/`](license/) for the full attribution and licence texts.

> The name is borrowed from the bromoil printing craft. Bromoil is a film and print simulator, not a bromoil printing tool.

## Contents

- [Features](#features)
- [Film and paper catalogue](#film-and-paper-catalogue)
- [Supported formats and platforms](#supported-formats-and-platforms)
- [Install and run](#install-and-run)
- [Quick start](#quick-start)
- [Architecture and repository layout](#architecture-and-repository-layout)
- [Performance and network shares](#performance-and-network-shares)
- [Local data and privacy](#local-data-and-privacy)
- [Development and testing](#development-and-testing)
- [Current limitations](#current-limitations)
- [Troubleshooting](#troubleshooting)
- [Contributing and upstream policy](#contributing-and-upstream-policy)
- [Documentation map](#documentation-map)
- [Licence and credits](#licence-and-credits)

## Features

### Darkroom: develop and print

- **Non-destructive workflow.** Every photograph opens as the camera original first; no film filter is applied until you choose one. Edits are stored in a JSON sidecar in the application's data directory, never beside the photograph.
- **Film and paper selection.** 28 profile files cover still and motion-picture films and papers. Choose a film, a paper, film format, scanner or film effects, and the enlarger's filter pack. Slide films are handled as direct positive scans; black-and-white stocks pair with matching papers.
- **Physically modelled look.** Film grain, halation, anti-halation layers, diffusion, light leaks, DIR couplers, highlight boost, paper response and print curves are computed by the C++20 Vulkan render engine, not from a single generic LUT.
- **Tonal and colour controls.** Exposure, contrast, brightness, saturation, highlights, shadows, black and white points; five-channel curves; colour balance for shadows/midtones/highlights plus luminance; an eight-band HSL mixer; scanner settings; camera white balance and temperature/tint controls at RAW decode.
- **White-balance picker.** Click a neutral point on the picture and the host solves the camera Temperature/Tint for that spot (RAW and compatible16 only).
- **Geometry and retouching.** Crop with aspect ratios and guides, straighten by slider or by drawing a line, rotate/flip, fit or 100 % zoom, pan, linear and radial local-adjustment masks, before/after split, Space-held original view, clipping warnings and a pixel readout under the pointer.
- **Surfaces and feedback.** The canvas, navigator, histogram and export proof show the same geometry and print output. A visible-progress card reports slow renders; hovered controls show their values; the status bar shows the engine line.
- **History, presets and clipboard.** Named history steps with jump/clear, real Undo/Redo buttons in the History panel plus `Ctrl+Z` / `Ctrl+Shift+Z`, saved presets, and copy/paste/sync settings between frames or picked frames.
- **Localised interface and shortcuts.** English and Simplified Chinese UI, a discoverable shortcut reference (`?` or `F1`), and a `Ctrl`-based shortcut map documented in the app.

### Library: organise a catalogue

- SQLite catalogue for roots, photographs, thumbnails, marks and collections.
- Recursive folder scanning with progress and EXIF enrichment (camera, lens, ISO, shutter, aperture, focal length, capture date).
- Virtualised grid with search, camera/lens/date/rating/flag filters, sort modes, star ratings, pick/reject flags and collections.
- Missing-photo view with relink or remove actions; recent folders; on-disk catalogue thumbnails.
- On Windows and Linux the Library catalog lives in the app data directory; edits remain in sidecars so the catalogue can be rebuilt without losing looks.

### Export

Built-in recipes and custom recipes cover:

| Recipe | Format | Depth | Colour space |
|---|---|---|---|
| JPEG · Display P3 | JPEG | 8-bit | Display P3 |
| TIFF · ProPhoto | TIFF | 16-bit | ProPhoto RGB |
| TIFF linear · ProPhoto | linear TIFF | 16-bit | ProPhoto RGB |
| DNG linear · ProPhoto | DNG | 16-bit | ProPhoto RGB |
| PNG · sRGB | PNG | 8-bit | sRGB |
| Digital Intermediate | Cineon-style DI | 16-bit | Display P3* |

\* The Digital Intermediate recipe is present in the UI but the current Linux/Windows Vulkan engine refuses Cineon DI output. It is listed here for completeness; see [Current limitations](#current-limitations).

- Export recipes configure format, bit depth, colour space, JPEG quality, long-edge resize, output folder/subfolder, filename tokens (`originalName`, `filmStock`, `printStock`, `date`) and existing-file policy (`addSuffix`, `overwrite`, `skip`).
- Batch export processes the picked frames or the open frame, keeps the frame's rendered state, shows per-frame progress/results and stops cleanly between frames.
- Print LUT export produces `.cube` files for the selected print stock.
- The export proof in the page is the canvas's output view; file writing runs through the host's export API with embedded ICC profiles.

### Performance and reliability

- **Worker WebGL surface.** The canvas runs `OffscreenCanvas` WebGL2 in a module worker when the WebView supports it, keeping texture/tile uploads, draws, readbacks and pixel sampling off the UI thread. Unsupported WebViews fall back to the main-thread renderer.
- **Native-resolution tiles.** Full renders stay in the host; only the 1K source cells visible in the current viewport are delivered to the canvas as an array texture, so a 45 MP edit never sends the whole frame through IPC.
- **Adaptive interactive preview.** Interactive edits render at a capped preview edge and step down quickly when a frame is slow; the settled preview refines after interaction quiet. The full-resolution pass waits for UI quiet, yields on user activity and can be cancelled through the host progress id.
- **In-memory source cache.** The host keeps a bounded memory LRU of selected source files; full-size refine, white-balance redecode and reopen of recently viewed frames decode from memory instead of reading the network share again.
- **Network-share aware.** Tauri file commands run off the UI thread, folder listings pass exact file stamps to local thumbnail/sidecar caches, filmstrip thumbnail fetches yield to interactive opens, and legacy neighbour-sidecar probes are skipped on UNC and mapped network drives where appropriate.

### Interface and motion

- Safelight design system: one amber signal colour for state, neutral chrome around the photograph, token-only colours, 32 px hit areas, 14 px card radii and a light-motion contract with reduced-motion support.
- High-rate pointer, slider, resize and scroll updates are coalesced to one update per display frame; rails and the filmstrip settle to new sizes after drags.
- Frameless in-app window chrome with an in-app Bromoil menu, drag region and custom window controls.

## Film and paper catalogue

`assets/StockCatalog.json` contains **34 stock entries**: **25 film stocks** (including Portra 800 Push 1/2 variants) and **9 photographic papers**. They include 27 still-photography and 7 motion-picture entries; 4 film stocks are positive/slide stocks. The 28 profile files under [`engine/resources/profiles/`](engine/resources/profiles/) provide the underlying spectral film and paper data.

<table>
  <tr>
    <td align="center"><img src="assets/FilmCovers/kodak_portra_400.jpg" alt="Kodak Portra 400" width="140"><br><sub>Kodak Portra 400</sub></td>
    <td align="center"><img src="assets/FilmCovers/kodak_gold_200.jpg" alt="Kodak Gold 200" width="140"><br><sub>Kodak Gold 200</sub></td>
    <td align="center"><img src="assets/FilmCovers/fujifilm_velvia_100.jpg" alt="Fujifilm Velvia 100" width="140"><br><sub>Fujifilm Velvia 100</sub></td>
    <td align="center"><img src="assets/FilmCovers/fujifilm_provia_100f.jpg" alt="Fujifilm Provia 100F" width="140"><br><sub>Fujifilm Provia 100F</sub></td>
  </tr>
</table>

Selected stock highlights:

- **Colour negative films:** Kodak Portra 160 / 400 / 800 (including push variants), Gold 200, Ektar 100, Ultramax 400, Fujifilm Pro 400H, C200, X-Tra 400, CineStill 800T, Kodak Vision3 50D / 250D / 200T / 500T.
- **Colour reversal films:** Fujifilm Provia 100F, Velvia 100, Kodak Ektachrome 100, Kodachrome 64.
- **Black-and-white films:** Ilford HP5 Plus 400, Fujifilm Neopan 100 Acros II, Kodak T-Max 100, Kodak Tri-X 400.
- **Papers:** Fujifilm Crystal Archive Type II, Ilford Multigrade IV RC, Kodak Ektacolor Edge, Kodak Vision 2383, Kodak Vision Premier 2393, Kodak Professional Portra Endura, Supra Endura, Ultra Endura and Endura Premier.

All covers are in [`assets/FilmCovers/`](assets/FilmCovers/). The full stock list with formats and pairings is in [`assets/StockCatalog.json`](assets/StockCatalog.json).

## Supported formats and platforms

### Input files

- **RAW camera files** decoded through the bundled LibRaw 0.23.0 snapshot: Nikon NEF/NRW, Canon CR2/CR3/CRW, Sony ARW, Fujifilm RAF, DNG, Olympus ORF, Panasonic RW2, Pentax PEF, Samsung SRW, Phase One IIQ, Sigma X3F and other LibRaw-supported formats. The file picker/folder filter list is in [`desktop/src-tauri/src/files.rs`](desktop/src-tauri/src/files.rs).
- **Raster images:** TIFF/TIF (8/16-bit integer and 32-bit float; RGB or grey; uncompressed, LZW, Deflate, PackBits; strips or tiles), JPEG and PNG. ICC profiles embedded in TIFF/JPEG/PNG are honoured for matrix/TRC profiles; untagged 8-bit files assume sRGB, untagged 16-bit/float TIFF assumes linear ProPhoto RGB.
- **Not supported as input:** BigTIFF, CMYK or LUT-based ICC profiles (fall back to sRGB with a warning), and formats outside the RAW list that LibRaw cannot decode.

### Output files

Host export formats: `tiff16`, `tiff16_linear`, `tiff8`, `jpeg`, `png`, `dng16`, plus `export_cube` for `.cube` LUTs. See [Export](#export) for the built-in recipes.

### Platforms and hardware

| Platform | Status and requirements |
|---|---|
| **Windows 10 22H2 / Windows 11, x64** | Primary packaged target. Tauri 2 app with WebView2 (the NSIS installer can bootstrap WebView2 if missing) and a Vulkan-capable GPU/driver. The current package is an unsigned pre-release. |
| **Ubuntu 24.04 x64** | Supported build target. Requires a Vulkan loader/driver; `mesa-vulkan-drivers` provides lavapipe for CPU validation. WebKitGTK 4.1 is needed for the window. |
| **Rocky Linux 10 x64** | Supported build target; `webkit2gtk4.1` comes from EPEL, and static libstdc++ comes from `libstdc++-static`. |
| **macOS** | Not packaged by this repository. The upstream macOS app is not vendored here; see `vendor/UPSTREAM.md`. |

- The canvas is **sRGB 8-bit** in this version; display-profile awareness is not implemented, so wide-gamut monitors see sRGB on the canvas. Exports can still target Display P3 or ProPhoto RGB with 16-bit TIFF/DNG.
- The host enumerates physical Vulkan devices and picks one by type/memory. On multi-GPU machines select a card in **Settings → Rendering → Graphics card** (or pass `--device <index>` to `spektralab-host`, or set `SPEKTRALAB_VULKAN_DEVICE=<n>`).
- Lavapipe is supported as a compatibility/CPU device for tests, not as a performance baseline. Real-GPU validation notes live in [`engine/PORT_COVERAGE.md`](engine/PORT_COVERAGE.md) and [`docs/REGRESSION.md`](docs/REGRESSION.md).

## Install and run

### Windows installer

Release builds are produced with NSIS via Tauri. The script refuses to build without a staged Windows host (`build/host-win-x64/spektralab-host.exe` and `engine/` resources).

```powershell
# 1. Build/stage the Windows host (from WSL Ubuntu 24.04 or see engine/WINDOWS.md)
#    bash engine/build-windows-cross.sh --no-deps

# 2. From desktop/ on Windows with MSVC Rust + Node.js:
cd desktop
npm ci
npm run package:win
# per-machine installer variant:
npm run package:win-machine
```

Output:

- `desktop/release/windows/Bromoil_0.1.0_x64-setup.exe` (per-user/per-machine; English and Simplified Chinese installer UI)
- `desktop/release/windows-machine/Bromoil_0.1.0_x64-setup.exe` (per-machine variant)

If WebView2 is missing on the target machine, the installer uses the WebView2 bootstrapper and may need network access during installation. The pre-release installer is not code-signed, so Windows SmartScreen may show a warning.

### Linux packages

```bash
# Build and stage the Linux host first
engine/build-linux.sh

cd desktop
npm ci
npm run package:linux
```

Outputs land in `desktop/release/linux/` (`.deb` and AppImage). Install the Debian package with `sudo apt install ./desktop/release/linux/*.deb`, or run the AppImage after `chmod +x`.

### From source: engine host

The host is the process the desktop app talks to over [`desktop/HOST-PROTOCOL.md`](desktop/HOST-PROTOCOL.md).

**Linux (Ubuntu 24.04):**

```bash
sudo apt install build-essential cmake ninja-build glslang-tools libvulkan1 mesa-vulkan-drivers python3
engine/build-linux.sh --test
```

This fetches the pinned dependencies into gitignored `build/deps` (LibRaw 0.23.0 snapshot and Vulkan-Headers), builds the Vulkan engine and `spektralab-host`, stages `build/host-linux-x64/`, and with `--test` runs CTest plus the host smoke test.

**Windows host:**

- Cross-build from WSL Ubuntu 24.04: `bash engine/build-windows-cross.sh` (or `--no-deps` when `build/deps` is already populated; `--test` runs smoke under Wine/Xvfb). Stages `build/host-win-x64/`.
- Native MinGW/CMake build and validation details: [`engine/WINDOWS.md`](engine/WINDOWS.md). Windows cross/native layout details: [`engine/LINUX_WINDOWS.md`](engine/LINUX_WINDOWS.md).

### From source: desktop frontend and dev runs

Requirements for the desktop: Node.js 22 or newer (Node 24 tested), npm, Rust stable (MSVC toolchain on Windows), and the Tauri CLI installed by `npm ci`.

```bash
cd desktop
npm ci

# Tauri app with a staged host (Unix):
SPEKTRALAB_HOST_DIR=../build/host-linux-x64 npm run dev

# Windows PowerShell:
$env:SPEKTRALAB_HOST_DIR="..\build\host-win-x64"; npm run dev

# Frontend-only browser harness against the TypeScript mock host:
npm run dev:web

# Mock-host Tauri dev (Unix shell syntax):
npm run dev:mock
```

`SPEKTRALAB_HOST_DIR` tells the Tauri shell where a staged host directory is; without it the app looks beside the executable for `host-linux-x64`/`host-win-x64`. `npm run dev:web` runs Vite alone and is for UI/layout work and Playwright tests, not a release candidate.

## Quick start

1. Launch Bromoil and open a folder with **Open Folder** (`Ctrl+O`) or open individual photographs with **Open Photographs** (`Ctrl+Shift+O`).
2. In **Library**, add a folder as a root if you want a persistent catalogue; scanning and EXIF enrichment run in the background.
3. In **Darkroom**, a newly opened photograph is shown as the camera original. Pick a film in the **Film** tab, then a paper in the **Print** tab. The canvas first shows a fast preview; the full-resolution print refines after edits settle.
4. Use the right rail for camera white balance, exposure, curves, colour balance, HSL and scanner/film-format settings; use the Scene tab for crop, straighten, rotate/flip and enlarger settings; use the Masks tab for local linear/radial adjustments.
5. Use **History** to step back/forward through edits, **Clipboard** (`Ctrl+Shift+C` / `Ctrl+Shift+V`) to copy settings, and **Presets** to save and reuse looks.
6. Open **Export** (`Ctrl+E`) to choose a recipe, folder and naming options, then export the open frame or a batch of picked frames.

## Architecture and repository layout

```text
Bromoil/
├── engine/                 C++20 film/print engine, Vulkan kernels, LibRaw helper, host, resources, tests
│   ├── host/               spektralab-host process and HOST-PROTOCOL implementation
│   ├── src/                core, io, pipeline and Vulkan GPU backend
│   ├── resources/          profiles, print LUTs, cam16 data, minilab tables, sRGB.icc
│   └── tests/              CTest targets and host_smoke.py
├── desktop/                Tauri 2 + TypeScript editor and native shell
│   ├── src/                React interface, state/session, canvas worker, platform adapters
│   ├── src-tauri/          Rust Tauri backend: host supervisor, file/sidecar/thumb/catalog commands
│   ├── mock-host/          TypeScript mock host for UI/dev/test
│   ├── tests/e2e/          Playwright tests
│   └── scripts/            asset copy, icon generation, localisation extraction, packaging
├── assets/                 stock catalogue, film covers, brand licence texts
├── docs/                   Safelight design system, regression/engine/hardening notes
├── tools/                  dependency checks, regression baselines, G0 gates
├── vendor/UPSTREAM.md      pinned upstream commit and every local vendored change
├── license/, NOTICE.md     GPL-3.0-or-later and third-party notices
├── PLAN.md                 scope, milestones, gates and risks (Chinese)
└── samples/                a sample NEF and synthetic test image
```

### How a render flows

1. `desktop/` asks `spektralab-host` to `open` a photograph with decode options. The host decodes RAW half-size for the interactive preview (LibRaw `half_size`), or raster images, and creates an engine session.
2. The session sends parameter/layer changes to the C++ engine. Renders at `live`/`preview`/`full` tiers run the Vulkan film-and-print pipeline; the host applies the output transform to the requested display space and returns sRGB RGBA8 pixels (or keeps a full render as tiles).
3. The canvas worker uploads textures/tiles and draws with a single WebGL2 pass; full-resolution native detail arrives as 1K tiles for visible cells. Exports request full-resolution rendering and write files through the host's export API.
4. Library data, settings, sidecars and thumbnails stay local in the app data directory.

See [`desktop/HOST-PROTOCOL.md`](desktop/HOST-PROTOCOL.md) for the complete host protocol and [`docs/DESIGN-SAFELIGHT.md`](docs/DESIGN-SAFELIGHT.md) for the interface design contract.

## Performance and network shares

Recent performance work targets smooth editing on large RAW files and slow network shares:

- **UI and scheduling:** high-rate input is coalesced per animation frame; render generations are superseded rather than flashed; engine progress events are coalesced and isolated from the canvas; a perf trace (`window.__spk.perf` and the Diagnostics `trace=` line) records frame gaps, long tasks, IPC/upload/output spans and a recent event trail.
- **Canvas:** same-size preview uploads reuse GPU textures via `texSubImage2D`; mipmap generation is off the interactive hot path; pixel sampling uses a PBO + fence instead of blocking reads; output/histogram readbacks wait for interaction and render quiet; full renders use visible-cell tile delivery.
- **Worker rendering:** `desktop/src/features/develop/canvas/renderWorker.ts` owns the WebGL2 context, uploads, draws and readbacks in a worker when `OffscreenCanvas` is available. Set `localStorage['bromoil.renderWorker'] = 'off'` to force the main-thread fallback for comparison.
- **Full refinement:** full-resolution passes render at below-normal priority with a halved output-transform pool and brief yields, start after 650 ms of UI quiet (no drag/click/wheel/scroll/key, no gesture/overlay, visible window), cancel through `progress_id` on new input and resume after quiet.
- **Network shares (SMB):** Tauri file commands are async blocking tasks; `list_images` emits an exact `mtime_ns` stamp used for local thumbnail/sidecar cache keys so remote photos are not re-stat'ed; sidecar lookups use the local keyed store without probing legacy neighbour files on UNC/mapped drives; selected-frame preview and open share one sequential host read; filmstrip thumbnail fetches are background-queued behind interactive requests. The host keeps a bounded 256 MB in-memory source LRU and decodes RAW via LibRaw `open_buffer` for reopen/redecode/full upgrades. **No copy of remote originals is written to local disk**; a frame is read once from the share per session, so the first open after restarting the app still needs one network read.

## Local data and privacy

All data stays on the local machine; Bromoil does not require an account or phone home.

| Data | Location (Tauri app data directory) |
|---|---|
| Edit sidecars | `Sidecars/<filename>-<sha256(path)[:16]>.spektra.json` (never written beside photographs) |
| Filmstrip thumbnail cache | `Cache/Thumbs/` (JPEG-checked, bounded prune) |
| Library catalogue | `Catalog/catalog.sqlite` and `Catalog/Thumbs/` |
| Logs | OS log directory via Tauri log plugin, rotating 4 MB × 5 files |
| Settings/presets | Local WebView storage (`localStorage`) and app data documents |

Use **Settings → Diagnostics** to copy a diagnostic report (versions, GPU/backend info, unsupported features, compatibility flags, performance trace, notes). It includes no path-bearing image contents; logs and cached previews can be revealed from the same dialog.

## Development and testing

| Command | What it checks |
|---|---|
| `cd desktop && npm run check` | Audit, TypeScript, ESLint and Vitest (`npm run audit`, `typecheck`, `lint`, `test`) |
| `cd desktop && npm run test:e2e` | Playwright end-to-end tests against the in-page mock host |
| `cd desktop/src-tauri && cargo test --lib` | Rust Tauri commands, framing, catalog and file-sidecar tests |
| `engine/build-linux.sh --test` | Engine build, CTest, staged Linux host and `host_smoke.py` |
| `python3 engine/tests/host_smoke.py --host build/host-linux-x64/spektralab-host --resources build/host-linux-x64/engine` | Host protocol smoke tests (render, tiles, progress/cancel, export, EXIF, Unicode paths, cache/background checks) |
| `python3 tools/regress.py --host ... --resources ... --expect f8b18883eccf055f` | Deterministic Linux regression baseline (see [`docs/REGRESSION.md`](docs/REGRESSION.md)) |
| `cd desktop && npm run package:win` / `package:linux` | NSIS Windows installer / `.deb` + AppImage packaging (requires staged host) |

CI (`.github/workflows/ci.yml`) runs Linux engine build + CTest + host smoke + regression baseline, Windows host cross-build, and frontend `npm run check`. Camera RAW files are never committed; `samples/` contains a sample NEF and a synthetic gradient image.

## Current limitations

Bromoil is a **pre-release 0.1.0**. Known gaps in this Linux/Windows Vulkan build:

- The engine currently refuses five upstream features, and the UI renders their controls disabled with the engine's reason: **contrast mask**, **scene latitude mapping**, **Cineon Digital Intermediate output**, **film edge/overscan**, and **date back**. The half-frame pair is also not supported in this version. See [`desktop/PARITY.md`](desktop/PARITY.md) and [`engine/PORT_COVERAGE.md`](engine/PORT_COVERAGE.md).
- **Lens correction at decode** is unsupported (LibRaw has no lens profiles; `lens_correction` is refused by the host).
- **Display colour management:** the canvas is sRGB 8-bit only; monitor ICC profiles and wide-gamut soft proofing are not implemented.
- **No macOS package** in this repository; only Linux and Windows targets are built and packaged here. The upstream macOS app is not vendored.
- **No code signing or notarisation** is configured for the generated Windows/Linux installers; expect SmartScreen or similar warnings on unsigned builds.
- **Network shares:** only in-memory source caching is used; no local disk copy of remote originals is made. A first read of a frame from an SMB share reads the file once; legacy neighbour sidecar migration is intentionally skipped on UNC/mapped network drives.
- **Verification hardware:** GPU-specific baselines and performance notes live in [`docs/REGRESSION.md`](docs/REGRESSION.md); lavapipe is only a compatibility device. Real-GPU validation should be repeated on the target machine.

## Troubleshooting

- **Engine Host not found / app stays on "Waiting for the engine".** Build and stage the host (`engine/build-linux.sh` or `engine/build-windows-cross.sh`), then set `SPEKTRALAB_HOST_DIR` for development or reinstall the packaged app. Packaging scripts refuse to build without a staged host.
- **Vulkan startup or wrong GPU.** Install/update the GPU vendor's Vulkan driver. On Linux, `mesa-vulkan-drivers` provides lavapipe for CPU operation. Select the intended device in **Settings → Rendering → Graphics card**, pass `--device <index>` to `spektralab-host`, or set `SPEKTRALAB_VULKAN_DEVICE=<n>`; the engine's device order can differ from `vulkaninfo`.
- **Linux window does not start / `webkit2gtk4.1` missing.** On Ubuntu install WebKitGTK 4.1 runtime/dev packages; on Rocky Linux 10 enable EPEL first (`dnf install epel-release`, then `webkit2gtk4.1`). If linking fails with `cannot find -lstdc++`, install `libstdc++-static` on Rocky/RHEL.
- **Windows installer cannot fetch WebView2.** The bootstrapper needs internet access if WebView2 is not already installed; install the Evergreen WebView2 Runtime manually or run the installer on a connected machine.
- **Photos on SMB/network shares open slowly the first time.** The current design keeps originals on the share and uses a bounded memory cache; the first open after launch reads the selected file once. Repeat opens in the same session reuse the cached bytes; filmstrip thumbnails are cached locally after their first fetch.
- **Need diagnostics.** Open **Settings → Diagnostics** and copy the report; it includes versions, backend/GPU capabilities, unsupported features and the performance trace trail. Logs are under the OS log directory; sidecar/cache folders can be revealed from the same dialog.
- **Shortcut or gesture not working.** Press `?` or `F1` for the shortcut list; single-key shortcuts are disabled while typing in a text field (by design). See `desktop/src/app/keys.ts` and `ShortcutsDialog.tsx`.

## Contributing and upstream policy

- `engine/`, `desktop/` and `license/` are vendored from SpektraLab at the commit recorded in [`vendor/UPSTREAM.md`](vendor/UPSTREAM.md). This repository follows a **one-way fork** policy: upstream updates are read and ported by hand, not merged wholesale.
- Every local change to a vendored file must be recorded in [`vendor/UPSTREAM.md`](vendor/UPSTREAM.md) with its paths and rationale.
- Read [`docs/AGENTS.md`](docs/AGENTS.md) before changing the engine or interface; it records conventions and traps (sidecar suffix, catalog paths, colours/tokens, i18n, GPU selection, host readiness race, packaging checks and more).
- Keep the UI consistent with [`docs/DESIGN-SAFELIGHT.md`](docs/DESIGN-SAFELIGHT.md), preserve the Mac-compatible sidecar shape unless a deliberate migration is planned, and add or update tests for every behaviour change.
- Before sending a change run `cd desktop && npm run check && npm run test:e2e`, `cd desktop/src-tauri && cargo test --lib`, and where relevant rebuild the host and run `engine/tests/host_smoke.py` (Linux and/or Windows via Wine/cross build). Update the relevant doc in `docs/` and `vendor/UPSTREAM.md` when behaviour changes.

## Documentation map

| Document | Purpose |
|---|---|
| [`docs/DESIGN-SAFELIGHT.md`](docs/DESIGN-SAFELIGHT.md) | Current Safelight UI design system, tokens, components, motion and behaviour contract |
| [`desktop/HOST-PROTOCOL.md`](desktop/HOST-PROTOCOL.md) | Framed JSON + binary protocol between desktop and `spektralab-host` |
| [`desktop/PARITY.md`](desktop/PARITY.md) | What of the upstream macOS app is ported, partial, stubbed or skipped |
| [`desktop/NOTES.md`](desktop/NOTES.md) | Running developer log and implementation notes |
| [`engine/LINUX_WINDOWS.md`](engine/LINUX_WINDOWS.md) | Engine build, cross-compile, test and host invocation on Linux/Windows |
| [`engine/WINDOWS.md`](engine/WINDOWS.md) | Native Windows MinGW/CMake build and validation gates |
| [`engine/PORT_COVERAGE.md`](engine/PORT_COVERAGE.md) | API/kernel coverage on Vulkan vs Metal and verified failures/limits |
| [`docs/REGRESSION.md`](docs/REGRESSION.md) | Deterministic render baseline and how to update it |
| [`docs/ENGINE-MEMORY.md`](docs/ENGINE-MEMORY.md), [`docs/HARDENING-2026-12-17.md`](docs/HARDENING-2026-12-17.md), [`docs/EXTENSIONS-2026-12-18.md`](docs/EXTENSIONS-2026-12-18.md) | Engine memory, hardening and feature-extension notes |
| [`vendor/UPSTREAM.md`](vendor/UPSTREAM.md) | Pinned upstream commit, one-way fork policy, every local vendored change |
| [`PLAN.md`](PLAN.md), [`DESIGN.md`](DESIGN.md) | Historical v1 scope plan and superseded design contract kept for history |
| [`NOTICE.md`](NOTICE.md), [`license/`](license/) | Attribution chain and full licence texts |

## Licence and credits

Bromoil is licensed under **GPL-3.0-or-later**. Film and paper profiles and print LUTs are **CC BY-SA 4.0**; LibRaw is LGPL-2.1 (built and linked as a separate helper process); Tauri, React, Radix UI, d3-zoom, i18next, zustand and other dependencies retain their own licences. The wordmark and icon use outlines derived from Yellowtail (Apache-2.0) and Kaushan Script (SIL OFL 1.1); their notices are included and shipped with the app.

Attribution chain: `andreavolpato/spektrafilm` → `JamesQiu2005/SpektraLab` → **Bromoil**. Bromoil is not affiliated with or endorsed by SpektraLab, spektrafilm, bromoil.com, or any film or paper manufacturer. See [`NOTICE.md`](NOTICE.md) and [`license/`](license/) for complete notices and licence files.
