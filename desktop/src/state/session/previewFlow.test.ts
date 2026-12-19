import { describe, expect, it } from 'vitest';
import {
  PREVIEW_EDGE_QUANTUM,
  PREVIEW_FAST_MS,
  PREVIEW_LEVELS,
  PREVIEW_MIN_EDGE,
  PREVIEW_SLOW_MS,
  PreviewFlow,
  quantizePreviewEdge,
} from './previewFlow';

describe('the preview rate controller', () => {
  it('reacts on the first slow frame with a level sized to the frame budget', () => {
    const f = new PreviewFlow();
    expect(f.scale()).toBe(1);
    // 60 ms at 100 % aims at the 33 ms budget: sqrt(33/60) ≈ 0.74 -> 70 % level.
    f.onFrame(60);
    expect(f.scale()).toBe(PREVIEW_LEVELS[1]);
    expect(f.interactiveEdge(1440)).toBeLessThan(1440);
  });

  it('collapses straight to the floor on a one-second render', () => {
    const f = new PreviewFlow();
    expect(f.onFrame(1000)).toBe(true);
    expect(f.scale()).toBe(PREVIEW_LEVELS[0]);
    expect(f.interactiveEdge(1440)).toBeGreaterThanOrEqual(PREVIEW_MIN_EDGE);
    expect(f.interactiveEdge(1440)).toBeLessThan(1440);
  });

  it('steps down further while frames stay slow', () => {
    const f = new PreviewFlow();
    f.onFrame(60);
    expect(f.scale()).toBe(PREVIEW_LEVELS[1]);
    f.onFrame(60);
    expect(f.scale()).toBe(PREVIEW_LEVELS[0]);
  });

  it('steps back up when the average is comfortably fast', () => {
    const f = new PreviewFlow();
    // Force down first.
    for (let i = 0; i < 4; i++) f.onFrame(80);
    expect(f.scale()).toBeLessThan(1);
    const down = f.level();
    // A long run of fast frames raises the level again (the EMA takes time to fall).
    for (let i = 0; i < 40; i++) f.onFrame(8);
    expect(f.level()).toBe(PREVIEW_LEVELS.length - 1);
    expect(f.level()).toBeGreaterThan(down);
    expect(f.scale()).toBe(1);
  });

  it('holds in the dead band between fast and slow thresholds', () => {
    const f = new PreviewFlow();
    f.onFrame((PREVIEW_FAST_MS + PREVIEW_SLOW_MS) / 2);
    f.onFrame((PREVIEW_FAST_MS + PREVIEW_SLOW_MS) / 2);
    f.onFrame((PREVIEW_FAST_MS + PREVIEW_SLOW_MS) / 2);
    expect(f.scale()).toBe(1);
  });

  it('clamps one catastrophic sample but still reaches the floor', () => {
    const f = new PreviewFlow();
    f.onFrame(1000);
    expect(f.ema()).toBeLessThanOrEqual(220);
    expect(f.scale()).toBe(PREVIEW_LEVELS[0]);
  });

  it('has a floor at 55 % and a minimum viewport edge', () => {
    const f = new PreviewFlow();
    for (let i = 0; i < 40; i++) f.onFrame(120);
    expect(f.scale()).toBe(PREVIEW_LEVELS[0]);
    expect(f.interactiveEdge(1440)).toBeGreaterThanOrEqual(PREVIEW_MIN_EDGE);
    expect(f.interactiveEdge(900)).toBeGreaterThanOrEqual(PREVIEW_MIN_EDGE);
    expect(f.interactiveEdge(600)).toBe(600);
  });

  it('quantises drag edges into stable buckets', () => {
    const f = new PreviewFlow();
    for (let i = 0; i < 4; i++) f.onFrame(80);
    const edge = f.interactiveEdge(2000);
    expect(edge % PREVIEW_EDGE_QUANTUM).toBe(0);
    expect(edge % 8).toBe(0);
    expect(edge).toBeLessThan(2000);
    // A tiny wobble in the viewport does not move it.
    expect(f.interactiveEdge(2004)).toBe(edge);
    expect(quantizePreviewEdge(1450, 1440)).toBe(1440);
    expect(quantizePreviewEdge(1000, 1440)).toBe(960);
  });

  it('resets on a new photograph and forgets clean', () => {
    const f = new PreviewFlow();
    for (let i = 0; i < 4; i++) f.onFrame(80);
    f.markClean(true);
    expect(f.scale()).toBeLessThan(1);
    expect(f.interactiveClean()).toBe(false);
    f.reset();
    expect(f.scale()).toBe(1);
    expect(f.ema()).toBe(0);
    expect(f.interactiveClean()).toBe(false);
  });

  it('skips the refine only when a complete frame is on screen', () => {
    const f = new PreviewFlow();
    expect(f.interactiveClean()).toBe(false);
    f.markClean(true);
    expect(f.interactiveClean()).toBe(true);
    // Stepping down clears it: the on-screen frame is no longer the whole one.
    for (let i = 0; i < 4; i++) f.onFrame(80);
    expect(f.interactiveClean()).toBe(false);
  });

  it('only fades a clearly coarser frame', () => {
    expect(PreviewFlow.worthCrossFade(0, 100)).toBe(false);
    expect(PreviewFlow.worthCrossFade(100, 100)).toBe(false);
    expect(PreviewFlow.worthCrossFade(84, 100)).toBe(true);
    expect(PreviewFlow.worthCrossFade(85, 100)).toBe(false);
    expect(PreviewFlow.worthCrossFade(90, 100)).toBe(false);
  });
});
