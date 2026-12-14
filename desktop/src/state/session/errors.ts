// errors.ts — one shape for a failed host call, wherever it happens.

import { HostCallError } from '../../host/client';
import { tz } from '../../i18n';
import { platform } from '../../platform';
import { set } from './store';

export function noteError(op: string, e: unknown) {
  const msg = e instanceof HostCallError ? `${e.message} (${e.code})` : e instanceof Error ? e.message : String(e);
  platform().log('error', `${op}: ${msg}`);
  set({ lastError: `${op}: ${msg}`, status: tz(`${op} failed: ${msg}`, `${op} 失败：${msg}`) });
}
