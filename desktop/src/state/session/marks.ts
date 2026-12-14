// marks.ts — stars and flags. Library data, not edits: they go to the catalog
// (and a JSON fallback), never to the frame's sidecar.

import { MARK_DEFAULT, type FrameMark, type MarkFlag } from '@shared/library';
import { tz } from '../../i18n';
import { platform } from '../../platform';
import { get, set } from './store';

let markTimer: ReturnType<typeof setTimeout> | null = null;

function saveMarks() {
  if (markTimer) clearTimeout(markTimer);
  markTimer = setTimeout(() => {
    markTimer = null;
    void platform().storeWrite('Library', 'marks.json', get().marks).catch(() => {});
  }, 400);
}

/** The frames a mark applies to: the picked set, else the open one. */
export function markTargets(): string[] {
  const s = get();
  return s.picked.length ? s.picked : s.selection ? [s.selection] : [];
}

export function rateSelection(rating: number) {
  const targets = markTargets();
  if (!targets.length) return;
  const n = Math.max(0, Math.min(5, Math.round(rating)));
  const marks = { ...get().marks };
  for (const p of targets) marks[p] = { ...(marks[p] ?? MARK_DEFAULT), rating: n };
  set({ marks, status: n ? tz(`Rated ${n}`, `评为 ${n} 星`) : tz('Rating cleared', '已清除评级') });
  saveMarks();
  void platform().catalogSetMarks(targets, n, undefined).catch(() => {});
}

export function flagSelection(flag: MarkFlag) {
  const targets = markTargets();
  if (!targets.length) return;
  const marks: Record<string, FrameMark> = { ...get().marks };
  for (const p of targets) {
    const next = { ...(marks[p] ?? MARK_DEFAULT), flag };
    if (next.rating === 0 && next.flag === 'none') delete marks[p];
    else marks[p] = next;
  }
  set({
    marks,
    status: flag === 'pick' ? tz('Picked', '已标记保留') : flag === 'reject' ? tz('Rejected', '已标记排除') : tz('Flag cleared', '已清除旗标'),
  });
  saveMarks();
  void platform().catalogSetMarks(targets, undefined, flag).catch(() => {});
}
