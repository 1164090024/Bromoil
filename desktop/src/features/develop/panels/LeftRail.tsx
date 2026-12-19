// LeftRail.tsx — "Film and Print" (`Panels/LeftPanel.swift`):
// Navigator · Settings Clipboard · Film · Film Edge · Date Back · Print · Crop
// · Enlarger. Everything here runs in the engine except Crop (geometry, one
// draw).

import { useEffect, useRef } from 'react';
import { useShallow } from 'zustand/react/shallow';
import { Button, IconButton, TabStrip } from '../../../design/primitives';
import { ScrubSlider, Section, ToggleRow, PillMenu, Checkbox, signed } from '../../../controls/controls';
import { FlipH, FlipV, RotateLeft, RotateRight } from '../../../controls/icons';
import { t, tz } from '../../../i18n';
import { useFrameQueue } from '../../../app/useFrameQueue';
import {
  copySettings,
  pasteSettings,
  setGeometry,
  setPages,
  setParams,
  setStraightenLine,
  syncSettings,
  useSession,
  zoomToFit,
  sessionStore,
  setView,
} from '../../../state/session';
import { CLIPBOARD_GROUPS, type ClipboardGroup } from '@shared/clipboard';
import {
  CROP_ASPECT_PICKER,
  type CropAspect,
  aspectCanonical,
  aspectHasOrientation,
  aspectIsPortrait,
  aspectLabel,
  aspectTransposed,
  outputSize,
  straightened,
  turned,
  withAspect,
} from '@shared/geometry';
import { chooseFilmStock, clamp } from '@shared/params';
import { useOutput } from '../canvas/output';
import { settingsStore, useSettings, type CropGrid } from '../../../state/settings';
import { StockList } from './StockList';
import { HistoryPanel } from './HistoryPanel';
import { MasksPanel } from './MasksPanel';
import { PresetsPanel } from './PresetsPanel';
import { unsupportedReason } from './gate';

export function LeftRail({ collapsed = false }: { collapsed?: boolean }) {
  const tab = useSettings((s) => s.leftTab);
  return (
    <aside className={'rail left' + (collapsed ? ' collapsed' : '')} aria-hidden={collapsed || undefined} data-testid="left-rail">
      <div className="rail-header">{tz('Darkroom', '暗房')}</div>
      <TabStrip
        variant="rail"
        ariaLabel={tz('Darkroom sections', '暗房面板')}
        value={tab}
        onChange={(id) => settingsStore.getState().set('leftTab', id)}
        items={
          [
            { id: 'film', label: tz('Film', '胶片'), title: tz('Film & paper', '胶片与相纸') },
            { id: 'scene', label: tz('Scene', '场景'), title: tz('Scene & output', '场景与输出') },
            { id: 'masks', label: tz('Masks', '蒙版'), title: tz('Local adjustments', '局部调整') },
            { id: 'presets', label: tz('Presets', '预设'), title: tz('Presets', '预设') },
            { id: 'history', label: tz('History', '历史'), title: tz('History', '历史') },
          ] as const
        }
      />
      <div className="hairline" />
      <div className="rail-scroll">
        <div className="rail-content" key={tab}>
          {(tab === 'film' || tab === 'scene' || tab === 'masks') && <NavigatorSection />}
          {tab === 'film' && (
            <>
              <ClipboardSection />
              <FilmSection />
              <PrintSection />
            </>
          )}
          {tab === 'scene' && (
            <>
              <FilmEdgeSection />
              <DateBackSection />
              <CropSection />
              <EnlargerSection />
            </>
          )}
          {tab === 'masks' && <MasksPanel />}
          {tab === 'presets' && <PresetsPanel />}
          {tab === 'history' && <HistoryPanel />}
        </div>
      </div>
    </aside>
  );
}

// ---------------------------------------------------------------- Navigator

function NavigatorSection() {
  const out = useOutput();
  const view = useSession((s) => s.view);
  const canvasPx = useSession((s) => s.canvasPx);
  const native = useSession((s) => s.nativeSize);
  const geometry = useSession((s) => s.sidecar.geometry);
  const o = native ? outputSize(geometry, native) : null;
  // The part of the output the canvas shows, in output uv.
  const vis =
    o && !view.fit
      ? (() => {
          const w = Math.min(1, canvasPx.width / (o.width * view.zoom));
          const h = Math.min(1, canvasPx.height / (o.height * view.zoom));
          return { x: clamp(view.cx - w / 2, 0, 1 - w), y: clamp(view.cy - h / 2, 0, 1 - h), w, h };
        })()
      : null;
  const applyView = (u: number, v: number) => {
    const s = sessionStore.getState().view;
    setView({ fit: false, zoom: s.fit ? Math.max(1, sessionStore.getState().fitZoom * 2) : s.zoom, cx: u, cy: v });
  };
  const navMove = useFrameQueue<{ u: number; v: number }>(({ u, v }) => applyView(u, v));
  const navAt = (e: React.PointerEvent<HTMLDivElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    // The output is letterboxed inside the well (object-fit: contain).
    const k = Math.min(r.width / out!.width, r.height / out!.height);
    const ox = (r.width - out!.width * k) / 2;
    const oy = (r.height - out!.height * k) / 2;
    return {
      u: clamp((e.clientX - r.left - ox) / (out!.width * k), 0, 1),
      v: clamp((e.clientY - r.top - oy) / (out!.height * k), 0, 1),
    };
  };
  const pan = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!o || !out) return;
    const { u, v } = navAt(e);
    applyView(u, v);
  };
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const c = ref.current;
    if (!c) return;
    const ctx = c.getContext('2d')!;
    if (!out) {
      ctx.clearRect(0, 0, c.width, c.height);
      return;
    }
    c.width = out.width;
    c.height = out.height;
    ctx.putImageData(new ImageData(new Uint8ClampedArray(out.data), out.width, out.height), 0, 0);
  }, [out]);
  return (
    <Section id="navigator" title={t('sectionNavigator')}>
      <div
        className="navigator"
        data-testid="navigator"
        onPointerDown={(e) => {
          navMove.cancel();
          pan(e);
        }}
        onPointerMove={(e) => {
          if (e.buttons !== 1 || !o || !out) return;
          navMove.push(navAt(e));
        }}
        onPointerUp={() => navMove.flush()}
        onPointerCancel={() => navMove.cancel()}
      >
        <canvas ref={ref} />
        {vis && out && <NavigatorBox vis={vis} aspect={out.width / out.height} />}
        <button className="navigator-fit" onClick={zoomToFit} title={tz('Fit (,)', '适合窗口（,）')}>
          {view.fit ? t('helpFit') : `${Math.round(view.zoom * 100)} %`}
        </button>
      </div>
    </Section>
  );
}

function NavigatorBox({ vis, aspect }: { vis: { x: number; y: number; w: number; h: number }; aspect: number }) {
  // Drawn in the well's own box: the picture's letterbox is computed by CSS
  // with a percentage-based inner frame of the same aspect.
  return (
    <div style={{ position: 'absolute', inset: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', pointerEvents: 'none' }}>
      <div style={{ position: 'relative', aspectRatio: String(aspect), maxWidth: '100%', maxHeight: '100%', width: aspect >= 203 / 183 ? '100%' : 'auto', height: aspect >= 203 / 183 ? 'auto' : '100%' }}>
        <div
          style={{
            position: 'absolute',
            left: `${vis.x * 100}%`,
            top: `${vis.y * 100}%`,
            width: `${vis.w * 100}%`,
            height: `${vis.h * 100}%`,
            border: '1px solid var(--accent)',
          }}
        />
      </div>
    </div>
  );
}

// ---------------------------------------------------------------- Clipboard

const GROUP_LABEL: Record<ClipboardGroup, () => string> = {
  filmAndPaper: () => t('clipFilmAndPaper'),
  exposure: () => t('clipExposure'),
  whiteBalance: () => t('clipWhiteBalance'),
  filmEffects: () => t('clipFilmEffects'),
  printEffects: () => t('clipPrintEffects'),
  scenePlacement: () => t('clipScenePlacement'),
};

function ClipboardSection() {
  const groups = useSession((s) => s.clipboardGroups);
  const clip = useSession((s) => s.clipboard);
  const picked = useSession((s) => s.picked);
  const selection = useSession((s) => s.selection);
  const others = picked.filter((p) => p !== selection).length;
  const toggle = (g: ClipboardGroup) =>
    setPages({ clipboardGroups: groups.includes(g) ? groups.filter((x) => x !== g) : CLIPBOARD_GROUPS.filter((x) => x === g || groups.includes(x)) });
  return (
    <Section id="clipboard" title={t('sectionClipboard')}>
      <div className="clipboard-groups" role="group" aria-label={t('sectionClipboard')}>
        {CLIPBOARD_GROUPS.map((g) => {
          const on = groups.includes(g);
          const label = GROUP_LABEL[g]();
          return (
            <button
              key={g}
              type="button"
              role="checkbox"
              aria-checked={on}
              aria-label={label}
              title={label}
              className={'clipboard-group' + (on ? ' on' : '')}
              onClick={() => toggle(g)}
            >
              <span className={'checkbox' + (on ? ' on' : '')} aria-hidden />
              <span className="clipboard-group-label">{label}</span>
            </button>
          );
        })}
      </div>
      <div className="row" style={{ gap: 8 }}>
        <Button disabled={!selection || !groups.length} onClick={copySettings} title={t('clipCopyHelp')}>
          {t('clipCopy')}
        </Button>
        <Button disabled={!clip || !selection} onClick={() => void pasteSettings()}>
          {others > 0 ? t('clipPasteTo').replace('%d', String(others + 1)) : t('clipPaste')}
        </Button>
        <Button disabled={!selection || others === 0 || !groups.length} onClick={() => void syncSettings()}>
          {others > 0 ? t('clipSyncTo').replace('%d', String(others)) : t('clipSync')}
        </Button>
      </div>
      <div className="caption">{clip ? tz(`Holds: ${clip.sourceName} · ${clip.groups.length} groups`, `内容：${clip.sourceName} · ${clip.groups.length} 组`) : t('clipEmpty')}</div>
    </Section>
  );
}

// --------------------------------------------------------------------- Film

function FilmSection() {
  const catalog = useSession((s) => s.catalog);
  const film = useSession((s) => s.sidecar.params.filmStock);
  const unfiltered = useSession((s) => s.sidecar.state === 'unprocessed');
  const rows = catalog.filmGroups().flatMap((g) => [
    { id: '__g' + g.title, name: g.title === 'Positive' ? t('filmGroupPositive') : t('filmGroupNegative'), header: true },
    ...g.films.map((f) => ({ id: f.id, name: f.name, cine: f.use === 'cine', cover: catalog.coverURL(f.id) })),
  ]);
  return (
    <Section
      id="film"
      title={t('sectionFilm')}
      menu={[
        {
          label: t('helpUseFilmPaper'),
          disabled: !catalog.stock(film)?.targetPrint,
          onSelect: () => {
            const tp = catalog.stock(film)?.targetPrint;
            if (tp) setParams((p) => ({ ...p, printStock: tp, scanFilm: false }));
          },
        },
      ]}
    >
      <StockList
        rows={rows}
        selected={unfiltered ? '' : film}
        onSelect={(id) => {
          const previousPositive = catalog.isPositive(film);
          const nextPositive = catalog.isPositive(id);
          setParams((p) => chooseFilmStock(p, id, previousPositive, nextPositive));
        }}
        testId="film-list"
      />
      {unfiltered && (
        <div className="caption" data-testid="unfiltered-hint">
          {tz('Original — choose a film to apply a filter.', '原图 —— 选择胶片以套用滤镜。')}
        </div>
      )}
    </Section>
  );
}

// ------------------------------------------------- Film Edge, Date Back (stubs)

function FilmEdgeSection() {
  const gate = useSession((s) => s.gate);
  const fe = useSession((s) => s.sidecar.params.filmEdge);
  const reason = unsupportedReason('overscan', gate.overscan);
  return (
    <Section id="filmEdge" title={t('sectionFilmEdge')} unsupported={reason}>
      <ToggleRow label={t('sectionFilmEdge')} on={fe.active} onChange={(v) => setParams((p) => ({ ...p, filmEdge: { ...p.filmEdge, active: v } }))} />
      <PillMenu
        label={t('edgeFormat')}
        value={fe.format}
        options={['135', '135_half', '135_xpan', '120_645', '120_6x6', '120_6x7', '120_6x8', '120_6x9', '120_6x12', '120_6x17'].map((v) => ({ value: v, label: v.replace('_', ' ') }))}
        onChange={(v) => setParams((p) => ({ ...p, filmEdge: { ...p.filmEdge, format: v } }))}
      />
      <PillMenu
        label={t('edgeView')}
        value={fe.view}
        options={[
          { value: 'strip', label: t('edgeViewStrip') },
          { value: 'filed', label: t('edgeViewFiled') },
        ]}
        onChange={(v) => setParams((p) => ({ ...p, filmEdge: { ...p.filmEdge, view: v } }))}
      />
      <ToggleRow
        label={tz('Half-frame pair', '半格对')}
        on={fe.pair}
        disabled={fe.format !== '135_half'}
        reason={tz('The half-frame pair is available for 135 half format only.', '半格对仅适用于 135 半格片门。')}
        onChange={(v) => setParams((p) => ({ ...p, filmEdge: { ...p.filmEdge, pair: v } }))}
      />
      <ScrubSlider label={t('edgeFog')} value={fe.fog} range={[0, 4]} zero={1} onChange={(v) => setParams((p) => ({ ...p, filmEdge: { ...p.filmEdge, fog: v } }))} />
      <ScrubSlider label={t('edgeLeaks')} value={fe.leaks} range={[0, 4]} onChange={(v) => setParams((p) => ({ ...p, filmEdge: { ...p.filmEdge, leaks: v } }))} />
    </Section>
  );
}

function DateBackSection() {
  const gate = useSession((s) => s.gate);
  const d = useSession((s) => s.sidecar.params.dateBack);
  const reason = unsupportedReason('date_imprint', gate.dateImprint);
  const set = (patch: Partial<typeof d>) => setParams((p) => ({ ...p, dateBack: { ...p.dateBack, ...patch } }));
  return (
    <Section id="dateBack" title={t('sectionDateBack')} unsupported={reason}>
      <ToggleRow label={t('dateImprint')} on={d.active} onChange={(v) => set({ active: v })} />
      <PillMenu
        label={t('dateFace')}
        value={d.face}
        options={[
          { value: 'lcd', label: 'LCD' },
          { value: 'dots', label: t('dateFaceDots') },
          { value: 'data', label: t('dateFaceData') },
        ]}
        onChange={(v) => set({ face: v })}
      />
      <PillMenu
        label={t('dateCorner')}
        value={d.corner}
        options={['br', 'bl', 'tr', 'tl'].map((v) => ({ value: v, label: v.toUpperCase() }))}
        onChange={(v) => set({ corner: v })}
      />
      <ScrubSlider label={t('dateSize')} value={d.size} range={[0.4, 3]} zero={1} onChange={(v) => set({ size: v })} />
      <ScrubSlider label={t('dateBrightness')} sublabel={t('dateStops')} value={d.brightnessEV} range={[-2, 8]} zero={3.5} onChange={(v) => set({ brightnessEV: v })} />
    </Section>
  );
}

// -------------------------------------------------------------------- Print

const POSITIVE_ID = '__positive';
const DIGITAL_ID = '__digital';

function PrintSection() {
  const catalog = useSession((s) => s.catalog);
  const p = useSession(
    useShallow((s) => ({
      filmStock: s.sidecar.params.filmStock,
      printStock: s.sidecar.params.printStock,
      printEffects: s.sidecar.params.printEffects,
      extendedDynamicRange: s.sidecar.params.extendedDynamicRange,
      scanFilm: s.sidecar.params.scanFilm,
      digitalIntermediate: s.sidecar.params.digitalIntermediate,
    })),
  );
  const gate = useSession((s) => s.gate);
  const positive = catalog.isPositive(p.filmStock);
  const unfiltered = useSession((s) => s.sidecar.state === 'unprocessed');
  const positiveReason = t('reasonPositiveFilmDisablesPaper');
  const diReason = unsupportedReason('digital_intermediate', gate.digitalIntermediate);
  const rows = [
    ...catalog.paperGroups().flatMap((g) =>
      g.papers.length
        ? [
            { id: '__g' + g.title, name: g.title === 'Still' ? t('printGroupStill') : t('printGroupCine'), header: true },
            ...g.papers.map((s) => ({ id: s.id, name: s.name, cine: s.use === 'cine', disabled: positive, reason: positiveReason })),
          ]
        : [],
    ),
    { id: '__gDigital', name: t('printGroupDigital'), header: true },
    { id: DIGITAL_ID, name: t('printDigitalIntermediate'), disabled: positive || !!diReason, reason: diReason ?? positiveReason },
    { id: '__gPositive', name: tz('Positive', '正片'), header: true },
    { id: POSITIVE_ID, name: t('printNone') },
  ];
  const selected = unfiltered ? '' : p.scanFilm || positive ? POSITIVE_ID : p.digitalIntermediate && gate.digitalIntermediate ? DIGITAL_ID : p.printStock;
  return (
    <Section id="print" title={t('sectionPrint')}>
      <StockList
        rows={rows}
        selected={selected}
        testId="paper-list"
        onSelect={(id) => {
          if (id === POSITIVE_ID) setParams((q) => ({ ...q, scanFilm: true, digitalIntermediate: false }));
          else if (id === DIGITAL_ID) setParams((q) => ({ ...q, scanFilm: false, digitalIntermediate: true }));
          else if (!positive) setParams((q) => ({ ...q, printStock: id, scanFilm: false, digitalIntermediate: false }));
        }}
      />
      <ToggleRow label={t('printEffects')} on={p.printEffects} onChange={(v) => setParams((q) => ({ ...q, printEffects: v }))} />
      <ToggleRow
        label={t('printEDR')}
        sublabel={t('statusEDRScope')}
        on={p.extendedDynamicRange}
        disabled={p.scanFilm || positive}
        reason={t('reasonEDRDisabledInScanFilm')}
        onChange={(v) => setParams((q) => ({ ...q, extendedDynamicRange: v }))}
      />
    </Section>
  );
}

// --------------------------------------------------------------------- Crop

function CropSection() {
  const g = useSession((s) => s.sidecar.geometry);
  const native = useSession((s) => s.nativeSize);
  const grid = useSettings((s) => s.cropGrid);
  const straightening = useSession((s) => s.straightenLine);
  const size = native ?? { width: 3000, height: 2000 };
  const out = native ? outputSize(g, native) : null;
  const portrait = aspectIsPortrait(g.aspect);
  return (
    <Section
      id="crop"
      title={t('sectionCrop')}
      onReset={() => setGeometry(() => ({ ...g, crop: { x: 0, y: 0, width: 1, height: 1 }, angle: 0, aspect: 'free', intendedSize: null, lockedRatio: null }))}
      resetHelp={t('helpResetCrop')}
      menu={[
        { label: t('helpCropWholeFrame'), onSelect: () => setGeometry((q) => ({ ...q, crop: { x: 0, y: 0, width: 1, height: 1 }, intendedSize: null })) },
        { label: t('helpStraightenZero'), onSelect: () => setGeometry((q) => straightened(q, 0, size)) },
      ]}
    >
      <div className="row">
        <span className="row-label">{t('cropAspect')}</span>
        <PillMenu<CropAspect>
          fill
          value={aspectCanonical(g.aspect)}
          options={CROP_ASPECT_PICKER.map((a) => ({ value: a, label: a === 'free' ? t('cropAspectFree') : a === 'original' ? t('cropAspectOriginal') : aspectLabel(a) }))}
          onChange={(a) => setGeometry((q) => withAspect(q, portrait && aspectHasOrientation(a) ? aspectTransposed(a) : a, size))}
          testId="crop-aspect"
        />
        <Checkbox
          on={portrait}
          disabled={!aspectHasOrientation(g.aspect)}
          label={tz('Portrait', '竖向')}
          onChange={() => setGeometry((q) => withAspect(q, aspectTransposed(q.aspect), size))}
        />
      </div>
      <ScrubSlider
        label={t('cropStraighten')}
        sublabel={t('cropStraightenUnit')}
        value={g.angle}
        range={[-45, 45]}
        snap={0.5}
        format={(v) => signed(1)(v) + '°'}
        onChange={(v) => setGeometry((q) => straightened(q, v, size), { coalesce: true })}
        testId="straighten"
      />
      <div className="row">
        <span className="row-label">{tz('Level by line', '画线校平')}</span>
        <Button
          variant={straightening ? 'primary' : 'secondary'}
          onClick={() => setStraightenLine(!straightening)}
          title={tz('Drag along a horizontal or vertical edge on the picture', '在画面上沿水平或垂直边拖一条线')}
          data-testid="straighten-line"
        >
          {straightening ? tz('Drawing…', '正在画线…') : tz('Draw a line', '画一条线')}
        </Button>
      </div>
      {straightening && (
        <div className="caption">{tz('Drag a line along a horizon or a building edge; the crop levels to it. Esc cancels.', '沿地平线或建筑边缘拖出一条线，裁剪会自动校平。按 Esc 取消。')}</div>
      )}
      <div className="row">
        <span className="row-label">{tz('Grid', '网格')}</span>
        <PillMenu<CropGrid>
          fill
          value={grid}
          options={[
            { value: 'thirds', label: tz('Thirds', '三分') },
            { value: 'golden', label: tz('Golden ratio', '黄金分割') },
            { value: 'center', label: tz('Centre', '中心') },
            { value: 'none', label: tz('None', '无') },
          ]}
          onChange={(v) => settingsStore.getState().set('cropGrid', v)}
          testId="crop-grid"
        />
      </div>
      <div className="row">
        <span className="row-label">{t('cropRotate')}</span>
        <IconButton label={tz('Rotate Left', '向左旋转')} title={tz('Rotate Left (Ctrl+Alt+[)', '向左旋转（Ctrl+Alt+[）')} onClick={() => setGeometry((q) => turned(q, -1))}>
          <RotateLeft />
        </IconButton>
        <IconButton label={tz('Rotate Right', '向右旋转')} title={tz('Rotate Right (Ctrl+Alt+])', '向右旋转（Ctrl+Alt+]）')} onClick={() => setGeometry((q) => turned(q, 1))} data-testid="rotate-right">
          <RotateRight />
        </IconButton>
        <IconButton label={tz('Flip Horizontally', '水平翻转')} onClick={() => setGeometry((q) => ({ ...q, flipH: !q.flipH }))}>
          <FlipH />
        </IconButton>
        <IconButton label={tz('Flip Vertically', '垂直翻转')} onClick={() => setGeometry((q) => ({ ...q, flipV: !q.flipV }))}>
          <FlipV />
        </IconButton>
      </div>
      {out && (
        <div className="caption num" data-testid="crop-size">
          {out.width} × {out.height} · {((out.width * out.height) / 1e6).toFixed(1)} MP
        </div>
      )}
    </Section>
  );
}

// ----------------------------------------------------------------- Enlarger

function EnlargerSection() {
  const p = useSession(
    useShallow((s) => ({
      printBrightnessStops: s.sidecar.params.printBrightnessStops,
      yFilterShift: s.sidecar.params.yFilterShift,
      mFilterShift: s.sidecar.params.mFilterShift,
      preflashExposure: s.sidecar.params.preflashExposure,
      printEffects: s.sidecar.params.printEffects,
    })),
  );
  return (
    <Section
      id="enlarger"
      title={t('sectionEnlarger')}
      onReset={() => setParams((q) => ({ ...q, printBrightnessStops: 0, yFilterShift: 0, mFilterShift: 0, preflashExposure: 0 }))}
      resetHelp={t('helpResetEnlarger')}
    >
      <ScrubSlider
        label={tz('Brightness', '亮度')}
        sublabel={tz('stops', '档')}
        value={p.printBrightnessStops}
        range={[-3, 3]}
        snap={0.25}
        format={signed(2)}
        onChange={(v) => setParams((q) => ({ ...q, printBrightnessStops: v }))}
        testId="enlarger-brightness"
      />
      <ScrubSlider
        label={tz('Yellow', '黄')}
        sublabel={tz('→ blue', '→ 蓝')}
        value={p.yFilterShift}
        range={[-1, 1]}
        snap={0.05}
        format={signed(2)}
        gradient="var(--grad-yellow-blue)"
        onChange={(v) => setParams((q) => ({ ...q, yFilterShift: v }))}
      />
      <ScrubSlider
        label={tz('Magenta', '品红')}
        sublabel={tz('→ green', '→ 绿')}
        value={p.mFilterShift}
        range={[-1, 1]}
        snap={0.05}
        format={signed(2)}
        gradient="var(--grad-magenta-green)"
        onChange={(v) => setParams((q) => ({ ...q, mFilterShift: v }))}
      />
      <ScrubSlider
        label={t('enlargerPreflash')}
        sublabel="×100"
        value={p.preflashExposure * 100}
        range={[0, 3]}
        snap={0.25}
        disabled={!p.printEffects}
        reason={t('reasonPrintEffectsOff')}
        onChange={(v) => setParams((q) => ({ ...q, preflashExposure: clamp(v / 100, 0, 0.03) }))}
      />
    </Section>
  );
}

void sessionStore;
