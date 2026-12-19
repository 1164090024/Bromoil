// Dialogs.tsx — Settings (`Windows/SettingsWindow.swift`, the pages this port
// carries), About (licences: CC BY-SA requires the attribution be visible),
// and the engine-failure dialog.

import { useEffect, useState } from 'react';
import { PillMenu, ToggleRow } from '../controls/controls';
import { Button, Dialog, TabStrip } from '../design/primitives';
import { t, tz } from '../i18n';
import { host, type GpuDevice } from '../host/client';
import { platform, type AppPaths } from '../platform';
import { previewEdge, previewFlowSnapshot, recomputeFilmFormat, requestPrint, setPages, useSession, sessionStore } from '../state/session';
import { INTERFACE_SCALE_OPTIONS, PREVIEW_EDGES, settingsStore, useSettings, SETTINGS_DEFAULT, type InterfaceScale } from '../state/settings';
import { useUiScale } from '../state/uiScale';
import { featureGate } from '@shared/params';
import { currentCompat } from '@shared/compat';
import { buildDiag, safe } from '@shared/diag';
import { formatPerfSummary, formatPerfTrail, snapshotPerfTrace } from '@shared/perfTrace';

export function SettingsDialog() {
  const open = useSession((s) => s.settingsOpen);
  const page = useSettings((s) => s.settingsPage);
  const st = useSettings((s) => s);
  const scale = useUiScale();
  const hello = useSession((s) => s.hello);
  const hostState = useSession((s) => s.hostState);
  const perf = useSession((s) => s.renderPerf);
  const gate = useSessionGate();
  const [paths, setPaths] = useState<AppPaths | null>(null);
  const [diag, setDiag] = useState<string>('');
  const [diagCopied, setDiagCopied] = useState(false);
  const [devices, setDevices] = useState<GpuDevice[] | null>(null);
  useEffect(() => {
    if (open) {
      void platform().appPaths().then(setPaths);
      void host()
        .diagnostics()
        .then((d) => setDiag(JSON.stringify(d, null, 1)))
        .catch(() => {});
    }
  }, [open, page]);
  useEffect(() => {
    if (!open || page !== 'rendering') return;
    let cancelled = false;
    host()
      .devices()
      .then((r) => !cancelled && setDevices(r.available ? r.devices : []))
      .catch(() => !cancelled && setDevices([]));
    return () => {
      cancelled = true;
    };
  }, [open, page]);
  const set = settingsStore.getState().set;
  return (
    <Dialog open={open} onClose={() => setPages({ settingsOpen: false })} title={tz('Settings', '设置')} testId="settings" doneLabel={tz('Done', '完成')}>
      <TabStrip
        variant="dialog"
        value={page}
        onChange={(p) => set('settingsPage', p)}
        items={
          [
            { id: 'general', label: t('setTabGeneral') },
            { id: 'rendering', label: t('setTabRendering') },
            { id: 'diagnostics', label: t('setTabDiagnostics') },
          ] as const
        }
      />
      <div className="dialog-body rail right" style={{ background: 'transparent' }}>
        {page === 'general' && (
          <>
            <div className="settings-group">
              <h3>{t('setLanguage')}</h3>
              <PillMenu
                label={t('setLanguage')}
                value={st.language}
                options={[
                  { value: 'system', label: t('languageFollowSystem') },
                  { value: 'english', label: 'English' },
                  { value: 'simplifiedChinese', label: '简体中文 (zh-Hans)' },
                ]}
                onChange={(v) => set('language', v)}
                testId="language"
              />
              <div className="caption">{t('setLanguageCaption')}</div>
            </div>
            <div className="settings-group">
              <h3>{t('setInterface')}</h3>
              <PillMenu
                label={t('setScale')}
                value={st.interfaceScale}
                options={INTERFACE_SCALE_OPTIONS.map((s) => ({
                  value: s,
                  label: s === 'auto' ? tz(`Auto (${Math.round(scale * 100)} %)`, `自动（${Math.round(scale * 100)}%）`) : `${s} %`,
                }))}
                onChange={(v) => set('interfaceScale', v as InterfaceScale)}
              />
              <div className="caption">{t('setScaleCaption')}</div>
              <div className="row">
                <Button
                  onClick={() => {
                    for (const k of ['interfaceScale', 'leftCollapsed', 'rightCollapsed', 'filmstripCollapsed', 'leftWidth', 'rightWidth', 'filmstripHeight', 'leftTab', 'collapsedSections'] as const) set(k, SETTINGS_DEFAULT[k] as never);
                  }}
                >
                  {t('setResetLayout')}
                </Button>
              </div>
            </div>
          </>
        )}
        {page === 'rendering' && (
          <>
            <div className="settings-group">
              <h3>{tz('Graphics card', '显卡')}</h3>
              {devices === null ? (
                <div className="caption">{tz('Reading the device list…', '正在读取设备列表…')}</div>
              ) : devices.length === 0 ? (
                <div className="caption">{tz('No Vulkan device was listed; the engine cannot render.', '未列出 Vulkan 设备，引擎无法渲染。')}</div>
              ) : (
                <>
                  <PillMenu
                    label={tz('Render on', '渲染设备')}
                    value={st.renderDevice ?? -1}
                    options={[
                      { value: -1, label: tz('Auto', '自动') },
                      ...devices.map((d) => ({ value: d.index, label: `${d.name} · ${d.vram_mb} MB` })),
                    ]}
                    onChange={(v) => {
                      const device = v < 0 ? null : v;
                      set('renderDevice', device);
                      void host().restart(device);
                    }}
                  />
                  <div className="caption">
                    {tz(
                      'Auto picks by device type and memory, so a compute card with more memory can win over the card the display is on. Pin that card if the canvas is slow or the engine fails to start.',
                      '自动按设备类型与显存选择，显存更大的计算卡可能压过显示器所在的卡。画布很慢或引擎起不来时，请固定到那张卡。',
                    )}
                  </div>
                </>
              )}
            </div>
            <div className="settings-group">
              <h3>{tz('Preview', '预览')}</h3>
              <PillMenu
                label={tz('Preview', '预览')}
                value={st.previewLongEdge}
                options={PREVIEW_EDGES.map((e) => ({ value: e, label: `${e} px` }))}
                onChange={(v) => {
                  const before = previewEdge();
                  set('previewLongEdge', v);
                  // Request only when the effective (viewport-capped) edge moved.
                  if (previewEdge() !== before) void requestPrint();
                }}
              />
              <div className="caption">
                {tz(
                  "The resolution every interactive edit renders at. The frame's own resolution is rendered separately once an edit settles, so this trades responsiveness while dragging against nothing in the finished picture.",
                  '每次交互编辑的渲染分辨率。编辑停下后会另外按照片本身的分辨率渲染，所以这里只是拖动时的流畅度，与最终画面无关。',
                )}
              </div>
            </div>
            <div className="settings-group">
              <h3>{tz('Film effects', '胶片效果')}</h3>
              <ToggleRow
                label={tz('Crop re-maps the frame', '裁剪重新映射画幅')}
                on={st.recalculateEffectsAfterCrop}
                onChange={(v) => {
                  set('recalculateEffectsAfterCrop', v);
                  queueMicrotask(recomputeFilmFormat);
                }}
              />
              <div className="caption">{tz('Whether cropping changes the physical scale of grain, halation and glare. Off — the default, and the physically true answer — the crop shows less of the same negative.', '裁剪是否改变颗粒、光晕与耀光的物理尺度。关闭（默认，也是物理上正确的做法）时，裁剪只是看到同一张负片的更小部分。')}</div>
              <ToggleRow label={tz('Decouple effects', '分离效果强度')} on={st.decoupleEffects} onChange={(v) => set('decoupleEffects', v)} />
              <div className="caption">{tz('Show a strength for each film effect beside its switch. The strengths belong to the frame: turning this off hides the sliders and changes no picture.', '在每个胶片效果的开关旁显示强度滑块。强度属于照片本身：关闭此项只会隐藏滑块，不会改变任何画面。')}</div>
            </div>
            <div className="settings-group">
              <h3>{tz('Digital Intermediate', '数字中间片')}</h3>
              <ToggleRow
                label={tz('Blue compensation', '蓝色补偿')}
                on={st.diBlueCompensation}
                disabled={!gate.digitalIntermediate}
                reason={tz('The Digital Intermediate is not available with this engine yet.', '此引擎暂不支持数字中间片。')}
                onChange={(v) => {
                  set('diBlueCompensation', v);
                  const s = sessionStore.getState();
                  sessionStore.setState({ gate: featureGate(s.unsupported, v) });
                }}
              />
            </div>
          </>
        )}
        {page === 'diagnostics' && (
          <>
            <div className="settings-group">
              <h3>{tz('This session', '本次会话')}</h3>
              <div className="caption">
                {tz('App', '应用')}: {paths?.version ?? '—'} · {paths?.os ?? ''}
                <br />
                {tz('Engine', '引擎')}: {hello ? `${hello.host_version} — ${hello.build_info}` : hostState.phase}
                <br />
                GPU: {hello?.backend?.device_name ?? '—'} ({hello?.backend?.api ?? '—'}) · {tz('Render core', '渲染核心')}: {String(hello?.capabilities?.backend?.render_core ?? '—')}
                <br />
                {tz('Not available here', '此处不可用')}: {(hello?.capabilities?.backend?.unsupported_features as string[] | undefined)?.join(', ') || '—'}
              </div>
            </div>
            <div className="settings-group">
              <h3>{tz('Render timing', '渲染耗时')}</h3>
              <div className="caption num" data-testid="render-perf">
                {perf.last ? (
                  <>
                    {tz('Last', '最近')}: {perf.last.kind} {perf.last.width}×{perf.last.height} · {Math.round(perf.last.totalMs)} ms
                    <br />
                    {tz('Engine / host / transform / IPC', '引擎 / 主机 / 变换 / 传输')}: {Math.round(perf.last.engineMs)} / {Math.round(perf.last.renderMs)} / {Math.round(perf.last.transformMs)} / {Math.round(Math.max(0, perf.last.totalMs - perf.last.renderMs - perf.last.transformMs))} ms
                    <br />
                    {tz('Live avg / max', '预览 平均 / 最大')}: {Math.round(perf.liveRenders ? perf.liveTotalMs / perf.liveRenders : 0)} / {Math.round(perf.liveMaxMs)} ms · {tz('Full avg / max', '全尺寸 平均 / 最大')}: {Math.round(perf.fullRenders ? perf.fullTotalMs / perf.fullRenders : 0)} / {Math.round(perf.fullMaxMs)} ms · {tz('Cancelled', '已取消')}: {perf.cancelled} · {tz('Cache hits', '缓存命中')}: {perf.cacheHits}
                  </>
                ) : (
                  tz('No render yet.', '尚无渲染。')
                )}
              </div>
            </div>
            <div className="settings-group">
              <h3>{tz('Logs and settings', '日志与设置')}</h3>
              <div className="caption mono">
                {tz('Logs', '日志')}: {paths?.logs}
                <br />
                {tz('Sidecars', '设置文件')}: {paths?.sidecars}
              </div>
              <div className="row" style={{ gap: 8 }}>
                <Button onClick={() => paths && void platform().reveal(paths.logs)}>
                  {tz('Show logs', '显示日志')}
                </Button>
                <Button onClick={() => paths && void platform().reveal(paths.sidecars)}>
                  {tz('Show sidecars', '显示设置文件')}
                </Button>
                <Button onClick={() => void host().restart()}>
                  {tz('Restart engine', '重启引擎')}
                </Button>
              </div>
            </div>
            <div className="settings-group">
              <h3>{tz('Shareable report', '可分享诊断信息')}</h3>
              <div className="caption">
                {tz(
                  'A redacted report with the build, GPU, capabilities and preview plan. It never includes paths or pixels.',
                  '一份已脱敏的诊断报告，包含版本、显卡、引擎能力与预览档位，不包含路径或像素。',
                )}
              </div>
              <div className="row" style={{ gap: 8 }}>
                <Button
                  data-testid="copy-diag"
                  onClick={() => {
                    const s = sessionStore.getState();
                    const flow = previewFlowSnapshot();
                    const traceSnap = snapshotPerfTrace();
                    const report = buildDiag({
                      appVersion: paths?.version,
                      os: paths?.os,
                      hostPhase: hostState.phase,
                      hostError: hostState.phase === 'failed' ? hostState.reason + (hostState.detail ? `: ${hostState.detail}` : '') : undefined,
                      hello,
                      perf,
                      settings: {
                        previewLongEdge: st.previewLongEdge,
                        renderDevice: st.renderDevice,
                        interfaceScale: String(st.interfaceScale),
                        language: st.language,
                      },
                      frame: {
                        kind: s.frameKind ?? undefined,
                        width: s.nativeSize?.width,
                        height: s.nativeSize?.height,
                        previewLongEdge: previewEdge(),
                        previewLevel: flow.scale,
                        previewEmaMs: flow.emaMs,
                        film: s.sidecar.params.filmStock,
                        paper: s.sidecar.params.printStock,
                      },
                      compat: (() => {
                        const c = currentCompat();
                        return { rev: c.rev, plan: c.plan, fired: c.fired };
                      })(),
                      trace: `${formatPerfSummary(traceSnap)}${traceSnap.events.length ? `; trail[${formatPerfTrail(12, traceSnap)}]` : ''}`,
                      notes: s.lastError ? [s.lastError] : [],
                    });
                    if (!safe(report)) return;
                    void navigator.clipboard
                      ?.writeText(report)
                      .then(() => setDiagCopied(true))
                      .catch(() => setDiagCopied(false));
                  }}
                >
                  {diagCopied ? tz('Copied', '已复制') : tz('Copy diagnostics', '复制诊断信息')}
                </Button>
              </div>
            </div>
            <div className="settings-group">
              <h3>{tz('Engine host', '引擎进程')}</h3>
              <div className="mono" style={{ maxHeight: 180, overflow: 'auto' }}>
                {diag}
              </div>
            </div>
          </>
        )}
      </div>
    </Dialog>
  );
}

function useSessionGate() {
  return useSession((s) => s.gate);
}

export function AboutDialog() {
  const open = useSession((s) => s.aboutOpen);
  const [texts, setTexts] = useState<{ name: string; body: string }[]>([]);
  const [paths, setPaths] = useState<AppPaths | null>(null);
  useEffect(() => {
    if (!open) return;
    void platform().appPaths().then(setPaths);
    void Promise.all(
      [
        'Bromoil-GPL-3.0.txt',
        'Profiles-and-LUTs-CC-BY-SA-4.0.txt',
        'Yellowtail-APACHE-2.0.txt',
        'KaushanScript-OFL-1.1.txt',
        'README.txt',
      ].map(async (name) => {
        try {
          const r = await fetch('assets/licenses/' + name);
          return { name, body: r.ok ? await r.text() : '' };
        } catch {
          return { name, body: '' };
        }
      }),
    ).then(setTexts);
  }, [open]);
  return (
    <Dialog open={open} onClose={() => setPages({ aboutOpen: false })} title="Bromoil" testId="about" doneLabel={tz('Done', '完成')}>
      <div className="dialog-body">
        <p>
          {tz('Version', '版本')} {paths?.version ?? '0.1.0'} — {tz('film and print emulation built on the SpektraLab engine, derived from spektrafilm by Andrea Volpato.', '基于 SpektraLab 引擎的胶片与相纸模拟；该引擎派生自 Andrea Volpato 的 spektrafilm。')}
        </p>
        <p className="caption">
          {tz(
            'Bromoil is free software under the GNU GPL, version 3 or later, built on the SpektraLab engine (GPL-3.0-or-later). The film and paper profiles are licensed CC BY-SA 4.0; their attribution follows.',
            'Bromoil 是依据 GNU GPL 第 3 版或更新版本发布的自由软件，基于 SpektraLab 引擎（GPL-3.0-or-later）。胶片与相纸的特性数据依据 CC BY-SA 4.0 授权，署名如下。',
          )}
        </p>
        {texts.map((x) => (
          <details key={x.name}>
            <summary>{x.name}</summary>
            <div className="mono" style={{ maxHeight: 200, overflow: 'auto' }}>
              {x.body || tz('(not bundled in this build)', '（此版本未附带）')}
            </div>
          </details>
        ))}
      </div>
    </Dialog>
  );
}

/** The engine failed to start or keeps dying: say so, in words, with the log tail. */
export function HostFailure() {
  const st = useSession((s) => s.hostState);
  const [detailOpen, setDetailOpen] = useState(false);
  const [tail, setTail] = useState<string>('');
  const failed = st.phase === 'failed';
  useEffect(() => {
    if (!failed) return;
    // The host's own stderr: where a driver says what it could not do.
    void host()
      .diagnostics()
      .then((d) => setTail(((d as { stderr_tail?: string[] }).stderr_tail ?? []).join('\n')))
      .catch(() => {});
  }, [failed]);
  if (st.phase === 'restarting')
    return (
      <div className="host-banner" role="status">
        {tz('The engine stopped and is being restarted…', '引擎已停止，正在重启…')}
      </div>
    );
  if (st.phase !== 'failed') return null;
  const detail = tail || st.detail || '';
  const vulkan = /vulkan|\bvk|no .*device|GPU/i.test(st.reason + ' ' + detail);
  return (
    <Dialog
      open
      title={tz('The render engine could not start', '渲染引擎无法启动')}
      testId="host-failure"
      actions={
        <>
          <Button onClick={() => void platform().appPaths().then((p) => platform().reveal(p.logs))}>
            {tz('Show logs', '显示日志')}
          </Button>
          <Button variant="primary" onClick={() => void host().restart()}>
            {tz('Restart engine', '重启引擎')}
          </Button>
        </>
      }
    >
      <div className="dialog-body">
        <p>{st.reason}</p>
        {vulkan && (
          <p className="caption">
            {tz(
              'Bromoil renders on the GPU through Vulkan. Make sure a Vulkan driver is installed for your graphics card (on Linux: mesa-vulkan-drivers or your vendor’s driver; on Windows: the latest driver from your GPU vendor), then restart the engine.',
              'Bromoil 通过 Vulkan 在 GPU 上渲染。请确认已为显卡安装 Vulkan 驱动（Linux：mesa-vulkan-drivers 或厂商驱动；Windows：显卡厂商的最新驱动），然后重启引擎。',
            )}
          </p>
        )}
        {detail && (
          <details open={detailOpen} onToggle={(e) => setDetailOpen((e.target as HTMLDetailsElement).open)}>
            <summary>{tz('Engine log', '引擎日志')}</summary>
            <div className="mono" style={{ maxHeight: 220, overflow: 'auto' }}>
              {detail}
            </div>
          </details>
        )}
      </div>
    </Dialog>
  );
}
