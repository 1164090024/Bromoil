# Vendored upstream

| | |
|---|---|
| repository | https://github.com/JamesQiu2005/SpektraLab |
| commit | `cb4a6ef8c8041dfd54b3993c35f37f46c991ca22` |
| commit date | 2026-12-10 |
| commit subject | merge: the 2.4.3 release (spektralab-v2.4.3) into main |
| vendored | `engine/`, `desktop/`, `license/` |
| not vendored | `app/`, `modern_UI/` (macOS SwiftUI), `windows_UI/` (older Qt frontend), `vendor/`, `screenshots/`, root docs |

The upstream tree was fetched with a partial, sparse clone and copied here
verbatim except for line endings (`.gitattributes` normalises to LF) and the
local changes listed below.

## Local changes to vendored files

Every entry is a deliberate local change. Since the 2026-12-14 decision below
the tree is a one-way fork, so these no longer have to stay mergeable.

| path | change | why |
|---|---|---|
| `desktop/package.json` | name, product name, description, author, homepage, version | Bromoil identity |
| `desktop/src-tauri/tauri.conf.json` | product name, identifier, window title, publisher, homepage, start-menu folder | Bromoil identity |
| `desktop/src-tauri/Cargo.toml` | package name, library name, description, authors, default run | Bromoil identity |
| `desktop/src-tauri/src/main.rs` | `bromoil_lib::run()` | follows the library rename |
| `engine/stage-host.sh` | reads the profile licences from `license/` and names the GPL text after Bromoil | upstream keeps those two files inside `modern_UI/`, which is not vendored |
| `engine/build-linux.sh`, `build-windows-cross.sh`, `setup-deps.sh` | invoke their helper scripts with `bash` | a Windows checkout, a zip or a bundle loses the executable bit, and `"$here/stage-host.sh"` then fails with "permission denied" |
| `desktop/scripts/copy-assets.mjs` | reads `assets/` instead of `modern_UI/.../Resources` | the macOS tree is not vendored |
| `assets/` | stock catalogue, film covers and licence texts copied from upstream's bundle | the window reads them before Vite runs |
| `desktop/src/state/session.ts` | `boot()` polls `host_state` until it leaves `starting` | the ready event can fire before `listen()` is live |
| `desktop/src-tauri/src/host.rs` | `plain_path` strips the `\\?\` prefix from `resource_dir()`; error message says Bromoil | the engine joins resource names with `/`, which an extended-length path rejects |
| `engine/host/devices.{hpp,cpp}`, `engine/host/main.cpp`, `engine/host/CMakeLists.txt` | new `devices` host method: enumerate physical Vulkan devices with volk, same order as the engine | the settings dialog needs a list to pin a render device |
| `engine/tests/host_smoke.py` | checks `devices` after `memory_report` | the method is part of the protocol |
| `desktop/src-tauri/src/{host,lib}.rs` | `host_restart(device)` and `--device` on the spawned host | pin a GPU without an environment variable |
| `desktop/src/state/settings.ts`, `desktop/src/host/*.ts`, `desktop/src/windows/Dialogs.tsx`, `desktop/src/state/session.ts` | the Graphics card setting, applied at boot | multi-GPU machines can pick a compute card |
| `desktop/scripts/package.mjs`, `desktop/package.json` | `win-machine` target: the same build with a per-machine NSIS installer | `both` ignores `/D` when silent (`npm run package:win-machine`) |
| `engine/setup-libraw.{sh,ps1}`, `engine/cmake/LibRaw.cmake`, `engine/src/io/raw_decoder.cpp`, `engine/stage-host.sh` | pin LibRaw 0.23.0-Snapshot202611 and drop the HE refusal | 0.22.2/0.22.3 cannot decode Nikon HE/HE\*; the snapshot can |
| `engine/cmake/LibRaw.cmake`, `engine/CMakeLists.txt` | `SPEKTRALAB_LIBRAW_OPENMP` (default ON): LibRaw's Nikon HE unpack and AHD tile loops on OpenMP; static libgomp | 3.3× faster RAW decode, identical pixels; no new runtime DLL/SO |
| `engine/host/main.cpp`, `engine/host/image_io.*`, `engine/src/io/raw_decoder.*`, `desktop/src/shared/whiteBalance.ts`, `desktop/src/state/session.ts` | interactive RAW sessions open on LibRaw's `half_size` output; `render` full, `export_image`, `export_di` and `redecode` upgrade the session to native pixels first | first paint is about 3× faster; prints still come from full pixels |
| `DESIGN.md`, `desktop/src/styles/theme.css`, `desktop/src/windows/{EditorWindow,Filmstrip,Resizer,Dialogs,TopBar}.tsx`, `desktop/src/panels/{LeftRail,RightRail,MasksPanel,HistoryPanel}.tsx`, `desktop/src/controls/{controls,icons}.tsx`, `desktop/src/canvas/Canvas.tsx`, `desktop/src/library/LibraryPage.tsx`, `desktop/src/state/{settings,uiScale}.ts`, `desktop/src/main.tsx`, `desktop/src-tauri/tauri.conf.json` | Linear-derived design tokens, a restrained motion system, and resolution adaptation: Auto UI scale from the physical monitor width, design-unit rails/filmstrip, scaled chrome/icons/library/dialogs, maximized first run, and `prefers-reduced-motion` | one accent for state only, neutral chrome around the photograph; the UI stays physically consistent on 4K/5K without scaling the picture |
| `desktop/src/windows/EditorWindow.tsx`, `Resizer.tsx`, `StatusBar.tsx`, `TopBar.tsx`, `desktop/src/panels/LeftRail.tsx`, `desktop/src/state/settings.ts` | resizable rails and filmstrip, a status bar, grouped top bar, Darkroom tabs, Space reset on focus loss | mature workspace shell instead of one fixed column |
| `desktop/src/state/session.ts`, `presets.ts`, `desktop/src/panels/PresetsPanel.tsx`, `HistoryPanel.tsx`, `desktop/src/controls/controls.tsx`, `desktop/src/canvas/Canvas.tsx` | labelled history steps with jump/clear, named presets in `ui2.presets`, control labels in the history, selectable crop guide | the editing loop a mature editor needs: step back, reuse a look, choose a crop guide |
| `engine/host/{white_balance,image_io,main}.cpp`, `desktop/src/canvas/{Canvas,glRenderer}.ts`, `desktop/src/windows/{TopBar,StatusBar,keys}.tsx`, `desktop/src/panels/RightRail.tsx` | clipping warnings, a displayed-pixel readout, and the `wb_pick` white-balance picker (host-side camera-matrix solve) | the three retouching tools that were missing |
| `desktop/src/shared/library.ts`, `desktop/src/windows/{StatusBar,Filmstrip,keys}.tsx`, `desktop/src/export/ExportPage.tsx` | stars, flags and the filtered/sorted filmstrip; the export queue shows per-frame results and a progress bar | a library pass over the folder; batch export keeps its queue visible |
| `desktop/src/shared/masks.ts`, `desktop/src/panels/MasksPanel.tsx`, `desktop/src/canvas/Canvas.tsx`, `desktop/src/state/session.ts`, `engine/host/main.cpp` | linear/radial local-adjustment masks as RFC-052 scene layers (`bromoilMasks` in the sidecar), with canvas handles; the host re-applies the set across session swaps | local exposure without the Mac engine |
| `desktop/src-tauri/src/catalog.rs`, `desktop/src-tauri/src/lib.rs`, `desktop/src/library/{LibraryPage,catalogThumbs}.tsx`, `desktop/src/platform/*`, `desktop/src/state/{settings,session}.ts`, `desktop/src/shared/library.ts`, `desktop/src/styles/theme.css` | a SQLite catalog (roots, photos, marks, collections), recursive scan with progress and EXIF, on-disk thumbnails, a missing-photo view with relink/remove, recent folders, camera/lens/date filters, and the Library module with a virtualised, paged grid | a real catalog instead of one folder at a time |
| desktop strings (`session.ts`, `menus.ts`, `Dialogs.tsx`, `ExportPage.tsx`, `recipes.ts`, `lib.rs`, `host.rs`, i18n, `index.html`) | product name Bromoil; engine attribution kept | branding |
| `license/` | adds `Profiles-and-LUTs-*.txt` copied from upstream's bundle resources | staging and the About dialog need them |
| `DESIGN.md`, `desktop/src/{app,design,motion}/**`, `desktop/src/state/session/**`, `desktop/src/styles/*.css`, `desktop/src/{windows,panels,controls,canvas,library,export}/**`, `desktop/src/main.tsx` | the motion system (one token source mirrored into CSS, reusable primitives, three reduced-motion layers) and the frontend-framework split (`App`/`DevelopWorkspace`, `useResizable`, `TabStrip`, Button/IconButton/Menu/Dialog/Tooltip, session slices, layered stylesheet) | one motion language for the whole interface, and modules small enough to change without touching a 1 200-line file |

Renaming the internal identifiers (`SPEKTRALAB_*` environment variables, the
`spektralab-host` sidecar, the `spektra.json` sidecar suffix) is deliberately
postponed: it touches packaging, the host binary name and the sidecar format,
and is cheaper after G0.

## Sync policy

- **One-way fork (decided 2026-12-14).** The motion and frontend-framework
  refactor restructured `desktop/` far enough that an upstream update is no
  longer a merge but a manual port. New upstream work is read and cherry-picked
  by hand; `tools/sync-upstream.ps1` is not run against this tree.
- The pinned commit above remains the historical baseline for reference.
- When a gate is needed, run `tools/g0-linux.sh` and the Windows gate in
  `engine/WINDOWS.md`.
