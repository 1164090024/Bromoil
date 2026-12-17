# Engine memory / large-image probe (B4)

Date: 2026-12-17. Scope: answer whether the Android port's engine-memory
lessons require a change here **now**. No engine execution code was changed
by this probe.

## Method

```
python3 tools/perf_probe.py \
  --host build/linux/engine/host/spektralab-host \
  --resources build/linux/engine/resources
```

Input: `samples/DSC_2328.NEF`, 19,580,416 bytes, SHA-256
`ee4494c1d68af37fc3bcf896f71adaed4c7290bb4a0bdc5a9a3c841ac3065ada`,
6064 × 4040 (24.5 MP). Params: defaults plus `grain_seed=12345`,
`glare_active=false`. Device: **llvmpipe (LLVM 20.1.2, 256 bits, CPU)**,
Vulkan, 128 MiB storage range lifted by the CPU probe. Single run — a probe,
not a benchmark.

## Numbers (host timings; RSS not sampled here)

| phase | wall | host engine ms | image | pool frame high-water | pool total | persistent total |
|---|---:|---:|---|---:|---:|---:|
| open (full decode) | 1.50 s | decode 942 ms, open 562 ms | 6064×4040 | — | 0 | 298 MB |
| default live | 1.08 s | 1067 ms | 1600×1065 | 677 MB | 1.02 GB | 339 MB |
| default full | 6.90 s | 6617 ms | 6064×4040 | 1.77 GB | 2.58 GB | 633 MB |
| striped live (same session) | 0.41 s | 396 ms | 1600×1065 | 768 MB | 2.58 GB | 633 MB |
| striped full | 6.83 s | 6582 ms | 6064×4040 | 2.06 GB | 2.88 GB | 633 MB |

Pool numbers are the pool's allocated capacity; `frame_high_water_bytes` is
the live frame high-water. They are not process RSS.

## Findings

- **Frame high-water scales with frame size**, consistent with the Android
  note that whole-frame residency, not dispatch count, is the wall. At
  24.5 MP the full frame high-water was 1.77 GB and persistent state after
  the render ~633 MB (two cached negatives: live 24.4 MB + full 314.4 MB,
  source 294 MB).
- **`striped` did not reduce memory here** (it raised full high-water from
  1.77 GB to 2.06 GB) and full render time was unchanged. The faster striped
  live was a cached-negative reuse, not a like-for-like cold comparison; do
  not quote it as a speedup.
- **`striped` stays off by default.** Nothing in this run justifies changing
  the default or enabling it in the frontend.
- **`DiskCheckpoint` remains Apple-only** (`disk_checkpoint.hpp` / `.cpp` and
  the film path are guarded by `#ifdef __APPLE__`). On Windows/Linux a grain
  edit still re-runs the film chain; at 24.5 MP full that is ~6.6 s on lavapipe.
  This is a candidate for a real-GPU measurement, not a change made today.
- **Pool retention is real**: after full render the pool holds ~1.95 GB of
  free/intermediate capacity. `spk_memory_report`/idle trim exist; an explicit
  trim after a batch export is a possible host follow-up, but the earlier idle
  trim probe showed re-fault cost on quiet machines, so it should be measured
  against a soft budget rather than always called.

## Real-GPU 45 MP probe (Windows, AMD Radeon RX 9070)

Same script on Windows with `build/host-win-x64/spektralab-host.exe`. Synthetic
45 MP input: 8192 × 5461 RGB PNG, 6,385,025 B, SHA-256
`bb3ab60163dea960fb8dd438bb9f85420b2a4bd974db7c703eebec91753a934a`
(not a camera RAW; this measures the render memory path, not LibRaw).

| phase | wall | host engine ms | size | pool frame high-water | pool total | persistent total | memory_report total |
|---|---:|---:|---|---:|---:|---:|---:|
| open (PNG) | 0.27 s | decode 211 ms, open 266 ms | 8192×5461 | — | 0 | 541 MB | 541 MB |
| default live | 0.38 s | 377 ms | 1600×1066 | 1.16 GB | 1.74 GB | 582 MB | 1.74 GB |
| default full | 0.64 s | 465 ms | 8192×5461 | 3.23 GB | 4.61 GB | 1.12 GB | 4.61 GB |
| striped full | 0.57 s | 394 ms | 8192×5461 | 3.76 GB | 5.14 GB | 1.12 GB | 5.14 GB |

The 45 MP full render's engine memory report peaks at **4.61 GB**
(3.23 GB frame high-water in the pool + 1.12 GB persistent), under the PLAN R7
6 GB bound. This is `memory_report` total, not sampled process RSS.

### Real RAW quick check (same RX 9070)

`DSC_2328.NEF` (6064×4040, 24.5 MP) on the Windows host: first full render
0.62 s, repeat full render 0.27 s, full render after `grain_amount` change
0.26 s; after the sequence `memory_report` total 2.47 GB (persistent 612 MB,
pool 1.86 GB). Grain edits are not a bottleneck at 24.5 MP on this GPU, so
there is still no case for porting `DiskCheckpoint` without a 45 MP RAW sample.

## Decision gate

- **No engine change this round.** R7 at 44.7 MP synthetic on the RX 9070 is
  within 6 GB. `striped` saves ~0.07 s on full but raises frame high-water by
  ~0.53 GB, so the default stays unchanged.
- `DiskCheckpoint` stays Apple-only; a real 45 MP RAW grain-edit measurement
  is still the input needed before deciding whether to port it.
- Any engine change must keep `tools/regress.py` byte-identical on its
  platform baseline (`f8b18883eccf055f` Linux / `bb3631b295f5f4c1` Windows).
