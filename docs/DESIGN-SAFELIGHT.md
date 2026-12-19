# Bromoil Design System — Safelight（救灯）

> Status: **implemented through phase 5** (2026-12-16). The tokens, type ramp,
> bundled Inter, slider instrument (including the zero-tick flash),
> floating-card shell with 8 px gutters, contact-sheet filmstrip frame numbers,
> working lamp, controls, menus, dialogs, Library and Export are in the code;
> legacy type aliases are removed and `tokens.test.ts` guards contrast,
> token-only colour and spacing use. [`DESIGN.md`](../DESIGN.md) is the previous
> Linear-derived contract and is kept for history.
>
> The source of truth is `desktop/src/styles/tokens.css` plus
> `desktop/src/motion/tokens.ts`; the token tables below mirror them. This
> document is the reasoning behind those tokens and the rules components must
> follow. Where a number differs from `tokens.css`, the file wins.
>
> Also includes the opening boot splash (section 6.5, "Safelight Instrument"
> direction) and the frameless window chrome (section 6.6). Still outside the automated gate: the isolated manual 130–200 %
> scale checks have not been redone since phase 5, and screenshots are
> mock-host only (no real RAW/photograph library grid).

## 1. The idea

**A modern contact sheet around a darkroom instrument.**

The shell takes the cool graphite, paper-white type and rounded cards of an
editorial tool; the controls take the ticked rails, ivory faders and monospaced
readouts of an enlarger timer. One warm colour — safelight amber — drives
actions, selection and live values. The photograph supplies everything else.

Five principles:

1. **The print comes first.** No accent, glow or gradient touches the canvas
   area except where it means state (crop frame, mask handles, clipping).
2. **4K legibility is the floor, not a preference.** Base body text is 14 px,
   nothing is below 11.5 px, every target is at least 32 px tall.
3. **Cards carry structure.** 8 px gutters and 14 px corners separate regions;
   hairlines do the fine work; depth belongs to overlays only.
4. **Instruments feel alive through feedback, not decoration.** A tick lights
   up at zero; a segment slides to its new position. Nothing bounces, nothing
   breathes unless it is working.
5. **One warm colour, strictly role-based.** Amber is action, selection and
   the value you are currently moving. It is never ornament.

### 1.1 What changes from the Linear-derived design

| Old rule (`DESIGN.md`) | Safelight rule |
|---|---|
| Text 9–12 px, everything multiplied by `--ui-scale` | Independent 11.5–24 px ramp; the floor is real at any scale |
| Lavender `#5e6ad2` accent, cool `#050506` ground | Safelight amber `#ff8a3d`, graphite ground `#07090b` |
| No capsules at all | Capsules allowed for segmented tracks, chips, tags, switches and progress; never for buttons or rows |
| Full-bleed rails separated by hairline seams | Floating cards with 8 px gutters (`--window-gutter`) and 14 px corners on rails, bars, filmstrip, Library and Export |
| Slider knob 6 × 5 px, rail 1.36 px | Ivory fader 10 × 18 px, ticked 4 px rail, 72 px value field |
| Filmstrip 132 px, left/right rails 254 / 288 | Filmstrip 180 px, rails 300 / 340 design units |

Rules that **stay**: token-only colour, no hover scale or lift, no bounces,
nothing animates the photograph, histogram, navigator, pixel readout or slider
values, canvas overlay geometry never scales with `--ui-scale`, reduced motion
has three layers, and `--ui-scale` keeps its Auto formula.

## 2. Colour

Values live in `desktop/src/styles/tokens.css` (see the reference sheet in
section 13). Components never carry a literal colour.

### 2.1 Surfaces

| Token | Value | Role |
|---|---|---|
| `--ground` | `#06080a` | window plane behind the cards and around the print |
| `--card` | `#12171d` | rails, top bar, status bar, filmstrip, thumbnail cards |
| `--well` | `#181e25` | menus, popovers, dialogs, inset wells |
| `--pill` | `#1e272f` | controls at rest, secondary buttons |
| `--pill-hover` | `#2c3945` | hover fill for pill-backed controls and list rows |
| `--field` | `#090c10` | inputs, value fields, search, inset wells (darker than card) |
| `--rule` | `#2f3a44` | card outlines and dividers |
| `--rule-strong` | `#5a6a77` | slider rail, ticks, stronger separators (≥3:1 on card) |
| `--control-border` | `#5a6a77` | interactive boundaries: inputs, selects, secondary buttons (≥3:1) |
| `--rule-region` | `#1c242c` | seams inside a card |
| `--plot` | `#090c0f` | histogram plot and chart wells |
| `--plot-grid` | `#2a333c` | chart grid |
| `--plot-mid-grey` | `#5a6a77` | chart mid-grey reference |
| `--navigator-well` | `#040506` | navigator letterbox |

### 2.2 Ink and accent

| Token | Value | Role |
|---|---|---|
| `--text` | `#f3f2ec` | primary text (slightly warm paper white) |
| `--secondary-text` | `#c3cad1` | descriptions, secondary labels |
| `--dim` | `#8b96a1` | captions, units, placeholders, inactive icons |
| `--accent` | `#ff8a3d` | safelight amber: primary fill, selected segment, slider fill |
| `--accent-hover` | `#ffa15e` | hover |
| `--accent-pressed` | `#f0782c` | press |
| `--accent-soft` | `rgba(255,138,61,.14)` | selected rows and cards, subtle active tint |
| `--on-accent` | `#1a0c04` | text and icons on an accent fill |
| `--readout` | `#ffc46b` | the value being dragged or edited, zero-detent highlight |
| `--focus-ring` | `rgba(255,138,61,.75)` | 2 px focus ring |
| `--lamp-glow` | `rgba(255,138,61,.45)` | glow of the 6 px "working" lamp only |
| `--selection-frame` | `#f3f2ec` | compare handle, crop frame, mask handles |
| `--knob` | `#f3f2ec` | slider fader |

### 2.3 Semantic colours

These are data, not chrome accents. They never change with the brand colour.

| Token | Value | Role |
|---|---|---|
| `--hist-r` / `--hist-g` / `--hist-b` | `#e8524e` / `#62c462` / `#5d7de8` | histogram channels |
| `--hist-y` | `#bdbdbd` | histogram luminance |
| `--latitude-inside` | `#8b96a1` | latitude bar inside range |
| `--latitude-inside-edge` | `#c3cad1` | latitude bar edge |
| `--latitude-beyond` | `#2a333b` | latitude bar beyond range |
| `--danger` | `#e8524e` | destructive fill, clipping, errors |
| `--on-danger` | `#1a0705` | text/icons on a danger fill |
| `--danger-surface` | `#2a1215` | host-failure banner fill |
| `--danger-border` | `#5c1f24` | host-failure banner border |
| `--disabled-opacity` | `0.4` | disabled controls |

### 2.4 Usage rules

- **Accent** is used for: the one primary action per region, the active segment
  of a segmented control, the active tab indicator, the slider fill **of the
  row being dragged or focused**, selected-card ring, focus ring, live marks.
  Slider fills at rest are `--secondary-text` (neutral); amber marks the value
  currently under the hand, not every parameter on screen.
- **Readout** is used only while a value is being dragged or edited, and for
  the zero tick during a detent. At rest the value sits in `--text`.
- **Selection frame and knob** stay paper white; they belong to the print and
  the hand, not to the brand.
- **Hover** fills use `--pill-hover`, which sits at least 1.5:1 above `--card`
  and 1.4:1 above `--well`; `--pill` alone is too close to read as feedback.
- **Interactive boundaries** (inputs, selects, secondary buttons, segmented
  tracks, slider rails) use `--control-border` / `--rule-strong` at ≥ 3:1
  against `--card` and `--field`. `--rule` is for card outlines and dividers.
- **Gradients** exist only on semantic tracks (temperature, tint, filter axes)
  and the hue wheel, and live as `--grad-*` tokens. No chrome gradients.
- **Danger** never decorates; if it is red, something is being destroyed or
  failed.
- Text contrast: body ink on any surface ≥ 4.5:1; large text and icons ≥ 3:1;
  accent fill always carries `--on-accent`, danger fill carries `--on-danger`.
- A state is never signalled by colour alone: pair it with a fill, a bar, an
  icon or a weight change.
- Shadows, scrims and overlay text shadows live in tokens (`--shadow-menu`,
  `--shadow-dialog`, `--shadow-knob`, `--scrim-*`, `--text-shadow-*`); no
  stylesheet outside `tokens.css` carries a literal colour.

## 3. Typography

### 3.1 Families

```css
--font-ui: 'Inter', 'Segoe UI Variable Text', 'Segoe UI', 'Noto Sans',
  'Cantarell', 'Ubuntu', 'DejaVu Sans', 'Noto Sans CJK SC',
  'Source Han Sans SC', 'Microsoft YaHei UI', 'Microsoft YaHei',
  'PingFang SC', system-ui, sans-serif;
--font-mono: 'Cascadia Mono', 'Consolas', 'DejaVu Sans Mono',
  'Noto Sans Mono', ui-monospace, monospace;
```

- **Inter is bundled** (variable, weights 400–700, Latin subset, SIL OFL;
  file under `desktop/src/assets/fonts/`, `@font-face` in `base.css` with
  `font-display: swap`). It is what keeps 4K Latin text sharp and consistent
  across Windows and Linux. Chinese is not bundled; it falls back to the system
  CJK face above.
- **Monospace is for numbers and keys only**: slider readouts, large export
  readouts, frame numbers on the filmstrip and library cards, `kbd` chips,
  keyboard shortcuts in menus.
- Chinese never gets negative tracking. `-0.02em` is for Latin-only display
  headings; mixed headings use `0`.

### 3.2 The ramp

Every size is `calc(Npx * var(--ui-scale))`. Sizes below are the 100 % values.

| Token | Size | Weight | Line height | Tracking | Use |
|---|---|---|---|---|---|
| `--fs-display` | 24 | 600 | 1.2 | 0 (−.02em Latin only) | Library title, empty-state headline |
| `--fs-title` | 20 | 600 | 1.25 | 0 | dialog titles, export-complete headline |
| `--fs-section` | 14 | 600 | 1.35 | 0 | rail title, section titles, card titles |
| `--fs-body` | 14 | 500 | 1.45 | 0 | controls, inputs, list rows, menu items, buttons |
| `--fs-meta` | 12.5 | 450 | 1.4 | 0 | secondary lines, hints, subtitles, status bar |
| `--fs-caption` | 11.5 | 450 | 1.35 | 0 | captions, units, timestamps, chart axis labels |
| `--fs-badge` | 11 | 600 | 1.2 | .06em | uppercase Latin badges, frame numbers; never Chinese |
| `--fs-readout` | 15 mono | 500 | 1.2 | 0 | slider values, pixel readout, export count pill, status facts |
| `--fs-readout-lg` | 20 mono | 500 | 1.2 | 0 | export completion readout |

- **Hard floor: `--fs-caption` (11.5 px).** No 9 px, 10 px or 10.5 px text
  anywhere. The old `--fs-rail-title`, `--fs-left-section`, `--fs-right-section`,
  `--fs-small` and `--fs-action` aliases are removed; `tokens.test.ts` fails if
  they come back.
- `--fs-display` is used by the Library empty-state headline; `--fs-title`
  carries dialog and export page titles; `--fs-readout-lg` carries the export
  completion readout.
- Uppercase tracking is applied only to Latin uppercase badges (through
  `html:lang(en)` where the label can also be Chinese, e.g. History "now").
  CJK text never receives added tracking.
- Buttons, active tabs and badges use body size with weight 600; do not shrink
  type to fit a control — widen the control or shorten the label.
- All numerals use `font-variant-numeric: tabular-nums`; readouts use
  `--font-mono`. Numbers never animate (no rolling digits), with one exception:
  a value that is not being edited may fade in over 160 ms when replaced.
- English microcopy is sentence case; uppercase only in `--fs-badge` Latin
  labels. Chinese labels have no added tracking.

## 4. Scale, spacing and metrics

### 4.1 Interface scale

`--ui-scale` keeps the Auto formula from `state/uiScale.ts`:

```text
scale = clamp(physicalWidth / (2200 × devicePixelRatio), 1.15, 2.0)
```

| Screen | `--ui-scale` | Body 14 px renders at | Caption 11.5 px renders at |
|---|---|---|---|
| 3840×2160 @ 100 % | 1.75 | 24.5 physical px | 20.1 physical px |
| 3840×2160 @ 150 % | 1.15 | 16.1 CSS px × 1.5 = 24.1 physical px | 19.8 physical px |
| 5120×3200 @ 100 % | 2.0 | 28 physical px | 23 physical px |
| 1920×1080 @ 100 % | 1.15 | 16.1 physical px | 13.2 physical px |

- Auto stays the default; manual presets stay 100 / 115 / 130 / 150 / 175 /
  200 %. The larger base ramp is what fixes 4K, not a bigger multiplier.
- Auto's target may be recalibrated by ±10 % after real-screen review; the
  formula lives in one place and its test (`uiScale.test.ts`) moves with it.
- Everything in the chrome multiplies by `--ui-scale` via `calc(Npx *
  var(--ui-scale))` or the tokens below. Fixed `px` chrome sizes are a bug
  (AGENTS.md trap 28).
- **Never scaled**: the photograph, canvas overlay geometry, histogram data,
  navigator crop rectangle, pixel readout sampling. Stored layout values
  (`leftWidth`, `rightWidth`, `filmstripHeight`) stay design units and are
  multiplied only at render time; the Resizer divides pointer deltas by scale.

### 4.2 Spacing scale

| Token | Design px | Use |
|---|---|---|
| `--space-2xs` | 2 | inside a chip, knob offset |
| `--space-xs` | 4 | icon-to-label tight, adjacent small controls |
| `--space-sm` | 6 | menu item insets, track-to-tick gap |
| `--space-md` | 8 | window gutter, card gutter, button groups |
| `--space-lg` | 12 | inside dense cards, between fields |
| `--space-xl` | 16 | rail inset, card padding, dialog padding base |
| `--space-2xl` | 24 | dialog padding, page margins, section gaps |

### 4.3 Metrics

| Token | 100 % value | Use |
|---|---|---|
| `--window-gutter` | `8` | gap around every card and between cards |
| `--header-height` | 52 | module top bar |
| `--status-height` | 32 | status bar |
| `--rail-header-height` | 48 | "Darkroom" header row |
| `--section-header` | 36 | collapsible section header |
| `--row-height` | 34 | slider rows, parameter rows, list rows, menu items |
| `--row-inset` | 16 | horizontal inset inside rails and cards |
| `--label-width` | 120 | left-rail row labels |
| `--param-label-width` | 120 | right-rail parameter labels |
| `--value-width` | 72 | slider value field |
| `--control-height` | 32 | buttons, inputs, selects, icon buttons |
| `--slider-row-height` | 34 | full-height slider hit area |
| `--icon-size` | 18 | interface icons (16 inline only) |
| `--left-width` | `300` (design units) | left rail |
| `--right-width` | `340` (design units) | right rail |
| `--filmstrip-height` | `180` (design units) | filmstrip |

Right-rail budget check: 340 − 2×16 padding = 308;
120 label + 8 gap + 72 value + 8 gap = 208, leaving 100 for the track — enough
for ticks and a fader.

## 5. Shape, elevation, icons, focus

- **Radii**: `--radius-xs` 4 (knobs, tiny covers, thumbnails inside cells),
  `--radius-sm` 8 (chips, kbd, small wells), `--radius-md` 10 (buttons, inputs,
  selects, thumbnails), `--radius-lg` 14 (cards, rails, top bar, filmstrip,
  menus), `--radius-xl` 16 (dialogs), `--radius-pill` 999 (segmented tracks,
  tags, switches, progress, tick indicators). Every radius is capped
  (`min(calc(Npx * --ui-scale), cap)`) so 4K/5K Auto does not inflate cards
  into bubbles. Buttons and list rows are never capsules; the top-bar
  "Original" toggle uses `--radius-md`.
- **Borders**: card outline 1 px `--rule`; secondary buttons 1 px `--rule`;
  inputs 1 px `--control-border`, hover `--dim`, focus `--accent` plus the ring;
  divider 1 px `--rule`.
- **Shadows** belong only to overlays (menus, dialogs, tooltips), the slider
  fader, and the working lamp, and come from `--shadow-menu`,
  `--shadow-dialog`, `--shadow-knob`. Cards, rails and panels never cast
  shadows. No frosted or blurred panel backgrounds.
- **Icons**: 18 px box, 1.75 px stroke, round caps and joins, colour inherits
  `currentColor`. 16 px only inline with 12.5 px text. Active marks (star,
  flag) are filled. Every icon-only control needs `aria-label` and a tooltip.
- **Scrollbars**: thin and token-coloured (`--rule-strong`, hover `--dim`) on
  every scroll region; the thumb is inset with a transparent border so it
  reads as part of the rail rather than a system bar. Rail content keeps a
  bottom padding so the last row can always clear the card edge.
- **Focus**: `outline: 2px solid var(--focus-ring); outline-offset: 2px;` on
  every interactive element via `:focus-visible`. The ring is never removed
  without a replacement.

## 6. Layout

The editor keeps its existing five-column grid (left rail, handle, canvas,
handle, right rail) and the placeholder cell for a collapsed rail (AGENTS.md
trap 23). What changes is the skin around it.

### 6.1 Window shell

Floating cards on the ground plane: `.window` sits on `--ground`, padded
`--window-gutter` (8 × scale) with the same gap between its cards.

- Top bar: a 52 px card (radius 14, 1 px `--rule`, `--card`) spanning the
  width. Module switch (Library / Develop) sits at the same x/y in both
  modules; actions group as file, tools, view, and the single primary
  **Process** button.
- Below the top bar: three columns. Left and right rails are cards (radius 14,
  1 px `--rule`, `--card`), separated from the canvas by 8 px gutters. The
  middle column is the canvas plane itself — no card, no border; the print
  sits on `--ground`.
- Filmstrip: a 180 px card (radius 14) under the canvas column, separated by
  an 8 px gutter; its collapse toggle stays in the status bar.
- Status bar: a 32 px card at the bottom, 12.5 px meta text; engine line on
  the left, frame facts and marks right, pixel readout while hovering the
  print. A 6 px safelight lamp with a halo pulses beside the engine line while
  the photograph is developing or a render is in flight.
- Drag handles fill the 8 px gutters (no seam line at rest); a short 2 px grip
  pill appears on hover and turns `--accent` on keyboard focus, with
  `col-resize` / `row-resize`, double-click reset and `role="separator"` arrow
  keys.
- Export uses the same shell: padded page, 52 px top-bar card, 4 px rounded
  progress track, and cards for the settings rail and output strip.

### 6.2 Library

- A 52 px top-bar card with ModuleSwitch, the 32 px search field, the rating /
  flag / sort pill menus and the secondary actions. The optional filter row is
  its own card.
- Below it the three-column catalogue with 8 px gutters: left roots card
  (240 units, radius 14, 1 px `--rule`), centre thumbnail grid on `--ground`,
  right facts card (280 units, radius 14), and a 32 px status-bar card.
- Thumbnail: radius 10, `--card`, 1 px `--rule` outline, image `contain`; a
  decoded grid thumbnail fades in over `duration.fast`; caption row 6 px below
  with a mono contact-sheet frame number (`--fs-caption`,
  `--dim`, amber when selected), name at 12.5 `--secondary-text` and marks at
  12.5. Hover brightens the outline and the name; selected gets a 2 px
  `--accent` outline and a small round "grease-pencil" tick on the frame
  corner. Cards do not lift.
- Empty state: a 24 px `--fs-display` title over a single primary action, centered in the
  grid.

### 6.3 Export page

- Padded floating shell on `--ground`: 52 px top-bar card with the 20 px title and a mono count pill (`--fs-readout`),
  count pill, Close (secondary) and Export (primary); a 4 px rounded progress
  track sits between the top bar and the body.
- Left rail card of settings sections (320 units), centre proof on `--ground`,
  right output-strip card (240 units), 8 px gutters. Format chips use capsules.
  When a batch finishes, the strip opens with a completion readout: written
  count over total in `--fs-readout-lg` mono amber, with a caption breaking out
  skipped/failed outcomes. At the top of the strip an **Output** header names
  the recipe and its `format · bit depth · colour space` line with the output
  dimensions right-aligned, separated from the frame cells by a hairline, so a
  single-frame batch still says what will be written.

### 6.4 Overlays

- Menus and popovers: `--well`, radius 14, 1 px rule, shadow, 6 px padding,
  item height 34, radius 8.
- Dialogs: `--well`, radius 16, 1 px rule, shadow, 24 px padding; overlay is
  `rgba(0,0,0,.55)` with no blur. Enter rises 6 px and fades in 200 ms.
- Tooltips: `--well`, radius 8, 12.5 px meta text, enter 160 ms / exit 150 ms
  (fade with a 2 px settle).

### 6.5 Boot splash

Before the workspace is usable, a full-screen overlay on `--ground` (z-index
above everything else) shows the Safelight instrument as the opening screen:

- Centred identity: the ink-B mark `BromoilMark` (72 design px, `--brand-ink` plate, `--brand-paper` B, `--accent` lamp dot) above the drawn script wordmark `BromoilWordmark` (66 design px, `--text` strokes, the `i`'s tittle as an `--accent` dot), over the Latin eyebrow `FILM & PRINT STUDIO` (`--fs-badge` 600,
  0.14em, uppercase Latin only). The mark and wordmark are vector outlines (no font); a visually hidden `Bromoil` keeps the name in the status text tree.
- A miniature of the signature slider: a 6 px working lamp (2 s linear
  breathing), a 260 design-unit 4 px rail with nine 12.5 % ticks, a 10 × 18
  ivory fader with the `--lamp-glow` ring, and a 72 × 32 mono readout showing
  the stage percent (`000 → 035 → 075 → 100`). Ticks behind the current value
  light up; fill is `--accent` because loading is the live operation.
- Four real startup stages drive it: `starting` (Waking the darkroom…),
  `catalog` after `loadCatalog()` (Loading film and paper profiles…), `engine`
  after the host handshake (Starting the render engine…), and `ready` before
  the overlay leaves (Ready). Labels go through `tz()`.
- The overlay stays at least 650 ms, holds "Ready" for 220 ms, then fades out
  over `duration.exit` (150 ms) while the already-mounted workspace is revealed.
  A failed host skips the minimum and leaves at once so the failure banner is
  visible. The splash never plays again on an engine restart.
- `role="status"` with `aria-live="polite"` on the overlay; the instrument is
  `aria-hidden`, focus is never stolen. Reduced motion cuts the rail/fader
  transitions and the entrance rise; the working lamp keeps its breathing as
  an essential indicator.
- First paint before React mounts already matches `--ground`: the Tauri window
  `backgroundColor` is `#06080a` and `index.html` carries an inline
  `html, body { background: #06080a }` plus `<meta name="theme-color">`.

### 6.6 Window chrome (frameless)

The main Tauri window is frameless (`decorations: false`, `shadow: true`) so the
native title bar and native menu bar no longer break the Safelight card shell:

- Each module's top-bar card carries the chrome: Develop `.topbar`, Library
  `.library-top`, Export's `.topbar` all start with the **Bromoil menu** button
  (the drawn script wordmark at `--brand-wordmark-height`, its amber `i` dot,
  chevron) and end with the window controls. The standalone amber lamp dot is
  retired: the accent lives in the wordmark's `i` point. In compact density the
  wordmark hides and a 24 design px ink-B-and-lamp-dot mark (`BromoilMark`)
  takes its place. The accessible name stays `Bromoil menu` and a hidden
  `Bromoil` text node keeps the product name readable to tests.
- The Bromoil menu opens seven nested groups (File / Edit / View / Frame /
  Crop / Tool / Help) built from `app/menus.ts`; items show their shortcut hint
  right-aligned in mono `--fs-caption` `--dim`. Labels follow the language
  switch without reinstalling anything native.
- The flexible gap in each bar is the drag region: pressing it calls
  `startDragging()`, double-click toggles maximize/restore. It carries no
  hover or focus decoration.
- Window controls are 32 × 32 ghost buttons separated by a hairline:
  minimize, maximize/restore (icon swaps with the window state), close.
  Hover is `--pill-hover`; close hovers on `--danger-surface` with a
  `--danger` glyph. They hide in fullscreen and in the browser harness.
- The webview now owns every shortcut (no native accelerators): `keys.ts`
  handles all Ctrl chords including `Ctrl+Shift+O` and `Ctrl+Q`; single-key
  shortcuts stay labels only (trap 32).
- Trade-offs: a custom maximize button does not show the Windows 11 Snap
  Layouts flyout on hover; Win+Arrow / edge snapping still work. Borderless
  resizing, shadow and maximize state need a real-Tauri pass on Windows.
- Tauri checks happen at boot in the webview (`inTauri()`); the window starts
  on `--ground` with no white flash (section 6.5).

## 7. Components

Dimensions are design px; multiply by `--ui-scale` through the metric tokens.
Every state below is required; a component without hover, focus-visible,
pressed, disabled and reduced-motion states is not finished.

### 7.1 ScrubSlider — the signature control

Rebuilds `ScrubSlider` in `controls/controls.tsx` around the instrument
metaphor while keeping its gestures (`beginGesture` / `endGesture`, history
notes, Alt fine drag, Shift snap, double-click reset, typed value).

**Anatomy and metrics**

| Part | Spec |
|---|---|
| Row | 34 px tall, full row is the pointer target; label width `--param-label-width` in the right rail |
| Label | 14/500 `--text`; sublabel below at 12.5/450 `--dim`; disabled row at 0.4 opacity, reason tooltip |
| Track | 4 px tall, radius 2, `--rule-strong`; sits vertically centred across the full track width |
| Fill | From zero to value when zero is inside the range, else from the low end; `--accent`, radius 2 |
| Ticks | Below the track inside the same row: major ticks at 0 / 25 / 50 / 75 / 100 % (4 px tall), minor ticks every 12.5 % (2 px tall), 1 px wide, `--rule-strong`. Bipolar ranges mirror around zero |
| Zero detent | 1 px × 8 px tick in `--dim` at the zero position, drawn above ticks; becomes `--readout` while engaged |
| Gradient tracks | Temperature, tint and filter axes replace rail + fill with the existing semantic gradient at 4 px height; ticks, zero tick, blocked range and fader stay |
| Blocked range | 4 px band in `--rule-strong` at 85 % over the rail; values unchanged |
| Fader | 10 × 18 px, radius 3, `--knob`, `box-shadow: 0 1px 3px rgba(0,0,0,.55)`; centred on the value at rest |
| Value field | 72 × 32 px, radius 10, `--field`, 1 px `--rule`, mono 15/500 tabular, right aligned, 8 px right padding |

**States**

| State | Appearance |
|---|---|
| Rest | Rail `--rule-strong`, fill `--secondary-text` (neutral), fader `--knob`, value `--text` |
| Row hover | Fader 10 × 20; value field border `--dim` |
| Focus-visible | 2 px `--focus-ring` at 2 px offset around the focused rail or field |
| Scrubbing / focused row | Fader 12 × 20 with a 3 px `--lamp-glow` ring; fill becomes `--accent`; value field border `--accent`, value text `--readout`; glow may sit on the 6 px lamp dot if the row has one |
| Zero detent | Within ±4 px of the zero position (unless Alt is held) the fader settles on zero; the zero tick lights `--readout` and stays lit until the pointer leaves the zone. Parameters whose zero is not a meaningful default opt out |
| Typing | Field shows selected text; Enter commits, Esc restores; while focused the value turns `--readout` |
| Double-click / Enter reset | Value jumps to zero; the zero tick flashes once over `duration.flash` with a `--readout` / `--lamp-glow` halo, then settles; no motion of the fader or number |
| Disabled | Row at `--disabled-opacity`; tooltip with `reason`; no pointer capture |
| Reduced motion | Detent light appears instantly; all size transitions become cuts; pointer tracking is unchanged |

**Rules**

- Pointer position is 1:1 and linear: the fader and fill never ease or spring
  while dragging. Only fader size/colour, field border and tick colour
  transition (120–160 ms).
- Keyboard: focus the row, then ←/→ step, Shift+←/→ larger step, Alt fine,
  Home/End ends, double-click or Enter-on-zero resets. Typed values accept
  comma or dot. ARIA: `role="slider"`, `aria-label` from label,
  `aria-valuemin/max/now` plus `aria-valuetext` from the formatter.
- Snap, blocked range, gradient and `testId` props keep their names. New visual
  state hooks: `data-dragging`, `data-detent`.
- No spinning or animated numeric readout. `format()` output is shown as-is.

### 7.2 Buttons

| Variant | Size | Fill / ink | States |
|---|---|---|---|
| Primary | 32 h, radius 10, padding 0 14, 14/600 | `--accent` / `--on-accent` | hover `--accent-hover`; pressed `--accent-pressed` and scale .98 |
| Secondary | 32 h, radius 10, padding 0 14, 14/500 | `--pill`, 1 px `--control-border` / `--text` | hover `--pill-hover` and border `--dim`; pressed scale .98 |
| Ghost / icon | 32 × 32, radius 10 | transparent / `--secondary-text` | hover `--pill-hover`; active `--accent-soft` with `--accent` icon; pressed scale .98 |
| Destructive | as primary | `--danger` / `--on-danger` | confirm via hold-to-confirm (800 ms `duration.hold` fill) for irreversible actions |
| Disabled | any | 0.4 opacity | not focusable; reason tooltip where one exists |

One primary button per region (top bar, dialog, export page). Hover never
scales, lifts or glows. Toggle buttons (`原图` / Original in the top bar) are
rounded rectangles, not capsules; their active state is `--accent-soft` fill,
`--accent` border and text, weight 600 so the single solid amber primary stays
the Process action.

### 7.3 Segmented switch

The mode switch and short option groups (Library / Develop, Pre-Dev /
Post-Dev) use a capsule track (`radius-pill`, `--field`, 1 px `--rule`, 3 px
padding, 32 px tall), item 26 px tall, radius pill, padding 0 12, 14/500. The
active item is `--accent` with `--on-accent` 600 text; inactive labels are
`--secondary-text`, hover `--text`. Both the mode switch (`TabStrip`) and the rail's
`SegmentedSwitch` use the shared `SelectionIndicator` slide (a `spring`
morph), with the active button painting only its label colour and weight. Do
not use capsules for five tabs or long labels.

### 7.4 Tabs (rail tabs)

The five Darkroom tabs (Film, Scene, Masks, Presets, History) fit a 300 px
rail only as an **underline tab bar** at 14 px: 40 px tall, natural widths,
4 px horizontal padding, 4 px gap. Inactive 500 `--secondary-text`; hover
`--text`; active 600 `--text` with a 2 px `--accent` indicator that slides with
`spring.snappy`. No container fill, no capsules. Each tab keeps its accessible
tab semantics and the remembered selection. If a label overflows in any
supported language, shorten the label — do not shrink the type.

### 7.5 Fields, selects, checks

- **Text / number / search**: 32 px tall, radius 10, `--field`, 1 px
  `--rule`, 14/500 `--text`, 10 px horizontal padding; placeholder `--dim`;
  hover border `--dim`; focus border `--accent` plus ring. Unit
  fields are mono 15/500 tabular, 64 px wide unless they flex.
- **Value field in a slider**: as 7.1; right aligned, mono.
- **PillMenu / select**: 32 px tall, radius 10, min-width 120, `--field`,
  chevron 16 px; menu inherits the overlay spec. Selected item: `--accent-soft`
  fill, `--accent` check, `--text`.
- **Checkbox / radio**: 20 px visual control (32 px hit area), radius `--radius-sm` / pill, `--field` + 1 px
  `--rule`; checked fills `--accent` with `--on-accent` check. Label 14/500,
  optional meta 12.5 `--dim`.
- **Switch**: 36 × 20 track, radius pill; off `--rule-strong`, on `--accent`;
  thumb 16 px `--knob`, transform 120 ms.
- **Stepper / number + unit**: 32 px tall, value 14 mono, unit 12.5 `--dim`.

### 7.6 Cards, sections and rows

- **Card**: `--card`, 1 px `--rule`, radius 14, padding 16 (12 in dense rails).
  Cards never nest as boxed cards; inside a card, group with 1 px `--rule`
  dividers or `--well` inset wells.
- **Collapsible section**: header 36 px tall, 14/600 title, 16 px chevron that
  rotates 90°, optional count badge (11 mono `--dim`), hover `--text`. Body
  inset 16 px; collapse animates `grid-template-rows` with the discretised
  smooth spring (400 ms enter, 150 ms exit) via the Collapse primitive, never
  unmounts the DOM while closing.
- **List rows** (film, paper, presets): min-height 34, radius 8, padding 0 8–10;
  hover `--pill-hover`; selected `--accent-soft` with a 2 px inset `--accent`
  bar at the left, text stays `--text` (not accent-coloured). Disabled rows 0.4.
  The film and paper listboxes use one roving tab stop: Arrow keys, Home and
  End move focus, Enter and Space select. Export recipe rows are native buttons.
- **Settings clipboard groups**: inclusion checkboxes in two compact columns
  (18 px box, 12.5 px label, 32 px row hit area), not switches — six switches
  in a column outweighed the film and paper selection below. Checked state is
  still `--accent` with `--on-accent` tick.
- **History and the original**: history steps carry `unfiltered` when they
  show the camera original. A fresh frame opens as a single `Open` step
  (unfiltered); choosing a film — including the default stock that matches
  the placeholder params — starts a render step and leaves the original view.
  Undo to an unfiltered step sets the sidecar back to `unprocessed`, drops any
  film/full pass in flight, and puts the camera original back on the canvas;
  redo renders the chosen film again. A saved processed frame opens with
  `Original` (unfiltered) under `Open`, so undo can always take the film look
  off, and the scene-latitude reading clears whenever the `full` tier leaves.
  The History panel header carries real Undo and Redo icon buttons (disabled
  at the ends of the ledger, tooltip naming the destination step) plus an
  actions menu holding Clear the history; clearing the ledger no longer wears
  the undo arrow.
- **Facts block**: label 12.5 `--dim` over value 14/500 or mono readout 15.

### 7.7 Filmstrip

- A `--card` strip at `--filmstrip-height` (180 design units, min 150),
  radius 14, 1 px `--rule`, separated from the canvas by the 8 px gutter;
  horizontal scroll with a thin scrollbar.
- Contact-sheet frame cell: a head row above the image carries the frame
  number (two digits, mono `--fs-caption` `--dim`; `--accent` when selected),
  read from the roll's original order even when the strip is filtered or
  sorted, and the mark chip on the right (top-left of the cell). The image
  sits in a frame wrapper: radius 8, outline brighter on hover; selected frame
  gets a 2 px `--accent` outline, picked-only frames a 1 px `--rule-strong`
  outline; the selected frame number is `--accent`. The filename sits under
  the frame at 11.5 `--dim` and turns `--text` when selected. Cards never
  lift.
- Stars and pick/reject flags sit in the mark chip (11 px badge on a dark
  translucent pill); active marks are `--accent` (stars, pick) or
  `--danger`/`--hist-r` (reject). Drag, mark and filter interactions keep
  their current handlers.
- The strip's canvas fill mirrors `--card` (#0f1317) and says so; no
  sprocket-hole decoration, no tilting, no shadows.
- Empty state: a centered 12.5 px line; the container keeps its card so the
  layout does not jump.

### 7.8 Library

- Top bar: ModuleSwitch (capsule), search 32 px, filter PillMenus 32 px, and
  the secondary actions (Filters, Add folder, Refresh) at 32 px.
- Thumbnail cells per 6.2; names 12.5 `--secondary-text`, marks 12.5, root
  rows 34 px with meta 12.5 text and a mono caption count.
- Empty / scanning / error states use a 24 px `--fs-display` title inside the grid area with
  one primary action. The status bar carries the catalog count at 12.5.

### 7.9 Data displays (read-only)

- **Histogram**: plot background `--plot`, grid `--plot-grid`, channels per
  semantic tokens, 1 px axes in `--rule-strong`; container is a `--well` inset
  with radius 10. On the canvas it floats in the top-right corner as a
  `--scrim-floating` card (1 px `--rule`, `--radius-md`, `--shadow-menu`), with
  the tier badge below as a matching capsule. Data never animates with the chrome.
- **Canvas display**: the on-screen draw adds static half-step dither before
  quantising to 8 bits so smooth skies and paper gradients do not band;
  offscreen outputs (histogram, navigator, export proof) stay undithered.
  Clipping warnings draw as a diagonal hatch blending `--danger` (highlights) or
  `--hist-b` (shadows) over the picture instead of flat blocks, and the
  post-readback canvas redraw keeps the warning enabled. The preview and
  original textures upload level 0 with `LINEAR` and reuse same-size GPU
  allocations through `texSubImage2D`; mipmap generation is deliberately not
  on the interactive upload path (synchronous `generateMipmap` stalled slider
  frames). The canvas context is opaque and requests the high-performance
  adapter. Pixel readout uses a PBO + fence polled asynchronously instead of a
  blocking `readPixels` on the UI thread.
- **Latitude**: until the full frame can be measured, the latitude well shows a
  bordered `--plot` caption (`latitudeEmpty`) rather than an empty chart frame.
- **Navigator**: `--navigator-well` letterbox, view rectangle in
  `--selection-frame`; geometry follows canvas pixels, not `--ui-scale`.
- **Latitude bar**: tokens per 2.3; labels 12.5 `--dim`.
- **Masks overlay**: dashed `--accent` outline, handles in `--selection-frame`,
  8 px screen-constant handles; geometry unscaled.

### 7.10 Menus, dialogs, tooltips, feedback

- **Menus / context menus**: per 6.4; items 34 px tall with 18 px icons,
  shortcut hints right-aligned in mono 12.5 `--dim`; hover `--pill-hover`; checked or
  active item `--accent-soft` with an `--accent` check; separators 1 px
  `--rule` with 6 px vertical margin. Enter from `data-side` 200 ms, exit 150 ms.
- **Dialogs** (Settings, About, Shortcuts): per 6.4; title 20/600; description
  12.5 `--secondary-text`; body sections at least 12 px apart; footer
  right-aligned buttons with 8 px gap, primary last. Settings page tab list
  uses underline tabs (7.4).
- **Tooltips**: 12.5/450 `--text` on `--well`, radius 8, padding 6 10, 1 px
  `--rule`, 160 ms enter, 150 ms exit, offset 8 px. Not a substitute for
  labels; icon-only controls carry both tooltip and `aria-label`.
- **Kbd chips**: mono 11.5, min 20 px height, radius `--radius-xs`, `--field`, 1 px
  `--rule`, padding 0 5, `--secondary-text`.
- **Badges / chips / tags**: chips 24–28 px tall, capsule, 12.5/500, padding
  0 10; subtle = `--pill` + `--secondary-text`; accent = `--accent-soft` +
  `--accent`; solid = `--accent` + `--on-accent`; uppercase badges use
  `--fs-badge` 11/600 tracking .06em on Latin only. Tier badge follows the
  same shapes.
- **Copy feedback / toast**: inline icon swaps check ↔ copy in 160 ms and holds
  for 1.2 s (`duration.flash`); no page-level toasts for copy. Render errors
  stay in place with `--danger-surface` / `--danger-border` and 14/500 text.
- **Progress**: 4 px track `--rule-strong`, fill `--accent`, radius pill;
  determinate widths may animate; indeterminate uses `duration.pulse` linear.
  A numeric progress readout is mono `--fs-caption` `--dim`.
- **Working lamp**: 6 px `--accent` dot with a 10 px `--lamp-glow` halo next to
  the engine status while a render runs, and repeated on the canvas progress
  card so the card and status bar share one "working" signal; steady glow with
  `duration.pulse` linear, off otherwise. This is the only glow outside the
  slider fader.

### 7.11 Render scheduling and frame budget

- **Newest generation only**: a live/host render that has been superseded by
  a newer edit is cached for a later revisit but never painted or uploaded;
  intermediate film clicks no longer flash stale frames through the canvas.
- **Progress coalescing**: engine node-boundary progress events are merged to
  at most one store commit per 50 ms (`PROGRESS_INTERVAL_MS`), monotonic per
  render, and the canvas progress card is its own small subscriber so progress
  ticks never re-render the canvas surface.
- **Interactive preview budget (Phase 1.5)**: live edits draw at a capped
  interactive edge (`INTERACTIVE_MAX_EDGE = 1440`) through the rate controller;
  the first frame over `PREVIEW_SLOW_MS` (34 ms) immediately chooses the level
  whose pixel count targets `PREVIEW_TARGET_MS` (33 ms) instead of stepping
  down after three frames (a 1 s preview collapses straight to the 55 % level),
  and every landed live frame (drag, film click or settle) teaches the
  controller. The settle refine after quiet renders at the full viewport edge
  and clears the pending state; recovery up the levels still needs consecutive
  fast frames.
- **Full-refine yielding**: the original-resolution pass starts only after
  `FULL_UI_QUIET_MS` (650 ms) without drag/click/wheel/scroll/key input, no
  gesture in progress, no open menu/dialog or full-page overlay, the window
  visible, and no export running. Any user input while a full pass is running
  cancels it through the host progress id; it restarts after the quiet window.
  The render operation ends before the filmstrip thumbnail refresh so user
  activity during thumbnail encoding is not counted as a cancelled pass;
  `full.cancelRequested` / `full.canceledByUi` / `full.cancelMissed` distinguish
  a request from the host's actual `was_running` answer. `document.hidden` parks
  the pending pass until visibility returns.
- **Interactive hot path**: same-size preview uploads reuse GPU storage, mipmaps
  are off the hot path, output/histogram readback waits for interaction and
  render-progress quiet, tile notifications coalesce to one animation frame,
  and pixel sampling is non-blocking PBO + fence.
- **GL worker surface (Phase 2)**: with `workerRenderSupported()`, the canvas
  transfers its control to an `OffscreenCanvas` owned by a module Worker
  (`canvas/renderWorker.ts` + `renderProtocol.ts`/`renderWorkerClient.ts`).
  WebGL2 context creation, preview/original texture uploads, native tile array
  texture uploads, draws, `renderOutput` readback and PBO sampling all run off
  the UI thread; the main thread only posts compact `DrawState` and receives
  transferred output pixels. Tile fetches go host → transferable `ArrayBuffer`
  → worker LRU (`TILE_SLOTS + 8` cells); output and sample results return via
  promise. Boot is deferred one task so StrictMode's setup/cleanup cycle cannot
  transfer a canvas twice; `bromoil.renderWorker = 'off'` in localStorage or a
  WebView without `transferControlToOffscreen` uses the original main-thread
  `GLRenderer` on a fresh canvas. The main-thread tile cache LRU is one
  screenful (`TILE_SLOTS`, 64 MB) for the fallback. On the mock canvas the
  main-thread `surface.image` upload is ~0.6 ms with no upload long task, and
  histogram readback (`surface.output`) runs entirely in the worker.
- **Background full refine (Phase 3)**: `Host.renderTiles` sends
  `background: true`; the host scope lowers process priority (Windows
  `BELOW_NORMAL`, POSIX nice 10), halves the output-transform worker pool and
  yields 1 ms between engine nodes roughly every 16 ms so the window compositor
  keeps GPU/CPU slices. The scope restores every previous value on exit and
  non-background renders/exports keep full priority and threads; host smoke
  checks background vs foreground preview pixels agree within film-grain
  sampling noise (mean diff < 0.5, peak ≤ 8 8-bit steps).
- **Remote/SMB share (files and panels)**: Tauri file commands (`list_images`,
  `expand_paths`, `sidecar_load/save`, `sidecar_load_many`, `sidecar_remove`,
  `thumb_cache_read/write`, `store_read/write`, `path_exists`, `ensure_dir`)
  are async and run on blocking workers instead of the command/main thread.
  `list_images` performs one metadata query per directory entry and returns an
  exact `mtime_ns` stamp; thumbnail cache reads/writes and sidecar saves accept
  that folder-listing stamp, so they never stat the remote photo. The sidecar
  load path reads only the local keyed sidecar and skips legacy neighbour/rename
  recovery for UNC paths and mapped network drives; folder geometry prefetch is
  one local-only batch command. The frontend starts the selected frame's
  original preview (`thumbnail` with `cache_source: true`) alongside `open`
  (guarded against a superseded selection), and the host queues filmstrip
  thumbnails behind interactive requests. The host keeps a bounded 256 MB
  in-memory source LRU (path + size + mtime): the first open/preview reads the
  file once in 1 MB sequential chunks and open/decode, full-size refine,
  redecode, white-balance pick and frame previews decode from memory (LibRaw
  `open_buffer`); RAW thumbnails use one LibRaw open for metadata + embedded
  preview, raster thumbnail/decode read the file once, and no extra disk copy
  is made.
- **Instrumentation (Phase 0)**: `shared/perfTrace.ts` keeps a small event
  ring, per-name span aggregates (`gl.upload`, `gl.tiles`, `gl.output`,
  `canvas.draw`, `canvas.output`, `paint.delay`, `render.live`, `render.full`,
  `render.*.stale`, `ipc.unpack`, `ipc.roundtrip`, `main.longtask`), frame-gap
  health and `PerformanceObserver('longtask')` data. It is exposed as
  `window.__spk.perf` (`snapshot` / `reset` / `summary`) and a compact,
  path-free summary is appended to the copied diagnostics report as `trace=`
  together with a short `trail[...]` of recent notable events (long tasks,
  render start/end, stale drops, IPC, uploads, canvas output) and JS heap size
  where the WebView exposes `performance.memory`.

## 8. Motion

The tokens in `desktop/src/motion/tokens.ts` and `motion.css` are unchanged and
remain the only source of durations, curves and springs. No component carries
a literal duration.

| Interaction | Token | What moves |
|---|---|---|
| Hover, colour, border | `duration.fast` 160 ms, ease.standard | colour and opacity only |
| Press | `duration.instant` 120 ms | scale to 0.98 |
| Focus ring | `duration.instant` 120 ms | ring opacity |
| Segmented switch / tab indicator | `spring.morph` (visualDuration .42, bounce 0) via `SelectionIndicator` | indicator transform (both `TabStrip` and `SegmentedSwitch`) |
| Collapsible section | discretised `spring.smooth` (`--motion-ease-spring`, 400 ms enter / 150 ms exit) | `grid-template-rows` + opacity |
| Rail resize, filmstrip | discretised `spring.smooth` (`--motion-ease-spring`, 400 ms enter / 150 ms exit) | layout size + opacity |
| Module switch | `duration.standard` ease.enter | 8 px slide up + fade; replay on the keyed `.window` |
| Tooltip | `duration.fast` enter / `duration.exit` exit | fade + 2 px settle |
| Boot splash | `duration.standard` enter, `duration.considered` stage steps, `duration.exit` leave | 6 px rise + fade; rail/fader step to real boot stages; readout flashes once at ready |
| Menu / popover | `duration.standard` enter, `duration.exit` exit, ease.enter / ease.exit | opacity + slide from `data-side` |
| Dialog | `duration.standard` / `duration.exit` | 6 px rise + fade; overlay fade |
| Slider fader | `duration.instant` | size and ring only; position is 1:1 |
| Zero detent light | `duration.fast` | tick colour only |
| Copy feedback | `duration.fast`, hold `duration.flash` | icon swap |
| Hold-to-confirm | `duration.hold` 800 ms, linear | fill progress |
| Spinner / pulse / working lamp | `duration.spin` / `duration.pulse`, linear | rotation / opacity |
| Staggered list entrance | `stagger.item` .035 s capped at .3 s | transform + opacity only |
| History / preset row add or remove | `itemIn` / `itemOut` via `LayoutItem` | 4 px lift + fade in, fade out; siblings reposition, never resize |
| Press feedback (every clickable control, marks, chips, grid cells, filmstrip cells, clipboard toggles) | `duration.instant` | scale to 0.98 only while `:active`; never on hover |

Rules:

- Transform and layout animate with a spring; opacity, colour and filter with
  a tween. Springs are critically damped (`bounce: 0`); nothing bounces.
- Only `transform` and `opacity` animate, except where the layout change is
  the point: rails, filmstrip, collapsible sections, progress fill and the
  segmented indicator.
- Hover never scales or lifts; only `:active` scales, to 0.98.
- **Never animated**: the photograph, histogram, navigator, pixel readout,
  slider values and typed fields. `.editor.resizing` removes every ease while
  a handle is down.
- Exits are always shorter than the entrances they replace.
- Reduced motion has three layers: global CSS media query, `MotionConfig
  reducedMotion="user"`, and `useReducedFlag()` for imperative animation.
  Spinners, progress and the working lamp keep going — they carry "working".
- Travel distances (menu slide, dialog rise, module switch) stay 6–8 px at
  every `--ui-scale`; never multiply translate distances by the scale.

## 9. Content and localisation

- Every user-facing string goes through `t(key)` (`en.json` /
  `zh-Hans.json`) or `tz(english, chinese)`. Never a bare English literal.
- Brand, film, paper, camera and unit names stay English (existing rule).
- English UI copy is sentence case, short, verb-first for actions ("Process",
  "Export", "Add a number"); no exclamation marks. Chinese is concise and
  verb-first with no trailing punctuation on buttons.
- Units follow values with a 4 px gap in `--dim`, never inside the editable
  value field. Values use tabular numerals and the parameter's own formatter.
- New strings (slider hints, state descriptions, empty states) are added to
  both language tables in the same change. Existing shortcut and error copy
  is kept verbatim unless the underlying meaning changed.
- Language selection stays in Settings ▸ 界面 ▸ 语言 with Follow system /
  English / 简体中文.

## 10. Accessibility

- **Contrast**: all body text ≥ 4.5:1 against its actual surface; large text,
  icons and focus rings ≥ 3:1. Check `--dim` only on `--card`, `--well`,
  `--field` and `--ground`, never on `--pill-hover` at caption sizes.
- **Targets**: interactive controls are at least 32 × 32 design px; icons may
  look 18 px but the hit area is the full control. Where the visual glyph must
  stay smaller (the 20 px checkbox, status-bar stars/flags/filter/toggle, the
  library inspector stars) a transparent `::before` extends the hit area to
  32 × 32. Slider drag area is the whole 34 px row and the track spans the
  full available width.
- **Keyboard**: every action is reachable by Tab in reading order; focus ring
  visible on all controls; Esc closes menus, dialogs and restores typed
  values; arrow keys work on sliders, segments, tabs and menus as specified.
- **Slider semantics**: `role="slider"` with label, min, max, now and
  formatted `aria-valuetext`; disabled rows expose the reason via tooltip and
  description. Typed values are plain inputs and announce validation.
- **No colour-only states**: selection adds a ring or inset bar, active adds
  weight plus fill/indicator, errors add icon plus text.
- **Reduced motion**: all decorative transitions cut; state changes remain
  visible. No interaction depends on animation completing.
- **Text scaling**: the layout must survive manual scales up to 200 %. Labels
  truncate with ellipsis and a tooltip (`title`) rather than clipping or
  overlapping; parameter rows may wrap their sublabel, never their value.

## 11. 4K verification

Status after phase 5: items 2, 3 and 7 are enforced by
`desktop/src/styles/tokens.test.ts` and the e2e suite; Library, Develop,
Export, Settings and Shortcuts were screenshotted and reviewed at 3840×2160 @
100 %, 3840×2160 @ 150 % and 1920×1080 @ 100 % (mock host, no page overflow).
Items 1 (real photograph grid), 4 and 5 (manual 130–200 % scales) still need a
pass on real hardware.

The gate:

1. **Screens**: capture Library, Develop (left rail Film tab, right rail
   top), Export, Settings, Shortcuts on 3840×2160 @ 100 %, 3840×2160 @ 150 %
   and 1920×1080 @ 100 %. Compare side by side against the current build.
2. **Floor check**: grep the compiled CSS and component styles for `font-size`
   values that resolve below 11.5 px × scale (excluding canvas-rendered text);
   none allowed. No `px` font sizes in components — tokens only.
3. **Token check**: no hex colours outside `tokens.css`; the one documented
   canvas fill in `Filmstrip.tsx` is the exception. No literal durations.
4. **Measure**: body renders 24.1–24.5 physical px at 4K under Auto; caption
   ≥ 19.8 physical px; value field 72 × 32 design px; all targets ≥ 32.
5. **Overflow**: every rail tab, label and button fits in English and Chinese
   at scales 1.15, 1.75 and 2.0; 340 px right rail slider track holds ≥ 100
   design px.
6. **Interaction**: slider drag is 1:1 with no lag; detent engages and
   releases; double-click resets; keyboard and typed entry work; reduced
   motion respected; `.editor.resizing` disables transitions.
7. **Tests**: `npm run check`, unit tests (`uiScale.test.ts`,
   `motion/tokens.test.ts`), and `npm run test:e2e` pass; e2e selectors and
   keyboard shortcuts are unchanged.

## 12. Migration order

Each phase leaves the app buildable and is complete on its own. Phases 1–5
are implemented: the restyle, the floating-card shell, the contact-sheet
filmstrip frame numbers, the working lamp, the zero-tick flash, and the
cleanup (legacy aliases removed, contract folded here, README points at this
document).

| Phase | Scope | Files (primary) | Exit criteria |
|---|---|---|---|
| 1. Tokens and fonts | New colour, radius, spacing, type and metric tokens; Inter bundled with `@font-face`; legacy aliases kept temporarily | `desktop/src/styles/tokens.css`, `theme.css`, `base.css`, `desktop/src/assets/fonts/` | App builds; token tests pass; `uiScale.test.ts` expectations reviewed |
| 2. Primitives | Restyle `ScrubSlider` (ticks, detent, fader, value field), buttons, fields, selects, checks, switch, segmented control, tabs, menus, dialogs, tooltips, kbd, badges | `controls/controls.tsx`, `controls/icons.tsx`, `design/primitives/*`, `styles/components.css` | Motion gallery / component page shows every state at 4K; no literal values |
| 3. Shell and cards | Window gutter, top bar, status bar, rail cards, filmstrip card, resizer gutter hit area; Library header, thumbnail cards, facts card; Export cards | `features/develop/*`, `features/library/*`, `features/export/*`, `styles/workspace.css`, `styles/library.css` | Screens match section 6; collapsed-rail placeholder still renders |
| 4. Signature details | Zero detent feedback, contact-sheet filmstrip frame numbers, Library header and empty states, working lamp, copy feedback | same as phase 3 plus `features/develop/Filmstrip.tsx`, `canvas/*`, `motion/primitives/*` | 4K verification items 1–6 signed off |
| 5. Fold into the contract (done) | Replace `DESIGN.md` with this system (kept as a superseded history file), remove legacy aliases, update README link, fold the proposal into this document | `DESIGN.md`, `README.md`, `tokens.css`, `motion/motion.css`, `styles/components.css` | No legacy `--fs-*` aliases remain; docs describe the shipped UI |

**Old token → new token map** (historical, from phase 1/2):

| Old | New | Note |
|---|---|---|
| `--accent #5e6ad2` / `--accent-hover #828fff` | `#ff8a3d` / `#ffa15e` | `--on-accent` replaces white-on-accent text |
| `--accent-soft rgba(94,106,210,.16)` | `rgba(255,138,61,.14)` | |
| `--ground #050506`, `--card #0f1011`, `--well #141516`, `--pill #18191a`, `--field #141516` | new surface values | see 2.1 |
| `--rule #23252a`, `--rule-strong #34343a` | `#222a31`, `#36424d` | |
| `--fs-rail-title`, `--fs-left-section`, `--fs-right-section` | `--fs-section` (14) | titles grow from 10.5–12 to 14 |
| `--fs-body` (10.5) | `--fs-body` (14) | |
| `--fs-small` (9) | `--fs-meta` (12.5) or `--fs-caption` (11.5) | descriptions/meta vs captions |
| `--fs-action` (13.11) | `--fs-body` with weight 600 | buttons and mode pills |
| `--radius-sm/md/lg` 4 / 6 / 10 | 8 / 10 / 14, plus `--radius-xl` 16, `--radius-pill` | capsules allowed only per 5 |
| `--control-height` 14 | 32 | |
| `--row-height` 22 | 34 | |
| `--section-header` 26 | 36 | |
| `--header-height` 38 | 52 | |
| `--label-width` 84, `--param-label-width` 96, `--value-width` 44 | 120, 120, 72 | |
| `--left-width` 254, `--right-width` 288, `--filmstrip-height` 132 | 300, 340, 180 | design units, converted at render |
| `--knob #f7f8f8`, `--selection-frame #f7f8f8` | `#f3f2ec` | |
| `--export-chip #34343a` | (dropped; duplicate of `--pill`) | |
| `--on-selection #ffffff` | `--on-accent #1a0c04` | ink on amber fills |

New tokens introduced: `--readout`, `--on-accent`, `--accent-pressed`,
`--pill-hover`, `--focus-ring`, `--lamp-glow`, `--on-danger`,
`--danger-surface`, `--danger-border`, `--radius-xl`, `--radius-pill`,
`--space-*`, `--window-gutter`, `--status-height`, `--rail-header-height`,
`--slider-row-height`, `--icon-size`, `--fs-display`, `--fs-title`,
`--fs-section`, `--fs-meta`, `--fs-caption`, `--fs-badge`, `--fs-readout`,
`--fs-display` and `--fs-readout-lg`; phase 5 also added
`--control-border`, `--radius-xs`, `--shadow-*`, `--scrim-*`, `--text-shadow-*`
and `--grad-*`, and removed `--selection`, `--on-selection`, `--export-chip`.

## 13. Reference token sheet

`desktop/src/styles/tokens.css` is the reference sheet; it is short enough to
read directly and is no longer duplicated here (the earlier pasted copy drifted
from the shipped values). It holds:

- surfaces, ink, accent, state, semantic, shadow/scrim and `--grad-*` tokens;
- radius (`--radius-xs/sm/md/lg/xl`, capped; `--radius-pill`), spacing
  (`--space-2xs` … `--space-2xl`) and the type ramp (`--fs-display` … `--fs-readout`);
- metrics (`--window-gutter`, `--header-height`, `--control-height`,
  `--slider-row-height`, `--value-width`, …) and the design-unit widths.

Component stylesheets consume these tokens only; `styles/tokens.test.ts` fails
on literal hex/rgb colours outside `tokens.css`, unused spacing tokens, literal
border radii, raw calc font sizes or returning legacy aliases.

## 14. Decisions and alternatives

Adopted in this version of the specification; each can be revisited before
phase 2 without touching the rest of the system.

1. **One warm colour** — action, selection and live values all use safelight
   amber (`#ff8a3d`); readouts use its lighter tint `#ffc46b`. The alternative
   (Kodak yellow for navigation, orange only on sliders) was rejected because
   two warm accents compete in a dark UI.
2. **Floating cards, 8 px gutter** — rails, top bar, status bar, filmstrip,
   Library panels and Export panels are cards on the ground plane; the canvas
   stays a flat ground plane. The gutter is `--window-gutter` (8 × scale), so
   tightening it later is a one-token change.
3. **Inter is bundled** — required for consistent 4K Latin text and tabular
   figures. The system-font fallback remains complete, so removing the font
   file is a one-line change.
4. **Rail tabs are underline tabs, not capsules** — five labels at 14 px only
   fit an English 300 px rail as text tabs; capsules stay for short segmented
   controls, chips and tags.

## 15. Do not

- Use a font size below `--fs-caption` (11.5 px × scale), or reintroduce the
  old 9–10.5 px tokens or the removed `--fs-rail-title` / `--fs-left-section` /
  `--fs-right-section` / `--fs-small` / `--fs-action` aliases.
- Use a second accent colour, or a colour as decoration on the chrome; flood
  every rest-state slider with amber instead of marking only the active row.
- Put a capsule on a button (`action-pill` is `--radius-md`) or a list row.
- Write a literal colour, shadow, scrim or hex gradient in a component; use the
  `tokens.css` token (`--shadow-*`, `--scrim-*`, `--grad-*`).
- Rely on a 1.1:1 hover fill or a 1.8:1 control border; interactive boundaries
  stay at ≥ 3:1 and hover fills at ≥ 1.5:1 over their surface.
- Add gradients except the semantic slider tracks and the hue wheel.
- Put drop shadows or blur on cards, rails or panels; depth is for menus,
  dialogs, tooltips and the slider fader.
- Make capsules out of buttons, list rows or slider faders.
- Scale, lift or glow on hover; bounce or overshoot; loop anything except
  spin, pulse and the working lamp.
- Animate the photograph, histogram, navigator, pixel readout, slider values
  or the segmented knob's position with a tween (it uses a spring).
- Hard-code a hex value or a literal duration in a component; add a token
  instead. The one canvas fill in `Filmstrip.tsx` mirrors `--card` and says so.
- Multiply canvas overlay geometry or translation distances by `--ui-scale`.
- Ship an icon-only control without both a tooltip and an `aria-label`.
