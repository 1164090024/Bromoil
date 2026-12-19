// RightRail.tsx — "Parameters" (`Panels/RightPanel.swift`):
//   Pre-Dev:  Latitude · Input / Camera · Film Format · Scene Placement
//   Post-Dev: White Balance · Exposure · Curve · Color Balance (Layer 2)

import { useEffect, useRef, useState } from 'react';
import { useShallow } from 'zustand/react/shallow';
import { Checkbox, NumberField, PillMenu, ScrubSlider, Section, SegmentedSwitch, ToggleRow, signed } from '../../../controls/controls';
import { Button } from '../../../design/primitives';
import { Eyedropper } from '../../../controls/icons';
import { t, tz } from '../../../i18n';
import { hostRedecodes, setAdjustments, setDecode, setFilmFrame, setFilmSide, setParams, setPickingWB, setSideLengthMM, useSession } from '../../../state/session';
import { settingsStore, useSettings } from '../../../state/settings';
import { useFrameQueue } from '../../../app/useFrameQueue';
import {
  type AEMethod,
  EFFECTS_DEFAULT,
  EFFECT_RANGES,
  FILM_FRAMES,
  FILM_FRAME_CUSTOM,
  SIDE_UNIT_DECIMALS,
  SIDE_UNIT_PER_MM,
  type SideUnit,
  aeMethodOf,
  applyAEMethod,
} from '@shared/params';
import { type ColorZone, type CurveChannel, CURVE_CHANNELS, hslDefault, isNeutral } from '@shared/adjustments';
import {
  type AsShot,
  TEMPERATURE_RANGE,
  TINT_RANGE,
  WB_MODES,
  applyBoxes,
  boxesOf,
  isRawPath,
  modeOf,
  shownDecode,
  withPreset,
  withTemperature,
  withTint,
} from '@shared/whiteBalance';
import { CurveEditor } from './CurveEditor';
import { unsupportedReason } from './gate';
import { host, HostCallError } from '../../../host/client';

export function RightRail({ collapsed = false }: { collapsed?: boolean }) {
  const tab = useSettings((s) => s.parametersTab);
  const edited = useSession((s) => s.sidecar.adjustments.enabled && !isNeutral(s.sidecar.adjustments));
  return (
    <aside className={'rail right' + (collapsed ? ' collapsed' : '')} aria-hidden={collapsed || undefined} data-testid="right-rail">
      <div className="rail-header">{t('railParameters')}</div>
      <SegmentedSwitch
        value={tab}
        onChange={(v) => settingsStore.getState().set('parametersTab', v)}
        options={[
          { value: 'preDev', label: t('tabPreDev') },
          { value: 'postDev', label: t('tabPostDev'), marked: edited, markHelp: tz('The grade is not neutral.', '调色不是中性的。') },
        ]}
      />
      <div className="hairline" />
      <div className="rail-scroll">
        <div className="rail-content" key={tab}>
          {tab === 'preDev' ? (
            <>
              <LatitudeSection />
              <CameraSection />
              <FilmFormatSection />
              <ScenePlacementSection />
            </>
          ) : (
            <>
              <WhiteBalanceSection />
              <ExposureSection />
              <CurveSection />
              <ColorBalanceSection />
              <HslSection />
              <ScannerSection />
            </>
          )}
        </div>
      </div>
    </aside>
  );
}

// ------------------------------------------------------------------ Latitude

interface LatitudeReply {
  medium: { shadow_ev: number; highlight_ev: number; latitude_stops: number };
  scene: { histogram: { lo_ev: number; hi_ev: number; fractions: number[]; placed_fractions?: number[] } };
}

function LatitudeSection() {
  const sid = useSession((s) => s.engineSession);
  const badge = useSession((s) => s.badge);
  const film = useSession((s) => s.sidecar.params.filmStock);
  const paper = useSession((s) => s.sidecar.params.printStock);
  const catalog = useSession((s) => s.catalog);
  const [reply, setReply] = useState<LatitudeReply | null>(null);
  const [why, setWhy] = useState<string | null>(null);
  useEffect(() => {
    // Only a full render measures the scene; the unfiltered original or a live
    // preview clears any reading from the previous frame state.
    if (!sid || badge !== 'full') {
      setReply(null);
      setWhy(null);
      return;
    }
    let live = true;
    const t0 = setTimeout(() => {
      host()
        .sceneLatitude(sid, {})
        .then((r) => {
          if (live) {
            setReply(r as unknown as LatitudeReply);
            setWhy(null);
          }
        })
        .catch((e) => {
          if (!live) return;
          setReply(null);
          setWhy(e instanceof HostCallError && (e.code === 'unsupported' || e.code === 'bad_request') ? unsupportedReason('scene_latitude_mapping', false) : String((e as Error).message));
        });
    }, 250);
    return () => {
      live = false;
      clearTimeout(t0);
    };
  }, [sid, badge, film, paper]);
  const name = (id: string) => catalog.stock(id)?.name.replace(/^(Kodak|Fujifilm) (Professional )?/, '') ?? id;
  return (
    <Section id="latitude" title={t('sectionLatitude')} trailing={`${name(film)} · ${name(paper)}`} unsupported={why}>
      <LatitudePlot reply={reply} />
    </Section>
  );
}

function LatitudePlot({ reply }: { reply: LatitudeReply | null }) {
  const W = 240;
  const H = 60;
  if (!reply) {
    return (
      <div className="plot plot-empty" data-testid="latitude-empty">
        {t('latitudeEmpty')}
      </div>
    );
  }
  const h = reply.scene.histogram;
  const f = h.placed_fractions ?? h.fractions;
  const peak = Math.max(...f, 1e-9);
  const x = (ev: number) => ((ev - h.lo_ev) / (h.hi_ev - h.lo_ev)) * W;
  const n = f.length;
  let below = 0;
  let above = 0;
  let total = 0;
  f.forEach((v, i) => {
    const c = h.lo_ev + ((i + 0.5) * (h.hi_ev - h.lo_ev)) / n;
    total += v;
    if (c < reply.medium.shadow_ev) below += v;
    else if (c > reply.medium.highlight_ev) above += v;
  });
  const pct = (v: number) => ((v / (total || 1)) * 100).toFixed(1) + ' %';
  return (
    <>
      <svg className="plot" viewBox={`0 0 ${W} ${H}`} height={H} data-testid="latitude-plot">
        <rect x={x(reply.medium.shadow_ev)} y={0} width={x(reply.medium.highlight_ev) - x(reply.medium.shadow_ev)} height={H} fill="var(--latitude-beyond)" />
        {f.map((v, i) => (
          <rect key={i} x={(i / n) * W} y={H - (v / peak) * (H - 4)} width={W / n} height={(v / peak) * (H - 4)} fill="var(--latitude-inside)" />
        ))}
      </svg>
      <div className="caption num">
        {t('latitudeBelow')} {pct(below)} · {t('latitudeWithin')} {pct(total - below - above)} · {t('latitudeAbove')} {pct(above)} · {reply.medium.latitude_stops.toFixed(2)} {t('latitudeHeld')}
      </div>
    </>
  );
}

// -------------------------------------------------------------------- Camera

function CameraSection() {
  // Select only the fields this section reads: a film/paper pick or a
  // Post-Dev slider must not re-render all of Camera's controls.
  const p = useSession(
    useShallow((s) => ({
      ae: aeMethodOf(s.sidecar.params),
      exposureCompensationEV: s.sidecar.params.exposureCompensationEV,
      autoExposure: s.sidecar.params.autoExposure,
    })),
  );
  const selection = useSession((s) => s.selection);
  const picking = useSession((s) => s.pickingWB);
  const vignette = useSession((s) => s.sidecar.adjustments.vignette.amount);
  const ae = p.ae;
  const lensReason = tz(
    'Lens correction is not available on Linux and Windows: the RAW decoder carries no lens profiles.',
    'Linux 与 Windows 版不提供镜头校正：RAW 解码器不含镜头配置文件。',
  );
  const wb = useWhiteBalance();
  const options: { value: AEMethod; label: string }[] = [
    { value: 'custom', label: t('meteringCustom') },
    { value: 'balanced', label: t('meteringBalanced') },
    { value: 'center', label: t('meteringCenter') },
    { value: 'highlight_weighted', label: t('meteringHighlightWeighted') },
    { value: 'center_weighted', label: t('meteringCenterWeighted') },
    { value: 'average', label: t('meteringAverage') },
    { value: 'median', label: t('meteringMedian') },
    { value: 'protect_highlights', label: t('meteringProtectHighlights') },
    { value: 'protect_shadows', label: t('meteringProtectShadows') },
  ];
  if (ae === 'legacy') options.push({ value: 'legacy', label: t('meteringCenterWeightedLegacy') });
  const asShot = !p.autoExposure && p.exposureCompensationEV === 0;
  return (
    <Section
      id="camera"
      title={t('sectionCamera')}
      onReset={() => setParams((q) => ({ ...q, exposureCompensationEV: 0 }))}
      resetHelp={t('helpResetFilmExposure')}
      menu={[
        { label: t('helpResetFilmExposure'), onSelect: () => setParams((q) => ({ ...q, exposureCompensationEV: 0 })) },
        // The presets keep their English names, as on the Mac.
        ...WB_MODES.filter((m) => m !== 'Custom').map((m) => ({
          label: `${t('helpWhiteBalancePreset')}: ${m}`,
          checked: wb.mode === m,
          disabled: !!wb.reason,
          onSelect: () => setDecode((d) => withPreset(d, wb.asShot, m)),
        })),
      ]}
    >
      <PillMenu label={t('cameraMetering')} value={ae} options={options} fill onChange={(v) => setParams((q) => applyAEMethod(q, v))} testId="metering" />
      <ScrubSlider
        label={t('cameraFilmExposure')}
        sublabel={
          <span style={{ display: 'inline-flex', gap: 4, alignItems: 'center' }}>
            {t('cameraFilmExposureAsShot')}
            <Checkbox on={asShot} label={t('cameraFilmExposureAsShot')} onChange={() => setParams((q) => ({ ...applyAEMethod(q, 'custom'), exposureCompensationEV: 0 }))} />
          </span>
        }
        value={p.exposureCompensationEV}
        range={[-3, 3]}
        snap={1 / 3}
        format={signed(1)}
        onChange={(v) => setParams((q) => ({ ...q, exposureCompensationEV: v }))}
        testId="film-exposure"
      />
      <ScrubSlider
        label={t('cameraTemperature')}
        sublabel={<AsShotLine on={wb.boxes.temp} enabled={!!wb.asShot && !wb.reason} onChange={(v) => setDecode((d) => applyBoxes(d, wb.asShot, { temp: v }))} />}
        value={wb.shown.temperature}
        range={TEMPERATURE_RANGE}
        zero={wb.asShot?.temperature ?? 5500}
        snap={100}
        format={(v) => v.toFixed(0)}
        onChange={(v) => setDecode((d) => withTemperature(d, wb.asShot, v))}
        disabled={!!wb.reason}
        reason={wb.reason ?? undefined}
        gradient="var(--grad-wb-temperature)"
        testId="wb-temperature"
      />
      <ScrubSlider
        label={t('cameraTint')}
        sublabel={<AsShotLine on={wb.boxes.tint} enabled={!!wb.asShot && !wb.reason} onChange={(v) => setDecode((d) => applyBoxes(d, wb.asShot, { tint: v }))} />}
        value={wb.shown.tint}
        range={TINT_RANGE}
        zero={wb.asShot?.tint ?? 0}
        snap={5}
        format={signed(1)}
        onChange={(v) => setDecode((d) => withTint(d, wb.asShot, v))}
        disabled={!!wb.reason}
        reason={wb.reason ?? undefined}
        gradient="var(--grad-wb-tint)"
        testId="wb-tint"
      />
      <div className="row">
        <span className="row-label">{tz('Picker', '吸管')}</span>
        <Button
          variant={picking ? 'primary' : 'secondary'}
          disabled={!!wb.reason || !selection}
          onClick={() => setPickingWB(!picking)}
          title={tz('Click a neutral area of the photograph', '点击照片中的中性区域')}
          data-testid="wb-pick"
        >
          <Eyedropper />
          {picking ? tz('Click a neutral area', '点击中性区域') : tz('Pick white balance', '拾取白平衡')}
        </Button>
      </div>
      <ScrubSlider label={t('cameraVignetting')} value={vignette} range={[-100, 100]} snap={5} format={signed(0)} onChange={(v) => setAdjustments((a) => ({ ...a, vignette: { ...a.vignette, amount: v } }))} />
      <ToggleRow label={t('cameraLensCorrection')} on={false} onChange={() => {}} disabled reason={lensReason} />
    </Section>
  );
}

/** "As Shot ☐" — the second line under Temperature and Tint (`AsShotLine`). */
function AsShotLine({ on, enabled, onChange }: { on: boolean; enabled: boolean; onChange: (v: boolean) => void }) {
  return (
    <span style={{ display: 'inline-flex', gap: 4, alignItems: 'center' }}>
      {t('cameraFilmExposureAsShot')}
      <Checkbox on={on} label={t('cameraFilmExposureAsShot')} disabled={!enabled} onChange={onChange} />
    </span>
  );
}

/**
 * The decode white balance as the rows read it (`WhiteBalanceRows.swift`):
 * RAW only, and only on a host that can re-decode (R2's `redecode`).
 */
function useWhiteBalance() {
  const decode = useSession((s) => s.sidecar.decode);
  const shot = useSession((s) => s.metadata?.as_shot);
  const selection = useSession((s) => s.selection);
  const kind = useSession((s) => s.frameKind);
  const methods = useSession((s) => s.hello?.methods);
  const asShot: AsShot | null = shot ? { temperature: shot.temperature_k, tint: shot.tint } : null;
  const isRaw = kind ? kind === 'raw' : !!selection && isRawPath(selection);
  let reason: string | null = null;
  if (selection && !isRaw) reason = t('reasonDecodeWBDisabled');
  else if (!hostRedecodes(methods))
    reason = tz('This engine host cannot change white balance at decode (it has no `redecode`).', '此引擎进程不能在解码时更改白平衡（没有 `redecode`）。');
  return { mode: modeOf(decode), shown: shownDecode(decode, asShot), boxes: boxesOf(decode, asShot), asShot, reason };
}

// --------------------------------------------------------------- Film Format

function FilmFormatSection() {
  const p = useSession(
    useShallow((s) => ({
      filmFrame: s.sidecar.params.filmFrame,
      filmSide: s.sidecar.params.filmSide,
      sideLengthMM: s.sidecar.params.sideLengthMM,
      grainActive: s.sidecar.params.grainActive,
      halationActive: s.sidecar.params.halationActive,
      glareActive: s.sidecar.params.glareActive,
      printEffects: s.sidecar.params.printEffects,
      effects: s.sidecar.params.effects,
    })),
  );
  const unit = useSettings((s) => s.sideUnit);
  const decouple = useSettings((s) => s.decoupleEffects);
  const isCustom = p.filmFrame === FILM_FRAME_CUSTOM.id;
  const e = p.effects;
  const setE = (patch: Partial<typeof e>) => setParams((q) => ({ ...q, effects: { ...q.effects, ...patch } }));
  const strength = (label: string, key: 'grain' | 'halation' | 'scatter' | 'couplers' | 'glare', enabled: boolean) => (
    <ScrubSlider label={label} value={e[key]} range={[...EFFECT_RANGES[key]] as [number, number]} zero={1} snap={0.25} format={(v) => v.toFixed(2)} disabled={!enabled} reason={t('reasonEffectOff')} onChange={(v) => setE({ [key]: v })} />
  );
  return (
    <Section
      id="filmFormat"
      title={t('filmFormat')}
      onReset={() => {
        setFilmFrame('135');
        setFilmSide('short');
        setParams((q) => ({ ...q, grainActive: true, halationActive: true, glareActive: true, effects: EFFECTS_DEFAULT }));
      }}
      resetHelp={t('helpResetFilmFormat')}
      menu={[
        { label: t('helpAllEffectsOn'), onSelect: () => setParams((q) => ({ ...q, grainActive: true, halationActive: true, glareActive: true })) },
        { label: t('helpAllEffectsOff'), onSelect: () => setParams((q) => ({ ...q, grainActive: false, halationActive: false, glareActive: false })) },
        { label: t('helpResetEffectStrengths'), onSelect: () => setParams((q) => ({ ...q, effects: EFFECTS_DEFAULT })) },
        { label: t('helpSubLayerGrain'), checked: e.grainLayered, disabled: !p.grainActive, onSelect: () => setE({ grainLayered: !e.grainLayered }) },
      ]}
    >
      <PillMenu
        label={t('filmFormatSize')}
        value={p.filmFrame}
        options={FILM_FRAMES.map((f) => ({ value: f.id, label: f.id, badge: f.isCine ? 'CINE' : undefined }))}
        onChange={(v) => setFilmFrame(v)}
        testId="film-format-size"
      />
      <PillMenu
        label={t('filmFormatSide')}
        value={p.filmSide}
        options={[
          { value: 'short', label: t('filmFormatShort') },
          { value: 'long', label: t('filmFormatLong') },
        ]}
        onChange={(v) => setFilmSide(v)}
      />
      <div className="row" title={isCustom ? undefined : t('reasonNonCustomSideLength')}>
        <span className="row-label">{t('filmFormatSideLength')}</span>
        <NumberField
          value={p.sideLengthMM / SIDE_UNIT_PER_MM[unit]}
          decimals={SIDE_UNIT_DECIMALS[unit]}
          label={t('filmFormatSideLength')}
          onCommit={(v) => setSideLengthMM(v * SIDE_UNIT_PER_MM[unit])}
        />
        <PillMenu<SideUnit>
          value={unit}
          options={[
            { value: 'mm', label: 'mm' },
            { value: 'cm', label: 'cm' },
            { value: 'inch', label: 'inch' },
          ]}
          onChange={(v) => settingsStore.getState().set('sideUnit', v)}
        />
      </div>
      <ToggleRow label={t('filmGrain')} on={p.grainActive} onChange={(v) => setParams((q) => ({ ...q, grainActive: v }))} testId="grain-toggle" />
      {decouple && strength(t('filmGrainStrength'), 'grain', p.grainActive)}
      <ToggleRow label={t('filmHalation')} on={p.halationActive} onChange={(v) => setParams((q) => ({ ...q, halationActive: v }))} />
      <ToggleRow label={t('filmAntihalationLayer')} on={!e.antihalationRemoved} disabled={!p.halationActive} reason={t('reasonEffectOff')} onChange={(v) => setE({ antihalationRemoved: !v })} />
      {decouple && (
        <>
          {strength(t('filmHalationStrength'), 'halation', p.halationActive)}
          {strength(t('filmScatterStrength'), 'scatter', p.halationActive)}
          <ScrubSlider label={t('filmHighlightBoost')} value={e.highlightBoost} range={[0, 8]} snap={0.5} format={(v) => v.toFixed(1)} disabled={!p.halationActive} onChange={(v) => setE({ highlightBoost: v })} />
          <ToggleRow label={t('filmCouplers')} on={e.couplersActive} onChange={(v) => setE({ couplersActive: v })} />
          {strength(t('filmCouplersStrength'), 'couplers', e.couplersActive)}
        </>
      )}
      <ToggleRow label={t('filmGlare')} on={p.glareActive} disabled={!p.printEffects} reason={t('reasonPrintEffectsOff')} onChange={(v) => setParams((q) => ({ ...q, glareActive: v }))} />
      {decouple && strength(t('filmGlareStrength'), 'glare', p.glareActive && p.printEffects)}
    </Section>
  );
}

// ----------------------------------------------------------- Scene Placement

function ScenePlacementSection() {
  const gate = useSession((s) => s.gate);
  const sl = useSession((s) => s.sidecar.params.sceneLatitude);
  const sid = useSession((s) => s.engineSession);
  const reason = unsupportedReason('scene_latitude_mapping', gate.sceneLatitude);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const seq = useRef(0);
  useEffect(
    () => () => {
      if (timer.current) clearTimeout(timer.current);
    },
    [],
  );
  const setPull = (which: 'highlight' | 'shadow', value: number) => {
    const next = which === 'highlight' ? { ...sl, highlightPullBack: value } : { ...sl, shadowPullBack: value };
    setParams((q) => ({
      ...q,
      sceneLatitude: which === 'highlight' ? { ...q.sceneLatitude, highlightPullBack: value } : { ...q.sceneLatitude, shadowPullBack: value },
    }));
    if (!sid) return;
    if (timer.current) clearTimeout(timer.current);
    const my = ++seq.current;
    timer.current = setTimeout(() => {
      void host()
        .sceneLatitude(sid, { highlight_pull_back: next.highlightPullBack, shadow_pull_back: next.shadowPullBack })
        .then((r) => {
          if (my !== seq.current) return;
          const fit = (r as { fit?: { valid?: boolean; params_delta?: Record<string, unknown> } }).fit;
          const d = fit?.params_delta;
          if (!fit?.valid || !d) return;
          const num = (k: string, fallback: number) => (typeof d[k] === 'number' ? (d[k] as number) : fallback);
          const str = (k: string, fallback: string) => (typeof d[k] === 'string' ? (d[k] as string) : fallback);
          setParams((q) => ({
            ...q,
            sceneLatitude: {
              ...q.sceneLatitude,
              active: typeof d.scene_latitude_active === 'boolean' ? (d.scene_latitude_active as boolean) : q.sceneLatitude.active,
              norm: str('scene_latitude_norm', q.sceneLatitude.norm),
              highlightKnee: num('scene_latitude_highlight_knee', q.sceneLatitude.highlightKnee),
              highlightRoom: num('scene_latitude_highlight_room', q.sceneLatitude.highlightRoom),
              shadowKnee: num('scene_latitude_shadow_knee', q.sceneLatitude.shadowKnee),
              shadowRoom: num('scene_latitude_shadow_room', q.sceneLatitude.shadowRoom),
              rolloff: num('scene_latitude_rolloff', q.sceneLatitude.rolloff),
              maxLift: num('scene_latitude_max_lift', q.sceneLatitude.maxLift),
            },
          }));
        })
        .catch(() => {});
    }, 140);
  };
  const reset = () => {
    if (timer.current) clearTimeout(timer.current);
    seq.current++;
    setParams((q) => ({
      ...q,
      sceneLatitude: { ...q.sceneLatitude, active: false, highlightPullBack: 0, shadowPullBack: 0, highlightRoom: 0, shadowRoom: 0 },
    }));
  };
  return (
    <Section
      id="scenePlacement"
      title={t('sectionScenePlacement')}
      unsupported={reason}
      onReset={reset}
      resetHelp={t('helpResetPlacement')}
      resetEnabled={sl.active || sl.highlightPullBack > 0 || sl.shadowPullBack > 0}
    >
      <ScrubSlider
        label={t('placementHighlight')}
        value={sl.highlightPullBack}
        range={[0, 8]}
        snap={0.25}
        format={signed(2)}
        onChange={(v) => setPull('highlight', v)}
        disabled={!!reason}
        reason={reason ?? undefined}
        testId="placement-highlight"
      />
      <ScrubSlider
        label={t('placementShadow')}
        value={sl.shadowPullBack}
        range={[0, 8]}
        snap={0.25}
        format={signed(2)}
        onChange={(v) => setPull('shadow', v)}
        disabled={!!reason}
        reason={reason ?? undefined}
        testId="placement-shadow"
      />
    </Section>
  );
}

// ---------------------------------------------------------------- Post-Dev

function ScannerSection() {
  const p = useSession(
    useShallow((s) => ({
      scannerWhiteCorrection: s.sidecar.params.scannerWhiteCorrection,
      scannerBlackCorrection: s.sidecar.params.scannerBlackCorrection,
      scannerLensBlur: s.sidecar.params.scannerLensBlur,
    })),
  );
  return (
    <Section
      id="scanner"
      title={tz('Scanner', '扫描')}
      onReset={() =>
        setParams((q) => ({
          ...q,
          scannerWhiteCorrection: false,
          scannerBlackCorrection: false,
          scannerLensBlur: 0,
        }))
      }
      resetHelp={tz('Reset the scanner settings', '重置扫描设置')}
    >
      <ToggleRow
        label={tz('White correction', '白场校正')}
        on={p.scannerWhiteCorrection}
        onChange={(v) => setParams((q) => ({ ...q, scannerWhiteCorrection: v }))}
      />
      <ToggleRow
        label={tz('Black correction', '黑场校正')}
        on={p.scannerBlackCorrection}
        onChange={(v) => setParams((q) => ({ ...q, scannerBlackCorrection: v }))}
      />
      <ScrubSlider
        label={tz('Scan softness', '扫描柔化')}
        sublabel="px"
        value={p.scannerLensBlur}
        range={[0, 20]}
        snap={0.5}
        format={(v) => v.toFixed(1)}
        onChange={(v) => setParams((q) => ({ ...q, scannerLensBlur: v }))}
        testId="scanner-softness"
      />
    </Section>
  );
}

function WhiteBalanceSection() {
  const a = useSession(
    useShallow((s) => ({
      temperature: s.sidecar.adjustments.temperature,
      tint: s.sidecar.adjustments.tint,
    })),
  );
  return (
    <Section id="wb2" title={t('sectionWhiteBalance')} trailing={t('statusRightRailWBScope')} onReset={() => setAdjustments((q) => ({ ...q, temperature: 0, tint: 0 }))} resetHelp={t('helpReset')}>
      <ScrubSlider label={t('cameraTemperature')} value={a.temperature} range={[-100, 100]} snap={5} format={signed(0)} gradient="var(--grad-camera-temperature)" onChange={(v) => setAdjustments((q) => ({ ...q, temperature: v }))} />
      <ScrubSlider label={t('cameraTint')} value={a.tint} range={[-100, 100]} snap={5} format={signed(0)} gradient="var(--grad-camera-tint)" onChange={(v) => setAdjustments((q) => ({ ...q, tint: v }))} />
    </Section>
  );
}

function ExposureSection() {
  const a = useSession(
    useShallow((s) => ({
      exposure: s.sidecar.adjustments.exposure,
      contrast: s.sidecar.adjustments.contrast,
      brightness: s.sidecar.adjustments.brightness,
      saturation: s.sidecar.adjustments.saturation,
      highlights: s.sidecar.adjustments.highlights,
      shadows: s.sidecar.adjustments.shadows,
      blackPoint: s.sidecar.adjustments.blackPoint,
      whitePoint: s.sidecar.adjustments.whitePoint,
    })),
  );
  const row = (label: string, key: 'exposure' | 'contrast' | 'brightness' | 'saturation' | 'highlights' | 'shadows' | 'blackPoint' | 'whitePoint', range: [number, number], digits: number, snap: number) => (
    <ScrubSlider key={key} label={label} value={a[key]} range={range} snap={snap} format={signed(digits)} onChange={(v) => setAdjustments((q) => ({ ...q, [key]: v }))} testId={'adj-' + key} />
  );
  return (
    <Section
      id="exposure2"
      title={t('sectionExposure')}
      onReset={() => setAdjustments((q) => ({ ...q, exposure: 0, contrast: 0, brightness: 0, saturation: 0, highlights: 0, shadows: 0, blackPoint: 0, whitePoint: 0 }))}
      resetHelp={t('helpReset')}
    >
      {row(t('clipExposure'), 'exposure', [-3, 3], 2, 1 / 3)}
      {row(t('exposureContrast'), 'contrast', [-50, 50], 0, 5)}
      {row(t('exposureBrightness'), 'brightness', [-50, 50], 0, 5)}
      {row(t('exposureSaturation'), 'saturation', [-100, 100], 0, 5)}
      {row(t('exposureHighlights'), 'highlights', [-100, 100], 0, 5)}
      {row(t('exposureShadows'), 'shadows', [-100, 100], 0, 5)}
      {row(t('exposureBlackPoint'), 'blackPoint', [0, 50], 0, 1)}
      {row(t('exposureWhitePoint'), 'whitePoint', [0, 50], 0, 1)}
    </Section>
  );
}

const CHANNEL_LABEL: Record<CurveChannel, () => string> = {
  rgb: () => 'RGB',
  luma: () => t('curveLuma'),
  red: () => t('curveRed'),
  green: () => t('curveGreen'),
  blue: () => t('curveBlue'),
};

function CurveSection() {
  const [ch, setCh] = useState<CurveChannel>('rgb');
  return (
    <Section
      id="curve"
      title={t('sectionCurve')}
      onReset={() => setAdjustments((q) => ({ ...q, curves: { ...q.curves, [ch]: { points: [[0, 0], [1, 1]] } } }))}
      resetHelp={t('helpReset')}
      menu={[{ label: t('helpResetChannels'), onSelect: () => setAdjustments((q) => ({ ...q, curves: { rgb: { points: [[0, 0], [1, 1]] }, luma: { points: [[0, 0], [1, 1]] }, red: { points: [[0, 0], [1, 1]] }, green: { points: [[0, 0], [1, 1]] }, blue: { points: [[0, 0], [1, 1]] } } })) }]}
    >
      <div className="row" style={{ gap: 4 }}>
        {CURVE_CHANNELS.map((c) => (
          <Button key={c} variant={c === ch ? 'primary' : 'secondary'} className="compact" onClick={() => setCh(c)}>
            {CHANNEL_LABEL[c]()}
          </Button>
        ))}
      </div>
      <CurveEditor channel={ch} />
    </Section>
  );
}

const ZONES: { key: 'master' | 'shadows' | 'midtones' | 'highlights'; label: () => string }[] = [
  { key: 'master', label: () => tz('Master', '整体') },
  { key: 'shadows', label: () => t('exposureShadows') },
  { key: 'midtones', label: () => t('balanceMidtones') },
  { key: 'highlights', label: () => t('exposureHighlights') },
];

function ColorBalanceSection() {
  const cb = useSession((s) => s.sidecar.adjustments.colorBalance);
  const [zone, setZone] = useState<(typeof ZONES)[number]['key']>('master');
  const z = cb[zone];
  const setZ = (patch: Partial<ColorZone>) => setAdjustments((q) => ({ ...q, colorBalance: { ...q.colorBalance, [zone]: { ...q.colorBalance[zone], ...patch } } }));
  return (
    <Section
      id="colorbalance"
      title={t('sectionColorBalance')}
      onReset={() => setAdjustments((q) => ({ ...q, colorBalance: { master: zero, shadows: zero, midtones: zero, highlights: zero } }))}
      resetHelp={t('helpReset')}
    >
      <div className="row" style={{ gap: 4 }}>
        {ZONES.map((zz) => (
          <Button key={zz.key} variant={zz.key === zone ? 'primary' : 'secondary'} className="compact" onClick={() => setZone(zz.key)}>
            {zz.label()}
          </Button>
        ))}
      </div>
      <HueWheel zone={z} onChange={setZ} />
      <ScrubSlider label={tz('Hue', '色相')} value={z.hue} range={[0, 360]} snap={15} format={(v) => v.toFixed(0) + '°'} gradient="var(--grad-hue)" onChange={(v) => setZ({ hue: v })} />
      <ScrubSlider label={t('exposureSaturation')} value={z.saturation} range={[0, 1]} snap={0.05} onChange={(v) => setZ({ saturation: v })} />
      <ScrubSlider label={tz('Luminance', '亮度')} value={z.luminance} range={[-1, 1]} snap={0.05} format={signed(2)} onChange={(v) => setZ({ luminance: v })} />
    </Section>
  );
}
const HSL_LABELS: (() => string)[] = [
  () => tz('Reds', '红色'),
  () => tz('Oranges', '橙色'),
  () => tz('Yellows', '黄色'),
  () => tz('Greens', '绿色'),
  () => tz('Aqua', '青色'),
  () => tz('Blues', '蓝色'),
  () => tz('Purples', '紫色'),
  () => tz('Magentas', '品红'),
];

function HslSection() {
  const hsl = useSession((s) => s.sidecar.adjustments.hsl);
  const [band, setBand] = useState(0);
  const bands = hsl ?? hslDefault();
  const b = bands[band] ?? { hue: 0, saturation: 0, luminance: 0 };
  const patch = (p: Partial<typeof b>) =>
    setAdjustments((q) => ({
      ...q,
      hsl: (q.hsl ?? hslDefault()).map((x, i) => (i === band ? { ...x, ...p } : x)),
    }));
  return (
    <Section
      id="hsl"
      title={tz('Color mixer', '颜色混合')}
      onReset={() => setAdjustments((q) => ({ ...q, hsl: hslDefault() }))}
      resetHelp={tz('Reset the color mixer', '重置颜色混合')}
    >
      <div className="row" style={{ gap: 4, flexWrap: 'wrap' }}>
        {HSL_LABELS.map((label, i) => (
          <Button key={i} variant={i === band ? 'primary' : 'secondary'} className="compact" onClick={() => setBand(i)}>
            {label()}
          </Button>
        ))}
      </div>
      <ScrubSlider
        label={tz('Hue', '色相')}
        value={b.hue}
        range={[-100, 100]}
        snap={5}
        format={signed(0)}
        gradient="var(--grad-hue)"
        onChange={(v) => patch({ hue: v })}
      />
      <ScrubSlider
        label={tz('Saturation', '饱和度')}
        value={b.saturation}
        range={[-100, 100]}
        snap={5}
        format={signed(0)}
        onChange={(v) => patch({ saturation: v })}
      />
      <ScrubSlider
        label={tz('Luminance', '明度')}
        value={b.luminance}
        range={[-100, 100]}
        snap={5}
        format={signed(0)}
        onChange={(v) => patch({ luminance: v })}
      />
    </Section>
  );
}

const zero: ColorZone = { hue: 0, saturation: 0, luminance: 0 };

/** A small hue/saturation disc: drag to set both (the Mac's ColorWheel, simplified). */
function HueWheel({ zone, onChange }: { zone: ColorZone; onChange: (z: Partial<ColorZone>) => void }) {
  const ref = useRef<SVGSVGElement>(null);
  const R = 46;
  const move = useFrameQueue<Partial<ColorZone>>((z) => onChange(z));
  const at = (e: React.PointerEvent) => {
    const r = ref.current!.getBoundingClientRect();
    const dx = e.clientX - (r.left + r.width / 2);
    const dy = e.clientY - (r.top + r.height / 2);
    const sat = Math.min(1, Math.hypot(dx, dy) / R);
    const hue = ((Math.atan2(-dy, dx) * 180) / Math.PI + 360) % 360;
    return { hue, saturation: sat };
  };
  const set = (e: React.PointerEvent) => move.push(at(e));
  const a = (zone.hue * Math.PI) / 180;
  return (
    <div className="row" style={{ justifyContent: 'center' }}>
      <svg
        ref={ref}
        width={R * 2 + 6}
        height={R * 2 + 6}
        viewBox={`${-R - 3} ${-R - 3} ${R * 2 + 6} ${R * 2 + 6}`}
        onPointerDown={(e) => {
          (e.target as Element).setPointerCapture(e.pointerId);
          move.cancel();
          move.push(at(e));
        }}
        onPointerMove={(e) => e.buttons && set(e)}
        onPointerUp={() => move.flush()}
        onPointerCancel={() => move.cancel()}
        style={{ cursor: 'crosshair' }}
      >
        <defs>
          <radialGradient id="wheel-fade">
            <stop offset="0" style={{ stopColor: 'var(--card)', stopOpacity: 1 }} />
            <stop offset="1" style={{ stopColor: 'var(--card)', stopOpacity: 0 }} />
          </radialGradient>
        </defs>
        <circle r={R} fill="none" stroke="url(#hue)" />
        {Array.from({ length: 36 }, (_, i) => {
          const a0 = (i * 10 * Math.PI) / 180;
          const a1 = ((i + 1) * 10 * Math.PI) / 180;
          return <path key={i} d={`M0 0 L${R * Math.cos(a0)} ${-R * Math.sin(a0)} A${R} ${R} 0 0 0 ${R * Math.cos(a1)} ${-R * Math.sin(a1)} Z`} fill={`hsl(${i * 10 + 5} 55% 50%)`} />;
        })}
        <circle r={R} fill="url(#wheel-fade)" />
        <circle cx={zone.saturation * R * Math.cos(a)} cy={-zone.saturation * R * Math.sin(a)} r={4} fill="none" stroke="var(--knob)" strokeWidth={1.5} />
      </svg>
    </div>
  );
}
