// MasksPanel.tsx — local-adjustment masks for the open frame: add a linear or
// radial mask, pick the exposure under it, set its softness, invert or remove
// it. The selected mask's handles are on the canvas.

import { Checkbox, ScrubSlider, signed } from '../controls/controls';
import { tz } from '../i18n';
import { setMasks, setSelectedMask, useSession } from '../state/session';
import { useUiScale } from '../state/uiScale';
import { MAX_MASKS, type MaskLayer, newMask } from '@shared/masks';

export function MasksPanel() {
  const masks = useSession((s) => s.sidecar.masks);
  const selected = useSession((s) => s.selectedMask);
  const scale = useUiScale();
  const native = useSession((s) => s.sourceSize ?? s.nativeSize);
  const aspect = native ? native.width / native.height : 1.5;
  const mask = masks.find((m) => m.id === selected) ?? null;

  const add = (kind: 'linear' | 'radial') => {
    const base = kind === 'linear' ? tz('Linear', '线性') : tz('Radial', '径向');
    const m = newMask(kind, masks.length, aspect, `${base} ${masks.length + 1}`);
    setMasks((list) => [...list, m], tz('Add a mask', '添加蒙版'));
    setSelectedMask(m.id);
  };

  const update = (id: string, patch: Partial<MaskLayer> | ((m: MaskLayer) => MaskLayer), label: string) => {
    setMasks(
      (list) => list.map((m) => (m.id === id ? (typeof patch === 'function' ? patch(m) : { ...m, ...patch }) : m)),
      label,
    );
  };

  return (
    <div className="panel-section" data-testid="masks-panel">
      <div className="panel-head">
        <span className="panel-title">{tz('Local adjustments', '局部调整')}</span>
        <span className="panel-count">{masks.length}</span>
        <button className="icon-btn" style={{ width: 'auto', padding: `0 ${6 * scale}px`, height: 18 * scale, fontSize: 'var(--fs-small)' }} disabled={masks.length >= MAX_MASKS} onClick={() => add('linear')} title={tz('Add a linear mask', '添加线性蒙版')}>
          {tz('+ Linear', '+ 线性')}
        </button>
        <button className="icon-btn" style={{ width: 'auto', padding: `0 ${6 * scale}px`, height: 18 * scale, fontSize: 'var(--fs-small)' }} disabled={masks.length >= MAX_MASKS} onClick={() => add('radial')} title={tz('Add a radial mask', '添加径向蒙版')}>
          {tz('+ Radial', '+ 径向')}
        </button>
      </div>

      {masks.length === 0 ? (
        <p className="rail-empty">{tz('Brighten or darken one part of the frame with a linear or radial mask.', '用线性或径向蒙版单独提亮/压暗画面的一部分。')}</p>
      ) : (
        <div className="mask-list" role="listbox" aria-label={tz('Masks', '蒙版')}>
          {masks.map((m) => (
            <div key={m.id} className={'mask-row' + (m.id === selected ? ' on' : '') + (m.visible ? '' : ' off')}>
              <button
                className={'mask-eye' + (m.visible ? '' : ' off')}
                title={m.visible ? tz('Applied (click to disable)', '已启用（点击停用）') : tz('Disabled (click to enable)', '已停用（点击启用）')}
                onClick={() => update(m.id, { visible: !m.visible }, tz('Enable mask', '启用蒙版'))}
              >
                {m.visible ? '●' : '○'}
              </button>
              <button className="mask-name" onClick={() => setSelectedMask(m.id)} title={m.name}>
                {m.name}
              </button>
              <button
                className="mask-delete"
                title={tz('Delete the mask', '删除蒙版')}
                onClick={() => {
                  setMasks((list) => list.filter((x) => x.id !== m.id), tz('Delete mask', '删除蒙版'));
                  if (selected === m.id) setSelectedMask(null);
                }}
              >
                ×
              </button>
            </div>
          ))}
        </div>
      )}

      {mask && (
        <div className="mask-editor">
          <ScrubSlider
            label={tz('Exposure', '曝光')}
            sublabel={tz('stops under the mask', '蒙版下的档数')}
            value={mask.stops}
            range={[-2, 2]}
            snap={0.1}
            format={signed(1)}
            onChange={(v) => update(mask.id, { stops: v }, tz('Mask exposure', '蒙版曝光'))}
            testId="mask-stops"
          />
          <ScrubSlider
            label={tz('Feather', '羽化')}
            value={mask.shape.feather}
            range={[0, 1]}
            snap={0.05}
            format={(v) => v.toFixed(2)}
            onChange={(v) =>
              update(
                mask.id,
                (m) =>
                  m.shape.kind === 'radial'
                    ? { ...m, shape: { ...m.shape, feather: v } }
                    : { ...m, shape: { ...m.shape, feather: v } },
                tz('Mask feather', '蒙版羽化'),
              )
            }
          />
          <ScrubSlider
            label={tz('Opacity', '不透明度')}
            value={mask.coverage}
            range={[0, 1]}
            snap={0.05}
            format={(v) => v.toFixed(2)}
            onChange={(v) => update(mask.id, { coverage: v }, tz('Mask opacity', '蒙版不透明度'))}
          />
          <div className="row">
            <span className="row-label">{tz('Invert', '反向')}</span>
            <Checkbox on={mask.invert} label={tz('Invert', '反向')} onChange={() => update(mask.id, { invert: !mask.invert }, tz('Invert mask', '蒙版反向'))} />
          </div>
          <p className="caption">{tz('Drag the handles on the photograph to place the mask.', '在照片上拖动控制点来摆放蒙版。')}</p>
        </div>
      )}
    </div>
  );
}
