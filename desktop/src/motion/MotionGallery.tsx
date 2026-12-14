// MotionGallery.tsx — a dev-only page for looking at the primitives.
//
// Open it with `npm run dev:web` and /motion-gallery.html. It is not part of the
// app bundle: a separate HTML entry, so nothing here ships.

import { useState } from 'react';
import { Collapse } from './primitives/Collapse';
import { CopyStateIcon, useCopyFeedback } from './primitives/CopyStateIcon';
import { HoldToConfirm } from './primitives/HoldToConfirm';
import { LayoutItem, LayoutList } from './primitives/LayoutList';
import { SelectionGroup, SelectionIndicator } from './primitives/SelectionIndicator';
import { Swap } from './primitives/Swap';

const TABS = ['Film', 'Scene', 'Masks'];

export function MotionGallery() {
  const [open, setOpen] = useState(true);
  const [tab, setTab] = useState(TABS[0]!);
  const [rows, setRows] = useState([1, 2, 3]);
  const [next, setNext] = useState(4);
  const [value, setValue] = useState(0);
  const [confirmed, setConfirmed] = useState(0);
  const { copied, flash } = useCopyFeedback();

  return (
    <div className="motion-gallery">
      <h2>Bromoil motion</h2>
      <div className="motion-gallery-grid">
        <section className="motion-gallery-cell">
          <h3>Collapse</h3>
          <div className="motion-gallery-row">
            <button className="btn" onClick={() => setOpen((v) => !v)}>
              {open ? 'Close' : 'Open'}
            </button>
          </div>
          <Collapse open={open}>
            <div className="caption" style={{ paddingTop: 8 }}>
              The grid track is the height. The content stays mounted, and is inert while closed.
            </div>
          </Collapse>
        </section>

        <section className="motion-gallery-cell">
          <h3>Selection indicator</h3>
          <SelectionGroup>
            <div className="rail-tabs" role="tablist">
              {TABS.map((t) => (
                <button
                  key={t}
                  role="tab"
                  aria-selected={tab === t}
                  className="motion-indicator-host"
                  onClick={() => setTab(t)}
                >
                  {tab === t && <SelectionIndicator active className="motion-indicator" />}
                  {t}
                </button>
              ))}
            </div>
          </SelectionGroup>
          <div className="motion-gallery-note">One layoutId, scoped by SelectionGroup; the label only changes colour.</div>
        </section>

        <section className="motion-gallery-cell">
          <h3>Layout list</h3>
          <div className="motion-gallery-list">
            <LayoutList>
              {rows.map((id) => (
                <LayoutItem key={id} className="motion-row">
                  <span>Row {id}</span>
                  <button className="icon-btn" onClick={() => setRows((r) => r.filter((x) => x !== id))} aria-label={`Remove row ${id}`}>
                    ×
                  </button>
                </LayoutItem>
              ))}
            </LayoutList>
          </div>
          <div className="motion-gallery-row">
            <button
              className="btn"
              onClick={() => {
                setRows((r) => [...r, next]);
                setNext((n) => n + 1);
              }}
            >
              Add row
            </button>
          </div>
        </section>

        <section className="motion-gallery-cell">
          <h3>Swap</h3>
          <div className="motion-gallery-row">
            <button className="btn" onClick={() => setValue((v) => v + 1)}>
              Next value
            </button>
            <Swap value={value} className="num">
              {value}
            </Swap>
          </div>
          <div className="motion-gallery-note">One text node: the old value is replaced, the new one arrives.</div>
        </section>

        <section className="motion-gallery-cell">
          <h3>Hold to confirm</h3>
          <div className="motion-gallery-row">
            <HoldToConfirm label="Delete the mask" onConfirm={() => setConfirmed((n) => n + 1)} />
          </div>
          <div className="motion-gallery-note">Confirmed {confirmed} times. Fill 800 ms; release retracts it.</div>
        </section>

        <section className="motion-gallery-cell">
          <h3>Copy state</h3>
          <div className="motion-gallery-row">
            <button className="btn" onClick={flash}>
              <CopyStateIcon copied={copied} /> {copied ? 'Copied' : 'Copy'}
            </button>
          </div>
          <div className="motion-gallery-note">The check draws itself with pathLength, then resets.</div>
        </section>
      </div>
    </div>
  );
}
