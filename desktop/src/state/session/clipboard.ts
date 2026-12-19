// clipboard.ts — Copy / Paste / Sync of settings between frames.
//
// A paste writes *settings, not solved numbers*: the target meters its own
// exposure and fits its own Scene Placement (`placementNeedsFit`). Frames that
// are not open are written straight to their sidecars.

import { applyClip, clipChanges, type SettingsClip } from '@shared/clipboard';
import { jsonEqual, normalizePositiveFilm } from '@shared/params';
import { decodeSidecar, encodeSidecar, newSidecar } from '@shared/sidecar';
import { tz } from '../../i18n';
import { baseName, platform } from '../../platform';
import { scheduleRedecode } from './decode';
import { setParams } from './edits';
import { get, set } from './store';

export function copySettings() {
  const s = get();
  if (!s.selection || !s.clipboardGroups.length) return;
  set({
    clipboard: { groups: s.clipboardGroups, settings: s.sidecar, sourceName: baseName(s.selection) },
    status: tz(`Copied ${s.clipboardGroups.length} groups from ${baseName(s.selection)}.`, `已从 ${baseName(s.selection)} 拷贝 ${s.clipboardGroups.length} 组设置。`),
  });
}

async function pasteOffline(clip: SettingsClip, path: string): Promise<boolean> {
  const raw = await platform().sidecarLoad(path).catch(() => null);
  const loaded = raw ? decodeSidecar(raw) : newSidecar();
  const catalog = get().catalog;
  const loadedParams = normalizePositiveFilm(loaded.params, catalog.isPositive(loaded.params.filmStock));
  const target = loadedParams === loaded.params ? loaded : { ...loaded, params: loadedParams };
  if (!clipChanges(clip, target)) return false;
  const applied = applyClip(clip, target);
  const params = normalizePositiveFilm(applied.params, catalog.isPositive(applied.params.filmStock));
  const next = params === applied.params ? applied : { ...applied, params };
  const frame = get().frames.find((f) => f.path === path);
  const stamp = frame ? { size: frame.size, mtime_ns: frame.mtime_ns } : undefined;
  await platform().sidecarSave(path, encodeSidecar({ ...next, state: next.state === 'processed' ? 'stale' : next.state }), stamp);
  return true;
}

export async function pasteSettings() {
  const s = get();
  const clip = s.clipboard;
  if (!clip || !s.selection || s.batchExporting) return;
  const targets = s.picked.length ? s.picked : [s.selection];
  let written = 0;
  for (const p of targets) if (p !== s.selection && (await pasteOffline(clip, p))) written++;
  if (targets.includes(s.selection) && clipChanges(clip, get().sidecar)) {
    const next = applyClip(clip, get().sidecar);
    setParams(() => next.params);
    const decodeMoved = !jsonEqual(next.decode, get().sidecar.decode);
    set({ sidecar: { ...get().sidecar, decode: next.decode, placementNeedsFit: next.placementNeedsFit } });
    if (decodeMoved) scheduleRedecode();
    written++;
  }
  set({
    status:
      written === 0
        ? tz('Nothing to paste — the frames already have these settings.', '无需粘贴——这些照片已经是这些设置。')
        : tz(`Pasted ${clip.groups.length} groups onto ${written} frames.`, `已将 ${clip.groups.length} 组设置粘贴到 ${written} 张照片。`),
  });
}

export async function syncSettings() {
  const s = get();
  if (s.batchExporting || !s.selection) return;
  const clip = { groups: s.clipboardGroups, settings: s.sidecar, sourceName: baseName(s.selection) };
  let written = 0;
  for (const p of s.picked) if (p !== s.selection && (await pasteOffline(clip, p))) written++;
  set({ status: tz(`Synced to ${written} frames.`, `已同步到 ${written} 张照片。`) });
}
