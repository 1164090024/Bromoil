// frameQueue.ts — coalesce high-rate pointer updates to at most one apply per
// display frame. The newest value always wins; flush() applies a queued value
// synchronously so a pointer-up commit never reads a value one frame behind.

export interface FrameScheduler {
  request(callback: () => void): number;
  cancel(handle: number): void;
}

export interface FrameQueue<T> {
  push(value: T): void;
  /** Apply the latest pending value now, cancelling its scheduled frame. */
  flush(): void;
  /** Drop a pending value without applying it. */
  cancel(): void;
}

const browserScheduler: FrameScheduler = {
  request: (callback) => (typeof requestAnimationFrame === 'function' ? requestAnimationFrame(() => callback()) : setTimeout(callback, 16) as unknown as number),
  cancel: (handle) => {
    if (typeof cancelAnimationFrame === 'function') cancelAnimationFrame(handle);
    else clearTimeout(handle);
  },
};

export function createFrameQueue<T>(apply: (value: T) => void, scheduler: FrameScheduler = browserScheduler): FrameQueue<T> {
  let handle: number | null = null;
  let pending = false;
  let latest!: T;

  const run = () => {
    handle = null;
    if (!pending) return;
    pending = false;
    apply(latest);
  };

  return {
    push(value) {
      latest = value;
      pending = true;
      if (handle === null) handle = scheduler.request(run);
    },
    flush() {
      if (handle !== null) {
        scheduler.cancel(handle);
        handle = null;
      }
      if (!pending) return;
      pending = false;
      apply(latest);
    },
    cancel() {
      if (handle !== null) {
        scheduler.cancel(handle);
        handle = null;
      }
      pending = false;
    },
  };
}
