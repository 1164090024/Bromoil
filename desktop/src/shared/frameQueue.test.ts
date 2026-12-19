import { describe, expect, it } from 'vitest';
import { createFrameQueue, type FrameScheduler } from './frameQueue';

function manualScheduler() {
  let next = 1;
  const callbacks = new Map<number, () => void>();
  const scheduler: FrameScheduler = {
    request(cb) {
      const id = next++;
      callbacks.set(id, cb);
      return id;
    },
    cancel(id) {
      callbacks.delete(id);
    },
  };
  const frame = () => {
    const due = [...callbacks.values()];
    callbacks.clear();
    for (const cb of due) cb();
  };
  return { scheduler, frame, size: () => callbacks.size };
}

describe('frame queue', () => {
  it('applies only the newest value once per frame', () => {
    const a = manualScheduler();
    const applied: number[] = [];
    const q = createFrameQueue<number>((v) => applied.push(v), a.scheduler);
    q.push(1);
    q.push(2);
    q.push(3);
    expect(a.size()).toBe(1);
    expect(applied).toEqual([]);
    a.frame();
    expect(applied).toEqual([3]);
    expect(a.size()).toBe(0);

    q.push(4);
    a.frame();
    expect(applied).toEqual([3, 4]);
  });

  it('flush applies the latest value synchronously and cancels the frame', () => {
    const a = manualScheduler();
    const applied: number[] = [];
    const q = createFrameQueue<number>((v) => applied.push(v), a.scheduler);
    q.push(5);
    q.push(6);
    q.flush();
    expect(applied).toEqual([6]);
    expect(a.size()).toBe(0);
    a.frame();
    expect(applied).toEqual([6]);
  });

  it('does not apply a value after cancel', () => {
    const a = manualScheduler();
    const applied: number[] = [];
    const q = createFrameQueue<number>((v) => applied.push(v), a.scheduler);
    q.push(7);
    q.cancel();
    a.frame();
    expect(applied).toEqual([]);
    expect(a.size()).toBe(0);
  });
});
