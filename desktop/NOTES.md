# desktop/ — working notes (frontend worker)

Running log for whoever picks this up next (a restarted worker or a human).
Newest state first in each list. Read with `git log --oneline -20 -- desktop`.

## Status (2026-12-19, History panel undo/redo buttons)

- The circular arrow in the History panel header was the Clear-the-history control, so clicking it never reverted the picture. The header now has real Undo/Redo icon buttons wired to `undo`/`redo` (disabled at ledger ends, tooltip names the step) and Clear the history moved into an ellipsis actions menu. New e2e covers button undo to original, redo, and menu clear.

## Status (2026-12-19, SMB/remote share optimisation)

- **File commands off the UI path:** Tauri `list_images`, `expand_paths`, sidecar and thumbnail-cache/store commands are async `spawn_blocking` work. Folder listing takes one metadata pass per entry and emits an exact `mtime_ns` stamp; thumbnail cache and sidecar saves accept stamps so they avoid remote stats. Sidecar load uses the local keyed file only and skips legacy neighbour/rename recovery on UNC/mapped drives; folder geometry uses one batch command.
- **Selection and thumbnail scheduling:** `select` starts the original preview (`thumbnail` with `cache_source: true`) alongside `open` with a supersede guard; the host prioritises interactive requests and places filmstrip thumbnails (without `cache_source`) in a background queue.
- **Host source cache:** bounded 256 MB in-memory LRU (path+size+mtime) with 1 MB sequential reads; RAW decode/full upgrade/redecode/WB pick use LibRaw `open_buffer` from the cached bytes, RAW thumbnail opens LibRaw once for metadata+preview, raster thumbnail/decode reads the file once. No disk copy of remote originals. Smoke covers cached-source thumbnail parity and post-open thumbnail reuse.

## Status (2026-12-19, Phase 2 GL worker + Phase 3 background full refine)

- **Worker GL surface:** `features/develop/canvas/renderWorker.ts` owns the OffscreenCanvas WebGL2 context, texture/tile uploads, draws, output readback and PBO sampling; `renderWorkerClient.ts` bridges compact `DrawState`/tile requests and host tile fetches with zero-copy `ArrayBuffer` transfer. Boot waits one task so StrictMode cannot transfer the canvas twice; `bromoil.renderWorker='off'` and WebViews without OffscreenCanvas fall back to the main-thread `GLRenderer` on a fresh canvas.
- **Host background refine:** `render.background: true` (sent by `renderTiles`) runs full passes at below-normal priority with half the transform pool and brief yields between engine nodes; output pixels match foreground renders within film-grain sampling noise (smoke checks mean diff and peak).
- **Verification:** `npm run check` (194 passed, 1 skipped), `npm run test:e2e` (20 passed, including worker/fallback span check), host smoke quick passed with background tile render and parity check; `fullTiles` LRU now one screenful (`TILE_SLOTS`).

## Status (2026-12-16, Safelight completion and design review)

- **Contrast and readability:** `--rule` `#2f3a44`, `--rule-strong`/`--control-border` `#5a6a77` (≥3:1 on card/field), hover fills use a stronger `--pill-hover` (`#2c3945`), and inset `--field` is darker than `--card`. `tokens.test.ts` locks these ratios.
- **Targets and keyboard:** interactive hit areas are ≥32×32 design px (transparent `::before` where the glyph must stay 20–28 px), `ToggleRow` is tabbable and flips on Space/Enter with disabled semantics.
- **Visual grammar:** rest-state slider fills are neutral (`--secondary-text`) and turn amber only on drag/focus-within; `action-pill` (Original) is now a rounded rectangle and active is tint-based; radii are capped (`--radius-*` + new `--radius-xs`); `--space-*` tokens are used instead of ad-hoc `calc()`; uppercase tracking is `html:lang(en)`-scoped or removed.
- **Token hygiene:** shadows, scrims, text shadows and semantic gradients are tokens (`--shadow-*`, `--scrim-*`, `--grad-*`); `Canvas.tsx` surround matches `--ground` `#06080a`; Filmstrip crop scrim mirrors the new `--card`; removed `--selection`, `--on-selection`, `--export-chip`, `--fs-readout-lg` and the five legacy `--fs-*` aliases (`--fs-display` drives the Library empty title; the export count is a mono pill).
- **Motion:** collapse/rails/filmstrip use the discretised smooth spring with shorter exits, `SegmentedSwitch` shares the `SelectionIndicator`, module view rises 8 px, tooltips fade in/out.
- **Docs/tests:** `docs/DESIGN-SAFELIGHT.md` updated (phase 5 done, honest verification status); new `styles/tokens.test.ts` and `controls/controls.keyboard.test.tsx`; e2e covers gutters, frame numbers, slider instrument (neutral→amber, zero flash) and the working lamp; `vitest.config.ts` uses automatic JSX. Library, Develop, Export, Settings and Shortcuts screenshots reviewed at 1920×1080, 3840×2160@100 % and @150 % (no page overflow); manual 130–200 % scales and a real-photo Library grid remain.

## Status (2026-12-16, immersive frameless window chrome)

- **Frameless shell:** `src-tauri/tauri.conf.json` sets `decorations: false` and `shadow: true`; capabilities add `allow-minimize`, `allow-toggle-maximize`, `allow-is-maximized`, `allow-start-dragging`.
- **Chrome components:** `app/WindowChrome.tsx` provides `AppMenuButton` (amber lamp + Bromoil wordmark + nested seven-group menu with shortcut hints), `DragRegion` (mousedown → `startDragging`, double-click → `toggleMaximize`) and `WindowControls` (32 px minimize/maximize-restore/close, fullscreen/browser hidden). They live in the Develop, Library and Export top-bar cards; compact density hides the wordmark and tightens the Library bar.
- **Menus moved in-app:** `app/menus.ts` is now a pure menu model (`appMenuModel`, `shortcutLabel`); `design/primitives/Menu.tsx` exposes `Sub/SubTrigger/SubContent`; `main.tsx` no longer installs a native menu; `app/keys.ts` owns every shortcut and adds `Ctrl+Shift+O` and `Ctrl+Q`.
- **Platform:** `platform` gained `windowMinimize/windowToggleMaximize/windowClose/windowStartDragging/windowIsMaximized/onWindowState` (Tauri implementation; browser no-ops).
- **Tests/docs:** `app/menus.test.ts`, extended `keys.test.ts`, e2e "the integrated title bar" (menu groups, submenu action, language switch, drag region, no fake controls in harness); `docs/DESIGN-SAFELIGHT.md` §6.6; screenshots at 1920×1080 and 1100 compact show no bar overflow; `cargo check` passes. Real-Tauri manual verification (drag, double-click, resize edges, fullscreen) still to do on Windows/Linux.

## Status (2026-12-16, opening splash "Safelight Instrument")

- **Boot splash:** `app/BootSplash.tsx` + `styles/splash.css` show a full-screen `--ground` overlay with the Bromoil wordmark, the working lamp, a miniature ticked slider (9 ticks, 10×18 fader with glow, 72×32 mono readout) and stage copy ("Waking the darkroom…" / "Loading film and paper profiles…" / "Starting the render engine…" / "Ready"). Real boot progress comes from `bootStage`/`bootDone` in the session store, advanced in `state/session/boot.ts` around `loadCatalog()`, the host handshake and launch-path pickup; a failed host exits immediately.
- **Timing/accessibility:** minimum 650 ms on screen + 220 ms "Ready" hold, 150 ms opacity exit; `role=status aria-live=polite`, instrument `aria-hidden`, focus not stolen; reduced motion cuts rail/fader transitions and entrance rise while the essential lamp keeps breathing.
- **No first-paint flash:** `index.html` sets inline `html, body { background: #06080a }` and `theme-color`; `src-tauri/tauri.conf.json` window `backgroundColor` changed from `#2b2b2b` to `#06080a`.
- **Tests:** `app/bootSplashModel.test.ts` (stage scale/readout/labels) and e2e "the boot splash announces startup, then leaves the workspace usable"; `openRoll` e2e helper waits for the overlay to clear before pointer gestures.

## Status (2026-12-16, phase 9 optional extensions)

- **Library contact sheet:** each grid cell carries a mono frame number in the caption (amber when marked) and the selected frame shows a round grease-pencil tick on its corner.
- **Export completion readout:** after a batch finishes the output strip opens with a large mono written/total readout plus a skipped/failed breakdown (`--fs-readout-lg` is consumed again).
- **Working lamp echo:** the canvas progress card shows the same breathing lamp as the status bar.
- **Not adopted:** filmstrip drag reorder/hover preview (the strip order is derived from Settings sort and marks, so dragging would fight the model) and dimming the inactive rail (kept flat per "no glow on panels").

## Status (2026-12-15, optimisation and stability pass)

- **Render supersession:** live/full renders carry a host `progress_id`; edits cancel an in-flight full render, frame switches and decode schedules cancel the active one, and `cancelled` responses are quiet. A new session's live render no longer waits behind the previous session's full render.
- **Sidecar safety:** debounced saves are serialised, always write the newest snapshot, and `flushSave` waits for the queue; Rust atomic writes use unique temp names (concurrent saves of one frame cannot collide). The Windows path-hash unit test is platform-aware (was failing on `\` separators).
- **Export performance:** Layer 2 writes into a reusable pixel triple; `filePixels` folds the affine geometry map, skips the grade when neutral and copies identity exports directly (verified against the old reference implementation).
- **Thumbnail disk cache:** `<app data>/Cache/Thumbs` keyed by path + size + mtime, JPEG-checked, pruned; `thumbs.ts` reads it before the host and has a generation guard; the catalog grid retries failed thumbnails after a scan.
- **P0 measurement + frontend scheduling / viewport preview:**
  - `RenderReply` now carries `negativeWasCached` and the host's `timings_ms` (`engineMs` / `renderMs` / `transformMs`). `state/session/perf.ts` keeps a rollup (`renderPerf` in the session store), logs one breakdown line per render (`session: render live 1440x960 · 220 ms · engine=… · host=… · transform=… · ipc/queue=… · edge=…`), and Settings ▸ Diagnostics shows last render + live/full averages/maxima/cancellations.
  - `adaptivePreviewEdge`: live passes render at the fit viewport's on-screen long edge (device px, ×1.1 headroom, snapped to `[800,1080,1440,1920,2560,3840]`, divided by crop fraction, capped by the Settings Preview edge). Full passes still use native pixels. Canvas resize settles 180 ms before requesting a new edge; `runtime.sentPreviewEdge` tracks what the host session has.
  - A discrete edit after ≥80 ms cancels an in-flight live render and immediately starts the newest (retrying after the cancel); rapid slider drags leave the live loop to catch up without cancel churn. Three or more renders in a 3 s window push the automatic full pass from 400 ms to 1200 ms.
  - Settings Preview edge change now only re-renders when the effective (viewport-capped) edge actually moves.
- **Preview cache + host output-transform cache:**
  - `state/previewCache.ts`: 48 MB / 8-entry LRU keyed by path + file stamp (`size:mtime_ms`) + params + decode + masks. `setParams`, `applyLook`, `setDecode`, `restore` (undo/redo), mask edits and frame `select` paint an exact cached preview immediately. If the cached image's long edge matches the current live edge, `requestPrint` sends the params delta but skips the host live render, counts a `cacheHits` sample and leaves the full pass scheduled; the next edit/film still renders normally. Diagnostics shows cache hits.
  - `engine/host/output.cpp`: per-`OutputTransform` cached decode table + RGBA8 quantisation steps; `package_pixels` reuses a thread-local linear buffer (drops it above 24 M floats / ~96 MB). Verified in WSL with host smoke (0 failures) and old-vs-new 1600×1067 renders (identical SHA-256, transform ~43–47 ms → ~42–44 ms on lavapipe; also built the Windows cross host and refreshed both ignored `build/host-*` binaries).
- **Slide films (E100 et al.):** choosing a positive film now forces `scanFilm: true` (direct positive scan, `scan_film` on the wire) instead of printing it through the paper path, which produced the orange negative-looking frame. Leaving a slide for a negative re-enables printing; old sidecars stored with a slide and `scanFilm: false` are repaired when opened, when a preset/clipboard look is applied, and in `wireParams`. The stock catalogue now loads before the first frame opens.
- **Editing & UX:** straighten-by-line gesture in the crop tool (Scene ▸ Level by line, `straightenAngle`); shortcut dialog (`?` / F1 / Help menu); bypass adjustments is a named, undoable, saved edit; removed the `J` menu accelerator that violated trap 32; Library grid keyboard navigation, Ctrl+A/Enter/Esc and stale-query protection; batch export no longer waits 10 minutes on a frame that failed to open.
- **Checks:** `npm run check` (vitest 123 passed + 1 env-gated skip), `npm run test:e2e` (11 passed), `cargo test` (12 passed), `npm run build:web`; WSL host smoke `PASS: 0 failure(s)`; Linux + Windows cross hosts rebuilt.

## Status (2026-10-06, finish-up pass)

What the finish-up pass added on top of the first pass below:
- Camera white balance at decode (R2): Temperature / Tint with As Shot boxes
  and presets, re-decoded through `redecode`. Verified in the packaged
  AppImage (extracted, Xvfb, real host, lavapipe) on a CR2: As Shot read
  6228 K / −2.3 from the camera, a click on the Temperature track →
  Custom 3205 K → `redecode` → a cooler full render (42 s), Ctrl+Z → As Shot
  again (sidecar `decode` checked each time). `docs/linux-white-balance-real-host.png`.
- The derived film format no longer adds an undo step (`session.test.ts`).
- `scripts/package.mjs win` builds natively on Windows (MSVC; for CI).
- No personal address in `package.json`; the .deb Maintainer is
  "SpektraLab contributors".
- The staged hosts were current (built from unpublished-revision, the latest engine
  commit; `hello.methods` lists `redecode`), so they were not rebuilt.
- Checks: vitest 51 + 1 env-gated skip, `cargo test` 5, Playwright 6/6.
  Packages rebuilt: .deb 14.5 MB, AppImage 92.3 MB, NSIS setup 10.2 MB
  (contains `spektralab-host.exe`, `host/engine/**` with 34 `.spv`,
  `host/licenses/**`, `WebView2Loader.dll`).
- CI notes: `cargo test` needs no `dist/` (a debug build does not embed the
  frontend; checked by a clean crate rebuild with `dist/` moved away).
  Playwright needs the Vite dev server it starts itself (`npm run dev:web`,
  which copies assets from `modern_UI/…/Resources`), so `modern_UI/` must be
  in the checkout; `/opt/pw-browsers` is optional (Playwright's own Chromium
  is used when it is absent).

## Status (2026-10-06, end of the first frontend pass)

**Done and verified with the real host** (`build/host-linux-x64`, lavapipe):
- Release/debug app under Xvfb (WebKitGTK, WebGL2 on llvmpipe): open a CR2
  from argv → live → full render (27–32 s at 5634×3752 on a CPU device),
  navigator, histogram, latitude; crop tool; Ctrl+Alt+] turn through the
  native menu accelerator; Ctrl+E → export → a 3752×5634 Display-P3 JPEG via
  `write_image`; killing the host → restart → frame re-opened from its
  sidecar; second launch → path handed to the first (needs a session D-Bus);
  no Vulkan driver → failure dialog with the host's words. Captures in `docs/`.
- `src/features/export/realhost.test.ts` (env-gated) exercises the export pixel path
  against the real host.
- Packages: `release/linux/SpektraLab_1.3.1_amd64.deb` (~14.5 MB),
  `…AppImage` (~92 MB), `release/windows/SpektraLab_1.3.1_x64-setup.exe`
  (~10 MB, mingw cross-build; contents listed with 7z, not executed — wine
  here is 64-bit only and has no WebView2).
- Unit (vitest, 38 + 1 env-gated), Rust (`cargo test`, 5), Playwright (6, in
  Chromium against the in-page mock).

**Not done / next** (also in PARITY.md):
- Lens correction at decode (declined by the host: LibRaw has no lens profiles)
  and the white-balance neutral picker.
- Rail width drag-resize, filmstrip reorder, straighten-by-line gesture,
  soft proof at file resolution, display-profile awareness.
- Windows: run the installer on a real Windows box (WebView2 bootstrapper is
  downloaded at install time — `downloadBootstrapper`; the embedded one
  could not be fetched here: go.microsoft.com is refused by egress policy).
  The MSVC path (`SPEKTRALAB_WIN_TOOLCHAIN=msvc`, cargo-xwin) is wired but
  could not run here (aka.ms refused).
- Code signing (none; the owner releases ad-hoc).
- Performance on real GPUs: the full render is re-requested 400 ms after
  each edit settles; on lavapipe that is tens of seconds. Consider a lower
  default preview edge on CPU devices (`backend.device_name` says llvmpipe).

## How to run

```bash
npm ci                         # node_modules
npm run dev:web                # vite alone, in-page mock host (http://127.0.0.1:5173/?open=)
SPEKTRALAB_MOCK_HOST=1 npm run dev                         # Tauri + stdio mock
SPEKTRALAB_HOST_DIR=../build/host-linux-x64 npm run dev    # Tauri + real host
npm run check                  # tsc + eslint + vitest
(cd src-tauri && cargo test)
node scripts/package.mjs linux # needs build/host-linux-x64
node scripts/package.mjs win   # needs build/host-win-x64 + cargo-xwin
```

Linux runtime notes: under Xvfb the app needs `WEBKIT_DISABLE_DMABUF_RENDERER=1`
(no DRI3); WebGL2 then runs on llvmpipe. Nothing in the app sets it — it is
an environment workaround, not a product default.

## Decisions (and why)

- **Scope (owner, via coordinator, 2026-10-06):** the engine keeps refusing
  contrast mask, scene latitude mapping, Cineon DI, film edge/overscan, date
  back and the half-frame pair in this version. Those sections get cheap UI
  only — structure and controls present, disabled with a tooltip driven by
  `capabilities.backend.unsupported_features` — so enabling them later is
  wiring, not design. Time goes to the core editor, export and packaging.
- **Pixels never go through JSON.** `host_request` returns a
  `tauri::ipc::Response` whose body is the protocol's own framing
  (header JSON + payload); `src/shared/framing.ts` splits it in the webview.
  Uploads (`write_image`, PROTOCOL-REQUESTS R1) use `host_request_upload` with
  a raw body framed the same way.
- **The wire never asks the host for an unported feature.** `params.wire()`
  takes a `FeatureGate` built from `unsupported_features` and omits those rows
  entirely; the settings stay in the sidecar (so a Mac sidecar with a film edge
  opens here and is not damaged).
- **Menus are built in TypeScript** (`@tauri-apps/api/menu`), so labels follow
  the language switch and actions call the store directly. **Single-key
  shortcuts (V/H/C, ←/→, `,` `.`, Y) are not menu accelerators**: a GTK/Win32
  accelerator would fire while a text field has focus (AGENTS.md trap 32).
  They are handled by the webview's key handler behind the typing-key guard;
  the menu shows them as text only.
- **Settings, About and Export are in-window pages/dialogs, not separate Tauri
  windows**: the macOS windows share one in-process `Session`; one webview with
  one store is the faithful equivalent, and avoids cross-window state sync.
- **Frameless window with in-app chrome** (decision updated 2026-12-16):
  the main window uses `decorations: false`, `shadow: true` and the top-bar
  cards carry the Bromoil menu, drag region and minimize/maximize/close
  buttons. The earlier native-decorations decision was reversed for an
  immersive single-row chrome; Windows 11 Snap Layouts flyout is lost (Win+Arrow
  and edge snapping remain), and real-Tauri verification of borderless resize,
  shadow, drag and maximize is still required on Windows/Linux.
- **Sidecar keys:** the sha256 is of the standardized absolute path (`.`/`..`
  resolved, symlinks not followed) as UTF-8, like `URL.standardizedFileURL`.
  On Windows the fingerprint has no inode, so a moved file is not recognised
  there (Linux: inode + device + size).
- **Mock host** runs with Node's built-in type stripping (`node main.ts`,
  Node ≥ 22.18), so it needs no build step; it is only for development
  (`SPEKTRALAB_MOCK_HOST=1`) and never ships.

## Gotchas found

- Root `.gitignore` ignores `lib/`, `build/`, `target/`, `dist/`, `*.log`:
  never name a desktop source directory `lib`.
- `vitest --root /` scans the whole filesystem; run vitest from `desktop/`.
