# Bromoil Design System — Safelight（救灯）

> Status: **implemented** for the 4K interface redesign. The tokens, type
> ramp, bundled Inter, slider instrument (including the zero-tick flash),
> floating-card shell with 8 px gutters, contact-sheet filmstrip frame numbers,
> working lamp, controls, menus, dialogs, Library and Export are in the code.
> [`DESIGN.md`](../DESIGN.md) is the previous Linear-derived contract and is
> kept for history.
>
> The source of truth is `desktop/src/styles/tokens.css` plus
> `desktop/src/motion/tokens.ts`. This document is the reasoning behind those
> tokens and the rules components must follow.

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
| `--ground` | `#07090b` | window plane behind the cards and around the print |
| `--card` | `#0f1317` | rails, top bar, status bar, filmstrip, thumbnail cards |
| `--well` | `#14191e` | menus, popovers, dialogs, inset wells |
| `--pill` | `#1a2026` | controls at rest, secondary buttons |
| `--pill-hover` | `#222a32` | hover fill for pill-backed controls and list rows |
| `--field` | `#10151a` | inputs, value fields, search |
| `--rule` | `#222a31` | card outlines and dividers |
| `--rule-strong` | `#36424d` | slider rail, control borders, stronger separators |
| `--rule-region` | `#1b232a` | seams inside a card |
| `--plot` | `#0a0d10` | histogram plot and chart wells |
| `--plot-grid` | `#222a31` | chart grid |
| `--plot-mid-grey` | `#36424d` | chart mid-grey reference |
| `--navigator-well` | `#030405` | navigator letterbox |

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
| `--export-chip` | `#1a2026` | chip surface on the export page |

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
  of a segmented control, the active tab indicator, slider fill, selected-card
  ring, focus ring, live marks. Nowhere else.
- **Readout** is used only while a value is being dragged or edited, and for
  the zero tick during a detent. At rest the value sits in `--text`.
- **Selection frame and knob** stay paper white; they belong to the print and
  the hand, not to the brand.
- **Gradients** exist only on semantic tracks (temperature, tint, filter axes)
  and the hue wheel. No chrome gradients.
- **Danger** never decorates; if it is red, something is being destroyed or
  failed.
- Text contrast: body ink on any surface ≥ 4.5:1; large text and icons ≥ 3:1;
  accent fill always carries `--on-accent`, danger fill carries `--on-danger`.
- A state is never signalled by colour alone: pair it with a fill, a bar, an
  icon or a weight change.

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
| `--fs-readout` | 15 mono | 500 | 1.2 | 0 | slider values, pixel readout, status facts |
| `--fs-readout-lg` | 20 mono | 500 | 1.2 | 0 | export dimensions, big counts |

- **Hard floor: `--fs-caption` (11.5 px).** No 9 px, 10 px or 10.5 px text
  anywhere; the legacy `--fs-small` alias maps to `--fs-meta` until removed.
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

- **Radii**: `--radius-sm` 8 (chips, kbd, small wells), `--radius-md` 10
  (buttons, inputs, selects, thumbnails), `--radius-lg` 14 (cards, rails, top
  bar, filmstrip, menus), `--radius-xl` 16 (dialogs), `--radius-pill` 999
  (segmented tracks, tags, switches, progress). Buttons and list rows are
  never capsules.
- **Borders**: card outline 1 px `--rule`; secondary buttons 1 px `--rule`;
  inputs 1 px `--rule`, hover `--rule-strong`, focus `--accent` plus the ring;
  divider 1 px `--rule`.
- **Shadows** belong only to overlays (menus, dialogs, tooltips), the slider
  fader, and the working lamp. Cards, rails and panels never cast shadows.
  No frosted or blurred panel backgrounds.
- **Icons**: 18 px box, 1.75 px stroke, round caps and joins, colour inherits
  `currentColor`. 16 px only inline with 12.5 px text. Active marks (star,
  flag) are filled. Every icon-only control needs `aria-label` and a tooltip.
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
- Thumbnail: radius 10, `--card`, 1 px `--rule` outline, image `contain`;
  caption row 6 px below with name at 12.5 `--secondary-text` and marks at
  12.5. Hover brightens the outline and the name; selected gets a 2 px
  `--accent` outline. Cards do not lift.
- Empty state: a 20 px title over a single primary action, centered in the
  grid.

### 6.3 Export page

- Padded floating shell on `--ground`: 52 px top-bar card with the 20 px title,
  count pill, Close (secondary) and Export (primary); a 4 px rounded progress
  track sits between the top bar and the body.
- Left rail card of settings sections (320 units), centre proof on `--ground`,
  right output-strip card (240 units), 8 px gutters. Format chips use capsules.

### 6.4 Overlays

- Menus and popovers: `--well`, radius 14, 1 px rule, shadow, 6 px padding,
  item height 34, radius 8.
- Dialogs: `--well`, radius 16, 1 px rule, shadow, 24 px padding; overlay is
  `rgba(0,0,0,.55)` with no blur. Enter rises 6 px and fades in 200 ms.
- Tooltips: `--well`, radius 8, 12.5 px meta text, enter 160 ms.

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
| Rest | Rail `--rule-strong`, fill `--accent`, fader `--knob`, value `--text` |
| Row hover | Fader 10 × 20; value field border `--rule-strong` |
| Focus-visible | 2 px `--focus-ring` at 2 px offset around the focused rail or field |
| Scrubbing | Fader 12 × 20 with a 3 px `--lamp-glow` ring; fill stays `--accent`; value field border `--accent`, value text `--readout`; glow may sit on the 6 px lamp dot if the row has one |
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
| Secondary | 32 h, radius 10, padding 0 14, 14/500 | `--pill`, 1 px `--rule` / `--text` | hover `--pill-hover`; pressed scale .98 |
| Ghost / icon | 32 × 32, radius 10 | transparent / `--secondary-text` | hover `--pill`; active `--accent-soft` with `--accent` icon; pressed scale .98 |
| Destructive | as primary | `--danger` / `--on-danger` | confirm via hold-to-confirm (800 ms `duration.hold` fill) for irreversible actions |
| Disabled | any | 0.4 opacity | not focusable; reason tooltip where one exists |

One primary button per region (top bar, dialog, export page). Hover never
scales, lifts or glows.

### 7.3 Segmented switch

The mode switch and short option groups (Library / Develop, Pre-Dev /
Post-Dev) use a capsule track (`radius-pill`, `--field`, 1 px `--rule`, 3 px
padding, 32 px tall), item 26 px tall, radius pill, padding 0 12, 14/500. The
active item is `--accent` with `--on-accent` 600 text; inactive labels are
`--secondary-text`, hover `--text`. The mode switch uses the shared
`SelectionIndicator` slide (`spring.snappy`); the rail's `SegmentedSwitch`
swaps its active class in place and can adopt the indicator later. Do not use
capsules for five tabs or long labels.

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
  hover border `--rule-strong`; focus border `--accent` plus ring. Unit
  fields are mono 15/500 tabular, 64 px wide unless they flex.
- **Value field in a slider**: as 7.1; right aligned, mono.
- **PillMenu / select**: 32 px tall, radius 10, min-width 120, `--field`,
  chevron 16 px; menu inherits the overlay spec. Selected item: `--accent-soft`
  fill, `--accent` check, `--text`.
- **Checkbox / radio**: 20 px control, radius 6 / pill, `--field` + 1 px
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
  rotates 90°, optional count badge (11 mono `--dim`), hover `--well`. Body
  inset 16 px; collapse animates `grid-template-rows` with `spring.smooth`
  (Collapse primitive), never unmounts the DOM while closing.
- **List rows** (film, paper, presets): min-height 34, radius 8, padding 0 10;
  hover `--pill`; selected `--accent-soft` with a 2 px inset `--accent` bar at
  the left, text stays `--text` (not accent-coloured). Disabled rows 0.4.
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
- Empty / scanning / error states use a 20 px title inside the grid area with
  one primary action. The status bar carries the catalog count at 12.5.

### 7.9 Data displays (read-only)

- **Histogram**: plot background `--plot`, grid `--plot-grid`, channels per
  semantic tokens, 1 px axes in `--rule-strong`; container is a `--well` inset
  with radius 10. Data never animates with the chrome.
- **Navigator**: `--navigator-well` letterbox, view rectangle in
  `--selection-frame`; geometry follows canvas pixels, not `--ui-scale`.
- **Latitude bar**: tokens per 2.3; labels 12.5 `--dim`.
- **Masks overlay**: dashed `--accent` outline, handles in `--selection-frame`,
  8 px screen-constant handles; geometry unscaled.

### 7.10 Menus, dialogs, tooltips, feedback

- **Menus / context menus**: per 6.4; items 34 px tall with 18 px icons,
  shortcut hints right-aligned in mono 12.5 `--dim`; hover `--pill`; checked or
  active item `--accent-soft` with an `--accent` check; separators 1 px
  `--rule` with 6 px vertical margin. Enter from `data-side` 200 ms, exit 150 ms.
- **Dialogs** (Settings, About, Shortcuts): per 6.4; title 20/600; description
  12.5 `--secondary-text`; body sections at least 12 px apart; footer
  right-aligned buttons with 8 px gap, primary last. Settings page tab list
  uses underline tabs (7.4).
- **Tooltips**: 12.5/450 `--text` on `--well`, radius 8, padding 6 10, 1 px
  `--rule`, 160 ms enter, 150 ms exit, offset 8 px. Not a substitute for
  labels; icon-only controls carry both tooltip and `aria-label`.
- **Kbd chips**: mono 11.5, min 20 px height, radius 6, `--field`, 1 px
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
  the engine status while a render runs; steady glow with `duration.pulse`
  linear, off otherwise. This is the only glow outside the slider fader.

## 8. Motion

The tokens in `desktop/src/motion/tokens.ts` and `motion.css` are unchanged and
remain the only source of durations, curves and springs. No component carries
a literal duration.

| Interaction | Token | What moves |
|---|---|---|
| Hover, colour, border | `duration.fast` 160 ms, ease.standard | colour and opacity only |
| Press | `duration.instant` 120 ms | scale to 0.98 |
| Focus ring | `duration.instant` 120 ms | ring opacity |
| Segmented switch / tab indicator | `spring.snappy` (visualDuration .26, bounce 0) | indicator transform |
| Collapsible section, rail resize, filmstrip | `spring.smooth` / `spring.morph` | layout size, opacity of content |
| Module switch | `spring.snappy` for transform, `duration.standard` for opacity | 8 px slide up + fade; replay on the keyed `.window` |
| Menu / popover | `duration.standard` enter, `duration.exit` exit, ease.enter / ease.exit | opacity + slide from `data-side` |
| Dialog | `duration.standard` / `duration.exit` | 6 px rise + fade; overlay fade |
| Slider fader | `duration.instant` | size and ring only; position is 1:1 |
| Zero detent light | `duration.fast` | tick colour only |
| Copy feedback | `duration.fast`, hold `duration.flash` | icon swap |
| Hold-to-confirm | `duration.hold` 800 ms, linear | fill progress |
| Spinner / pulse / working lamp | `duration.spin` / `duration.pulse`, linear | rotation / opacity |
| Staggered list entrance | `stagger.item` .035 s capped at .3 s | transform + opacity only |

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
  look 18 px but the hit area is the full control. Slider drag area is the
  whole 34 px row and the track spans the full available width.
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

Before the redesign is called done:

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

Each phase leaves the app buildable and is complete on its own. Phases 1–4
are implemented: the restyle, the floating-card shell, the contact-sheet
filmstrip frame numbers, the working lamp and the zero-tick flash. Phase 5
(folding the contract, removing legacy aliases) is the cleanup step.

| Phase | Scope | Files (primary) | Exit criteria |
|---|---|---|---|
| 1. Tokens and fonts | New colour, radius, spacing, type and metric tokens; Inter bundled with `@font-face`; legacy aliases kept temporarily | `desktop/src/styles/tokens.css`, `theme.css`, `base.css`, `desktop/src/assets/fonts/` | App builds; token tests pass; `uiScale.test.ts` expectations reviewed |
| 2. Primitives | Restyle `ScrubSlider` (ticks, detent, fader, value field), buttons, fields, selects, checks, switch, segmented control, tabs, menus, dialogs, tooltips, kbd, badges | `controls/controls.tsx`, `controls/icons.tsx`, `design/primitives/*`, `styles/components.css` | Motion gallery / component page shows every state at 4K; no literal values |
| 3. Shell and cards | Window gutter, top bar, status bar, rail cards, filmstrip card, resizer gutter hit area; Library header, thumbnail cards, facts card; Export cards | `features/develop/*`, `features/library/*`, `features/export/*`, `styles/workspace.css`, `styles/library.css` | Screens match section 6; collapsed-rail placeholder still renders |
| 4. Signature details | Zero detent feedback, contact-sheet filmstrip frame numbers, Library header and empty states, working lamp, copy feedback | same as phase 3 plus `features/develop/Filmstrip.tsx`, `canvas/*`, `motion/primitives/*` | 4K verification items 1–6 signed off |
| 5. Fold into the contract | Replace `DESIGN.md` with this system, remove legacy aliases, update README link, delete or archive this proposal | `DESIGN.md`, `README.md`, `tokens.css` | No legacy `--fs-*` aliases remain; docs describe the shipped UI |

**Old token → new token map** (for phase 1/2):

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
| `--export-chip #34343a` | `#1a2026` | |
| `--on-selection #ffffff` | `--on-accent #1a0c04` | ink on amber fills |

New tokens introduced: `--readout`, `--on-accent`, `--accent-pressed`,
`--pill-hover`, `--focus-ring`, `--lamp-glow`, `--on-danger`,
`--danger-surface`, `--danger-border`, `--radius-xl`, `--radius-pill`,
`--space-*`, `--window-gutter`, `--status-height`, `--rail-header-height`,
`--slider-row-height`, `--icon-size`, `--fs-display`, `--fs-title`,
`--fs-section`, `--fs-meta`, `--fs-caption`, `--fs-badge`, `--fs-readout`,
`--fs-readout-lg`.

## 13. Reference token sheet

Target content of `desktop/src/styles/tokens.css` after phase 1. Metrics are
scaled where noted; widths and filmstrip height are design units.

```css
:root {
  color-scheme: dark;
  --ui-scale: 1.15;

  /* Surfaces */
  --ground: #07090b;
  --card: #0f1317;
  --well: #14191e;
  --pill: #1a2026;
  --pill-hover: #222a32;
  --field: #10151a;
  --rule: #222a31;
  --rule-strong: #36424d;
  --rule-region: #1b232a;
  --plot: #0a0d10;
  --plot-grid: #222a31;
  --plot-mid-grey: #36424d;
  --navigator-well: #030405;

  /* Ink */
  --text: #f3f2ec;
  --secondary-text: #c3cad1;
  --dim: #8b96a1;

  /* Accent and state */
  --accent: #ff8a3d;
  --accent-hover: #ffa15e;
  --accent-pressed: #f0782c;
  --accent-soft: rgba(255, 138, 61, 0.14);
  --on-accent: #1a0c04;
  --readout: #ffc46b;
  --focus-ring: rgba(255, 138, 61, 0.75);
  --lamp-glow: rgba(255, 138, 61, 0.45);
  --selection: #ff8a3d;
  --on-selection: #1a0c04;
  --selection-frame: #f3f2ec;
  --knob: #f3f2ec;
  --export-chip: #1a2026;

  /* Data and semantic colour */
  --latitude-inside: #8b96a1;
  --latitude-inside-edge: #c3cad1;
  --latitude-beyond: #2a333b;
  --hist-r: #e8524e;
  --hist-g: #62c462;
  --hist-b: #5d7de8;
  --hist-y: #bdbdbd;
  --danger: #e8524e;
  --on-danger: #1a0705;
  --danger-surface: #2a1215;
  --danger-border: #5c1f24;
  --disabled-opacity: 0.4;

  /* Radius */
  --radius-sm: calc(8px * var(--ui-scale));
  --radius-md: calc(10px * var(--ui-scale));
  --radius-lg: calc(14px * var(--ui-scale));
  --radius-xl: calc(16px * var(--ui-scale));
  --radius-pill: 999px;

  /* Spacing */
  --space-2xs: calc(2px * var(--ui-scale));
  --space-xs: calc(4px * var(--ui-scale));
  --space-sm: calc(6px * var(--ui-scale));
  --space-md: calc(8px * var(--ui-scale));
  --space-lg: calc(12px * var(--ui-scale));
  --space-xl: calc(16px * var(--ui-scale));
  --space-2xl: calc(24px * var(--ui-scale));

  /* Type ramp */
  --fs-display: calc(24px * var(--ui-scale));
  --fs-title: calc(20px * var(--ui-scale));
  --fs-section: calc(14px * var(--ui-scale));
  --fs-body: calc(14px * var(--ui-scale));
  --fs-meta: calc(12.5px * var(--ui-scale));
  --fs-caption: calc(11.5px * var(--ui-scale));
  --fs-badge: calc(11px * var(--ui-scale));
  --fs-readout: calc(15px * var(--ui-scale));
  --fs-readout-lg: calc(20px * var(--ui-scale));

  /* Metrics (design units stored unscaled: 300, 340, 180) */
  --left-width: 300px;
  --right-width: 340px;
  --filmstrip-height: 180px;
  --window-gutter: calc(8px * var(--ui-scale));
  --header-height: calc(52px * var(--ui-scale));
  --status-height: calc(32px * var(--ui-scale));
  --rail-header-height: calc(48px * var(--ui-scale));
  --section-header: calc(36px * var(--ui-scale));
  --row-height: calc(34px * var(--ui-scale));
  --slider-row-height: calc(34px * var(--ui-scale));
  --row-inset: calc(16px * var(--ui-scale));
  --label-width: calc(120px * var(--ui-scale));
  --param-label-width: calc(120px * var(--ui-scale));
  --value-width: calc(72px * var(--ui-scale));
  --control-height: calc(32px * var(--ui-scale));
  --icon-size: calc(18px * var(--ui-scale));

  /* Families: Inter is bundled; Chinese falls back to the system CJK face. */
  --font-ui: 'Inter', 'Segoe UI Variable Text', 'Segoe UI', 'Noto Sans',
    'Cantarell', 'Ubuntu', 'DejaVu Sans', 'Noto Sans CJK SC',
    'Source Han Sans SC', 'Microsoft YaHei UI', 'Microsoft YaHei',
    'PingFang SC', system-ui, sans-serif;
  --font-mono: 'Cascadia Mono', 'Consolas', 'DejaVu Sans Mono',
    'Noto Sans Mono', ui-monospace, monospace;

  /* Migration only: remove as components adopt the new ramp (phase 5). */
  --fs-rail-title: var(--fs-section);
  --fs-left-section: var(--fs-section);
  --fs-right-section: var(--fs-section);
  --fs-small: var(--fs-meta);
  --fs-action: var(--fs-body);
}
```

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
  old 9–10.5 px tokens in new code.
- Use a second accent colour, or a colour as decoration on the chrome.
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
