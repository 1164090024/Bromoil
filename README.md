# Bromoil

A film and print simulator for Windows and Linux. Open a RAW, pick a film and a
paper, and get a physically modelled print — spectral film and paper profiles,
grain, halation, DIR couplers, the enlarger's filter pack — then export 16-bit
files with an embedded profile.

Bromoil is an unofficial, GPL-3.0 fork of
[SpektraLab](https://github.com/JamesQiu2005/SpektraLab), which is a fork of
[spektrafilm](https://github.com/andreavolpato/spektrafilm) by Andrea Volpato.
The engine, the 28 film and paper profiles, the print LUTs and most of the
desktop application are theirs. This repository renames the product, verifies
it on Windows and Linux, and ships it.

> The name is borrowed from the bromoil printing craft. Bromoil is a film and
> print simulator, not a bromoil printing tool.

## Status

Pre-release. The upstream engine and desktop app are vendored at
`cb4a6ef` (2026-12-10, SpektraLab 2.4.3). Linux targets are Ubuntu 24.04 and
Rocky Linux 10 (EPEL for the window's WebKitGTK); Windows 10 22H2 and 11 on
x64. The canvas is sRGB 8-bit in v1. What is being built, why, and what
remains is in [`PLAN.md`](PLAN.md).

## Layout

| path | what |
|---|---|
| `engine/` | C++20 render engine, C ABI, Vulkan backend, LibRaw helper, `spektralab-host`, resources, tests |
| `desktop/` | Tauri 2 + TypeScript editor; talks to the host over `desktop/HOST-PROTOCOL.md` |
| `license/` | GPL-3.0, CC BY-SA profiles, upstream notice |
| `vendor/UPSTREAM.md` | the exact upstream commit vendored here, and the sync policy |
| `docs/DESIGN-SAFELIGHT.md` | the interface design system (implemented through phase 5): Safelight tokens, type, sliders, components, motion, Chinese rules; `DESIGN.md` is the superseded contract kept for history |
| `tools/` | build and verification scripts |
| `PLAN.md` | scope, milestones, gates, risks |

## Build

Linux (Ubuntu 24.04):

```bash
engine/build-linux.sh --test      # deps, Vulkan host, CTest, host smoke
```

Windows: see `engine/WINDOWS.md` for the native MinGW gate, and
`engine/LINUX_WINDOWS.md` for the cross-build the packaged app uses.

The desktop app:

```bash
cd desktop
npm ci
npm run dev                       # Tauri; needs a staged host, see engine/LINUX_WINDOWS.md
npm run dev:mock                  # frontend only, against the TypeScript mock host
```

Packaging (`desktop/scripts/package.mjs`) refuses to run without a staged host.

## Licence

GPL-3.0-or-later. Film and paper profiles and print LUTs are CC BY-SA 4.0;
LibRaw is LGPL-2.1, used as a separate helper. See [`NOTICE.md`](NOTICE.md)
and `license/`.
