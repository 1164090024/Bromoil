# Bromoil design system (previous contract — superseded)

> **Superseded by [docs/DESIGN-SAFELIGHT.md](docs/DESIGN-SAFELIGHT.md).** The
> shipped interface now uses the Safelight system: graphite cards, safelight
> amber, a 14 px type ramp and the ticked slider. Where this file differs from
> Safelight, Safelight wins. This file is kept for history.

The interface follows the **Linear** design language from
[awesome-design-md](https://github.com/VoltAgent/awesome-design-md): a
near-black canvas, charcoal panels separated by one-pixel hairlines, one
lavender accent, and tight, quiet typography. The accent and the hairlines do
the structural work; the photograph supplies the colour. Nothing in a
component carries a literal colour that could come from `theme.css`.

This file is the contract for the interface.
`desktop/src/styles/tokens.css` holds the visual tokens (layered into
`theme.css`); components consume them.

## Surfaces

| token | value | role |
|---|---|---|
| `--ground` | `#050506` | the space around the print (canvas, export page) |
| `--card` | `#0f1011` | rails, top bar, dialogs |
| `--well` | `#141516` | menus, raised wells |
| `--pill` | `#18191a` | controls at rest, hover fills |
| `--field` | `#141516` | inputs and value fields |
| `--rule` | `#23252a` | hairlines inside a panel |
| `--rule-strong` | `#34343a` | control borders, slider tracks |
| `--rule-region` | `#191a1b` | the seam between a rail and the canvas |
| `--navigator-well` | `#010102` | the navigator's letterbox |

## Ink and accent

| token | value | role |
|---|---|---|
| `--text` | `#f7f8f8` | primary text |
| `--secondary-text` | `#d0d6e0` | secondary text |
| `--dim` | `#8a8f98` | captions, inactive controls, placeholders |
| `--accent` | `#5e6ad2` | focus, selection, the active mode, one primary action |
| `--accent-hover` | `#828fff` | accent hover |
| `--accent-soft` | `rgba(94,106,210,.16)` | selected list rows |
| `--selection-frame` | `#f7f8f8` | the compare handle and crop frame |
| `--knob` | `#f7f8f8` | slider knobs |
| `--disabled-opacity` | `0.4` | disabled controls |

Semantic colours stay semantic: the histogram keeps red/green/blue, the
temperature and tint tracks keep their gradients, and the host-failure banner
keeps its red-tinted surface (`#2a1215` / `#5c1f24`). They are the only places
besides the accent where colour is allowed.

## Type

`--font-ui` starts with `Inter` (Linear's face) and falls back to the platform
sans; Chinese is carried by `Noto Sans CJK SC` / `Source Han Sans SC` /
`Microsoft YaHei UI`. Nothing is bundled.

| token | size | use |
|---|---|---|
| `--fs-rail-title` | 12 × `--ui-scale` | rail headers |
| `--fs-left-section` | 12 × `--ui-scale` | left section titles |
| `--fs-right-section` | 10.5 × `--ui-scale` | right section titles |
| `--fs-body` | 10.5 × `--ui-scale` | body and controls |
| `--fs-small` | 9 × `--ui-scale` | captions, values, badges |
| `--fs-action` | 13.11 × `--ui-scale` | mode pills |

Weights are 500 for labels and controls, 600 for section titles and dialog
titles. Titles carry `letter-spacing: -0.005em`; Chinese text never gets more
negative tracking than that. Everything scales with the interface setting
(100 / 115 / 130 %).

## Shape

Radii are `--radius-sm` 4px (fields, chips, list rows), `--radius-md` 6px
(controls, pills, segmented switches) and `--radius-lg` 10px (menus). There
are no capsules: the old 999px pills became rounded rectangles.

- **Mode pills** (配光 / 原图): transparent with a `--rule-strong` border at
  rest; the active one is filled with `--accent` and white text.
- **Primary buttons** are the accent; secondary buttons are `--pill` with a
  hairline border. One primary action per dialog.
- **Selected list rows** (film, paper) use `--accent-soft` with a 2px inset
  accent bar, not a solid fill.
- **Menus** are `--well` with a hairline and a soft drop shadow; hover is a
  `--pill` fill, not accent.
- **Focus** is a 2px `rgba(94,106,210,.75)` ring at 2px offset.
- Shadows appear only on menus, dialogs, the tooltip and the slider knob.

## Motion

Motion acknowledges a state change; it never decorates the photograph. The
tokens live in `desktop/src/motion/tokens.ts` (framer-motion reads them) and are
mirrored for CSS in `desktop/src/motion/motion.css`; `tokens.test.ts` fails when
the two sides drift.

| token | value | use |
|---|---|---|
| `duration.instant` | 120ms | press, checkbox, switch, focus |
| `duration.fast` | 160ms | hover, colour, tooltip, badge swap |
| `duration.standard` | 200ms | panels, menus, dialogs (default) |
| `duration.exit` | 150ms | leaving; always shorter than entering |
| `duration.considered` | 400ms | a large panel, chart or layout shift |
| `duration.spin` / `pulse` / `flash` | 1.5s / 2s / 1.2s | loops (`linear`) and one-shot highlights |
| `duration.hold` | 800ms | hold-to-confirm fill (JS only) |
| `ease.enter` | `cubic-bezier(.16,1,.3,1)` | entering and settling |
| `ease.standard` | `cubic-bezier(.22,1,.36,1)` | inside a screen |
| `ease.exit` | `cubic-bezier(.7,0,.84,0)` | leaving |
| `ease.inOut` | `cubic-bezier(.65,0,.35,1)` | back-and-forth |
| `spring.snappy` / `smooth` / `morph` | 0.26 / 0.4 / 0.42s | transforms only, always `bounce: 0` |

Rules:

- Transform and layout animate with a spring; opacity, colour and filter with a
  tween. A spring on opacity overshoots past 1 and the frame is dropped.
- Only `transform` and `opacity` animate; layout properties are limited to the
  rails, the filmstrip, the collapsible sections and the progress bar, where the
  layout change is the point.
- Nothing bounces, nothing loops except `spin` / `pulse` (with `linear`). An exit
  is always shorter than the entrance it replaces.
- The photograph, histogram, navigator, pixel readout and slider values never
  animate. A drag is 1:1; `.editor.resizing` removes every ease while a handle
  is down.
- Hover never scales or lifts; only `:active` scales, and only to 0.98.
- Menus enter from their own side (`data-side`), a dialog rises 6px, and a
  section collapses with `grid-template-rows` rather than an uncollapsed DOM.
- Reduced motion has three layers: the global CSS query, `MotionConfig`
  (`reducedMotion="user"`), and `useReducedFlag()` for imperative animation.
  Spinners and progress keep running; they carry "in progress".
- No literal duration or curve in a component: use a token. The legacy
  `--motion-1..3` / `--ease-*` aliases are migration scaffolding and go away.

## Display scale

`--ui-scale` is the single multiplier for the chrome. The setting is **Auto**
by default; Auto targets a physical width of about 2200 px, so the same panel
gets a larger multiplier at 100 % OS scaling than at 150 %:

```text
scale = clamp(physicalWidth / (2200 × devicePixelRatio), 1.15, 2.0)
```

- 4K 3840×2160 @ 100 % → 175 %; @ 150 % → 115 %.
- 5K 5120×3200 @ 100 % → 200 %; @ 150 % → 155 %; @ 200 % → 115 %.
- Manual scales remain available at 100 / 115 / 130 / 150 / 175 / 200 %.

The rails and the filmstrip store **design units**, not CSS pixels: a stored
254 is 254 × `--ui-scale` on screen, and the Resizer divides the pointer delta
by the scale. The photograph, canvas overlays' geometry and the histogram data
never scale. The first run opens maximized; `tauri-plugin-window-state` restores
the user's geometry afterwards. `data-density` (`compact` / `regular` / `wide`)
is derived from `innerWidth / scale` and may tighten the bars on narrow windows.

## Workspace

The window has two modules, switched in the top bar or with **G** and **D**:

- **Library** is the catalog: a search and filter bar, the roots on the left,
  a virtualised grid of thumbnails in the middle (the frame's facts on the
  right), and a status line. Double-click opens a frame in Develop, with its
  folder as the filmstrip.
- **Develop** is the darkroom: a left rail (film, paper, scene), the canvas
  with its top bar, a right adjustments rail, the filmstrip (or a filmstrip
  placeholder) and a status bar. The two
rails and the filmstrip have drag handles (5px, `cursor: col-resize` /
`row-resize`); the widths and the filmstrip height are CSS px stored in
`ui2.settings`, clamped on load, and a double-click on a handle resets it.
The handles are also `role="separator"` and take arrow keys.

- The left rail's header is **Darkroom**, with five tabs under it: **Film**
  (navigator, clipboard, film, print), **Scene** (film edge, date back, crop,
  enlarger), **Masks** (local adjustments), **Presets** (named looks) and
  **History** (the open frame's edit steps, newest first; a row jumps to that
  state). The tab is remembered.
- The crop tool draws the chosen guide (thirds, golden ratio, centre or none).
- The develop window has a full-width top bar: the module switch stays at the
  same x/y as in the Library, then the actions are grouped as file (open,
  export), tools (select, crop), view (original, before/after, zoom) and the
  primary **Process** action; the document's facts live in the status bar.
- The status bar shows the engine's line on the left and the frame's facts on
  the right, and its chevron shows or hides the filmstrip. A click copies it.
  While the pointer is over the print it also shows the displayed sRGB pixel.
- The status bar carries the frame's marks (five stars, pick and reject) and a
  funnel that filters the filmstrip by stars/flag and orders it by name, date
  or rating. The filmstrip's thumbnails carry the same marks.
- Clipping warnings (**J**, or the warning button in the view group) paint
  clipped highlights red and shadows blue: a diagnostic, not a colour.
- The camera white balance has a picker beside it; the crosshair then takes one
  canvas click and the host solves the Temperature/Tint from that spot.
- Local adjustments are linear and radial masks (up to 8): a dashed accent
  shape with white handles on the canvas, a stops slider, feather, opacity and
  invert in the Masks tab. Disabled masks keep their shape for editing.

## Chinese

Every user-facing string goes through `t(key)` (the table, `en.json` /
`zh-Hans.json`, 264 keys) or `tz(english, chinese)` (kept at the point of use).
Brand, film, paper, camera and unit names stay English by the original
localisation rule. The language selector is Settings ▸ 界面 ▸ 语言 with
Follow system / English / 简体中文, persisted with the other settings.

## Do not

- Put a colour on the chrome that the photograph is judged against; the accent
  is for state, never decoration.
- Add gradients except the semantic ones already in the sliders and the hue
  wheel.
- Reintroduce capsules, 1px-high frosted headers, or drop shadows on panels.
- Hard-code a hex value in a component; add a token to `theme.css` instead. The
  one canvas fill in `Filmstrip.tsx` mirrors `--card` and says so.
