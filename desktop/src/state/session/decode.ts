// decode.ts — the white-balance decode: the host decodes the file again and
// the frame re-renders with the same params.
//
// A decode is the slow part of an open, so it is debounced: a drag decodes
// once it settles, and any full render that was coming is cancelled first
// because it would show the old decode.

import { decodeWire, isRawPath } from '@shared/whiteBalance';
import { host } from '../../host/client';
import { tz } from '../../i18n';
import { noteError } from './errors';
import { sendMasksForSession } from './masks';
import { REDECODE_DELAY_MS, runtime } from './runtime';
import { cancelActiveRender, requestPrint } from './scheduler';
import { get, set } from './store';

/** Whether this host can re-decode (it lists `redecode` in `hello.methods`). */
export function hostRedecodes(methods: readonly string[] | undefined): boolean {
  return !!methods?.includes('redecode');
}

export function scheduleRedecode() {
  if (runtime.decodeTimer) clearTimeout(runtime.decodeTimer);
  // Whatever full render was coming or already running would show the old decode.
  if (runtime.fullTimer) {
    clearTimeout(runtime.fullTimer);
    runtime.fullTimer = null;
  }
  cancelActiveRender('full');
  runtime.wantedGen++;
  runtime.decodeTimer = setTimeout(() => void redecodeNow(), REDECODE_DELAY_MS);
}

async function redecodeNow() {
  runtime.decodeTimer = null;
  const s = get();
  const sid = s.engineSession;
  if (!sid || !s.selection) return;
  const wire = decodeWire(s.sidecar.decode, isRawFrame());
  const key = JSON.stringify(wire);
  if (!wire || key === runtime.sentDecode || !hostRedecodes(s.hello?.methods)) {
    void requestPrint();
    return;
  }
  set({ redecoding: true, status: tz('Decoding with the new white balance…', '正在以新的白平衡解码…') });
  try {
    const r = await host().redecode(sid, wire);
    if (get().engineSession !== sid) return;
    runtime.sentDecode = key;
    set({
      nativeSize: { width: r.width, height: r.height },
      sourceSize: r.source_width && r.source_height ? { width: r.source_width, height: r.source_height } : { width: r.width, height: r.height },
      metadata: r.metadata ?? get().metadata,
      status: '',
    });
    if (get().sidecar.masks.length) await sendMasksForSession();
    void requestPrint();
  } catch (e) {
    noteError(tz('White balance', '白平衡'), e);
  } finally {
    set({ redecoding: false });
  }
}

function isRawFrame(): boolean {
  const s = get();
  if (s.frameKind) return s.frameKind === 'raw';
  return !!s.selection && isRawPath(s.selection);
}
