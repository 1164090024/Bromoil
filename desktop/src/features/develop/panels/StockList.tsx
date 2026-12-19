import { useRef } from 'react';
import { noteEdit } from '../../../state/session';

// StockList.tsx — the film and paper lists: group headers, a rounded white
// selection, the orange CINE pill, a cover where the catalogue has one.

export interface StockRow {
  id: string;
  name: string;
  header?: boolean;
  cine?: boolean;
  cover?: string | null;
  disabled?: boolean;
  reason?: string | null;
}

export function StockList({ rows, selected, onSelect, testId }: { rows: StockRow[]; selected: string; onSelect: (id: string) => void; testId?: string }) {
  const refs = useRef<(HTMLDivElement | null)[]>([]);
  const enabled = rows.map((r, index) => ({ r, index })).filter((x) => !x.r.header && !x.r.disabled);
  // Roving tab index: one tab stop per list, arrows move within it.
  const roving = (enabled.find((x) => x.r.id === selected) ?? enabled[0])?.r.id;
  const choose = (r: StockRow) => {
    noteEdit(r.name);
    onSelect(r.id);
  };
  const move = (index: number, key: string) => {
    const pos = enabled.findIndex((x) => x.index === index);
    if (pos < 0) return;
    const next =
      key === 'ArrowDown'
        ? enabled[(pos + 1) % enabled.length]
        : key === 'ArrowUp'
          ? enabled[(pos - 1 + enabled.length) % enabled.length]
          : key === 'Home'
            ? enabled[0]
            : enabled[enabled.length - 1];
    if (next) refs.current[next.index]?.focus();
  };
  return (
    <div role="listbox" data-testid={testId}>
      {rows.map((r, index) =>
        r.header ? (
          <div key={r.id} className="stock-group">
            {r.name}
          </div>
        ) : (
          <div
            key={r.id}
            ref={(el) => {
              refs.current[index] = el;
            }}
            role="option"
            tabIndex={r.disabled ? -1 : r.id === roving ? 0 : -1}
            aria-selected={r.id === selected}
            aria-disabled={r.disabled}
            className={'stock-row' + (r.id === selected ? ' selected' : '') + (r.disabled ? ' disabled' : '')}
            title={r.disabled ? (r.reason ?? undefined) : r.name}
            onClick={() => {
              if (r.disabled) return;
              choose(r);
            }}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                e.stopPropagation();
                if (!r.disabled) choose(r);
              } else if (e.key === 'ArrowDown' || e.key === 'ArrowUp' || e.key === 'Home' || e.key === 'End') {
                e.preventDefault();
                e.stopPropagation();
                move(index, e.key);
              }
            }}
            data-stock={r.id}
          >
            <span className="name">{r.name}</span>
            {r.cover && <img className="cover" src={r.cover} alt="" />}
            {r.cine && <span className="cine-pill">CINE</span>}
          </div>
        ),
      )}
    </div>
  );
}
