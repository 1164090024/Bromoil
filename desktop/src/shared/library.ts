// library.ts — the frame marks (stars, picks) and the view over a folder:
// which frames the filmstrip shows and in what order. Kept pure so the rules
// are testable without the store or the platform.

export type MarkFlag = 'none' | 'pick' | 'reject';

export interface FrameMark {
  rating: number;
  flag: MarkFlag;
}

export const MARK_DEFAULT: FrameMark = { rating: 0, flag: 'none' };

export type SortOrder = 'name' | 'date' | 'rating';
export const SORT_ORDERS: SortOrder[] = ['name', 'date', 'rating'];

/** The catalog adds an insertion order on top of the filmstrip's three. */
export type CatalogSort = SortOrder | 'added';
export const CATALOG_SORTS: CatalogSort[] = ['name', 'date', 'rating', 'added'];

export interface LibraryView {
  /** 0 shows every rating; 1..5 hide frames below it. */
  minRating: number;
  flag: MarkFlag | 'all';
  sort: SortOrder;
}

export const LIBRARY_VIEW_DEFAULT: LibraryView = { minRating: 0, flag: 'all', sort: 'name' };

export interface LibraryFile {
  path: string;
  name: string;
  mtime_ms?: number;
}

export function decodeMarks(raw: unknown): Record<string, FrameMark> {
  const out: Record<string, FrameMark> = {};
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return out;
  for (const [path, value] of Object.entries(raw as Record<string, unknown>)) {
    if (!value || typeof value !== 'object') continue;
    const o = value as Record<string, unknown>;
    const rating = typeof o.rating === 'number' && Number.isFinite(o.rating) ? Math.min(5, Math.max(0, Math.round(o.rating))) : 0;
    const flag = o.flag === 'pick' || o.flag === 'reject' ? o.flag : 'none';
    if (rating > 0 || flag !== 'none') out[path] = { rating, flag };
  }
  return out;
}

export function markOf(marks: Record<string, FrameMark>, path: string): FrameMark {
  return marks[path] ?? MARK_DEFAULT;
}

/** The frames the viewer shows, filtered by stars and flag, then ordered. */
export function visibleFrames<T extends LibraryFile>(frames: T[], marks: Record<string, FrameMark>, view: LibraryView): T[] {
  const shown = frames.filter((f) => {
    const m = markOf(marks, f.path);
    if (m.rating < view.minRating) return false;
    if (view.flag !== 'all' && m.flag !== view.flag) return false;
    return true;
  });
  const byName = (a: T, b: T) => a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: 'base' });
  if (view.sort === 'rating') {
    shown.sort((a, b) => markOf(marks, b.path).rating - markOf(marks, a.path).rating || byName(a, b));
  } else if (view.sort === 'date') {
    shown.sort((a, b) => (b.mtime_ms ?? 0) - (a.mtime_ms ?? 0) || byName(a, b));
  } else {
    shown.sort(byName);
  }
  return shown;
}
