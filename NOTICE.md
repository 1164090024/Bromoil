# NOTICE

Bromoil is an unofficial fork. It is not affiliated with, endorsed by, or
supported by SpektraLab, spektrafilm, bromoil.com, or any film or paper
manufacturer.

## Upstream chain

```
andreavolpato/spektrafilm (Python reference; GPL-3.0-or-later; profiles CC BY-SA 4.0)
  └─ JamesQiu2005/SpektraLab (macOS app + C++/Metal engine; GPL-3.0-or-later)
       └─ Bromoil (this repository; GPL-3.0-or-later)
```

The engine, its kernels, the film and paper profiles, the print LUTs and the
desktop application are derived from SpektraLab at the commit recorded in
`vendor/UPSTREAM.md`. The upstream copyright notices are kept in the files and
in `license/NOTICE.md`.

## What this repository changes

- Renames the product to Bromoil and changes the application identity: a drawn
  script wordmark with an amber lamp dot on the `i` in the top-left menu and
  splash, and an ink-B-and-lamp-dot app icon.
- Vendors `engine/`, `desktop/` and `license/` at a pinned commit; adds a sync
  procedure and build/verification notes.
- Verifies builds and renders on Windows and Linux hardware, and records the
  results in `PLAN.md` and `docs/`.
- Builds LibRaw with OpenMP for its own tile loops (Nikon HE unpack, AHD
  demosaic), which shortens RAW open time without changing a pixel; the
  option is `SPEKTRALAB_LIBRAW_OPENMP`.

It does not alter the material model or the profile data.

## Third-party components

| component | licence | how it is used |
|---|---|---|
| SpektraLab engine and desktop | GPL-3.0-or-later | compiled in |
| spektrafilm profiles and print LUTs | CC BY-SA 4.0 | data files in `engine/resources/` |
| LibRaw 0.23.0-Snapshot202611 | LGPL-2.1 (of LGPL-2.1 / CDDL-1.0) | linked into the RAW helper, a separate process |
| volk | MIT | Vulkan loader |
| GCC OpenMP runtime (libgomp) | GPL-3.0-or-later WITH GCC-exception-3.1 | LibRaw's tile loops; linked statically into the host |
| stb_image, stb_image_write, stb_truetype | public domain / MIT | decode and encode |
| Vulkan-Headers | Apache-2.0 OR MIT | compile time only |
| Tauri 2 and plugins | MIT / Apache-2.0 | desktop shell |
| React, Radix UI, d3-zoom, i18next, zustand | MIT / ISC | desktop interface |
| Yellowtail (font outlines) | Apache-2.0 | Bromoil wordmark, drawn as vectors |
| Kaushan Script (font outlines) | SIL OFL 1.1 | B in the Bromoil app icon, drawn as vectors |

Full texts ship in `license/` and in each installed package, and the About
dialog reads them from there.
