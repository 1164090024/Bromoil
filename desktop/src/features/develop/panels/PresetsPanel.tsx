// PresetsPanel.tsx — named looks: save the current film, paper and grade,
// apply one with a click, rename, update or delete it. The list is the user's
// own data (ui2.presets), not a project setting.

import { useState } from 'react';
import { Ellipsis } from '../../../controls/icons';
import { Button, IconButton, Menu } from '../../../design/primitives';
import { tz } from '../../../i18n';
import { LayoutItem, LayoutList } from '../../../motion/primitives';
import { applyLook, applyLookToPicked, useSession } from '../../../state/session';
import { presetsStore, usePresets } from '../../../state/presets';
import { encodePresetText, parsePresetText, type PresetParseError } from '@shared/presetText';

function presetImportMessage(code: PresetParseError | 'clipboard'): string {
  switch (code) {
    case 'empty':
      return tz('The clipboard is empty or the preset text is too large.', '剪贴板为空，或预设文本过大。');
    case 'magic':
      return tz('This is not a Bromoil preset.', '这不是 Bromoil 预设文本。');
    case 'line':
      return tz('The preset text has an unexpected line.', '预设文本中有无法识别的行。');
    case 'no-look':
      return tz('The preset text has no look.', '预设文本缺少调色数据。');
    case 'json':
    case 'shape':
      return tz('The preset look is not valid.', '预设的调色数据无效。');
    case 'params':
      return tz('The preset has no film settings.', '预设缺少胶片设置。');
    case 'adjustments':
      return tz('The preset has no grade settings.', '预设缺少调色设置。');
    case 'read':
      return tz('The preset settings could not be read.', '无法读取预设设置。');
    case 'clipboard':
      return tz('The clipboard is not available.', '无法访问剪贴板。');
  }
}

export function PresetsPanel() {
  const items = usePresets((s) => s.items);
  const selection = useSession((s) => s.selection);
  const picked = useSession((s) => s.picked);
  const params = useSession((s) => s.sidecar.params);
  const adjustments = useSession((s) => s.sidecar.adjustments);
  const [name, setName] = useState('');
  const [renaming, setRenaming] = useState<{ id: string; name: string } | null>(null);
  const [notice, setNotice] = useState('');

  const save = () => {
    const clean = name.trim();
    if (!clean || !selection) return;
    presetsStore.getState().save(clean, params, adjustments);
    setName('');
    setNotice('');
  };

  const importClipboard = async () => {
    try {
      const text = await navigator.clipboard.readText();
      const parsed = parsePresetText(text);
      if (!parsed.ok) {
        setNotice(presetImportMessage(parsed.error));
        return;
      }
      presetsStore.getState().save(parsed.name, parsed.params, parsed.adjustments);
      setNotice(tz('Preset imported.', '已导入预设。'));
    } catch {
      setNotice(presetImportMessage('clipboard'));
    }
  };

  const commitRename = () => {
    if (!renaming) return;
    if (renaming.name.trim()) presetsStore.getState().rename(renaming.id, renaming.name);
    setRenaming(null);
  };

  return (
    <div className="panel-section" data-testid="presets-panel">
      <div className="panel-head">
        <span className="panel-title">{tz('Presets', '预设')}</span>
        <span className="panel-count">{items.length}</span>
      </div>
      <div className="preset-save">
        <input
          className="rail-input"
          value={name}
          maxLength={48}
          disabled={!selection}
          placeholder={tz('Name this look', '给这套参数命名')}
          onChange={(e) => setName(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') save();
            if (e.key === 'Escape') setName('');
          }}
          aria-label={tz('Preset name', '预设名称')}
          data-testid="preset-name"
        />
        <Button variant="primary" disabled={!selection || !name.trim()} onClick={save} data-testid="preset-save">
          {tz('Save', '保存')}
        </Button>
      </div>
      <div className="row" style={{ gap: 8, marginTop: 6 }}>
        <Button onClick={() => void importClipboard()} data-testid="preset-import">
          {tz('Import from clipboard', '从剪贴板导入')}
        </Button>
      </div>
      {notice && <p className="caption" role="status">{notice}</p>}
      {items.length === 0 ? (
        <p className="rail-empty">{tz('Save the current film, paper and grade as a look you can reuse.', '把当前胶片、相纸与调色保存成可复用的预设。')}</p>
      ) : (
        <div className="preset-list" role="listbox" aria-label={tz('Presets', '预设')}>
          <LayoutList>
            {items
              .slice()
              .reverse()
              .map((p) => (
                <LayoutItem key={p.id} className="preset-row">
                {renaming?.id === p.id ? (
                  <input
                    className="rail-input"
                    autoFocus
                    value={renaming.name}
                    maxLength={48}
                    onChange={(e) => setRenaming({ id: p.id, name: e.target.value })}
                    onBlur={commitRename}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') commitRename();
                      if (e.key === 'Escape') setRenaming(null);
                    }}
                    aria-label={tz('Rename preset', '重命名预设')}
                  />
                ) : (
                  <button
                    className="preset-apply"
                    disabled={!selection}
                    onClick={() => applyLook(p.name, p.params, p.adjustments)}
                    title={p.name}
                    data-preset={p.id}
                  >
                    {p.name}
                  </button>
                )}
                <Menu.Root>
                  <Menu.Trigger asChild>
                    <IconButton className="preset-menu" label={tz('Preset actions', '预设操作')}>
                      <Ellipsis />
                    </IconButton>
                  </Menu.Trigger>
                  <Menu.Portal>
                    <Menu.Content align="end" sideOffset={4}>
                      <Menu.Item
                        disabled={!selection}
                        onSelect={() => presetsStore.getState().overwrite(p.id, params, adjustments)}
                      >
                        <Menu.Check />
                        {tz('Update from current', '更新为当前')}
                      </Menu.Item>
                      <Menu.Item onSelect={() => setRenaming({ id: p.id, name: p.name })}>
                        <Menu.Check />
                        {tz('Rename…', '重命名…')}
                      </Menu.Item>
                      <Menu.Item
                        disabled={!selection}
                        onSelect={() =>
                          void applyLookToPicked(p.name, p.params, p.adjustments).then(() =>
                            setNotice(
                              picked.some((x) => x !== selection)
                                ? tz(`Applied to ${picked.filter((x) => x !== selection).length} more picked frame(s).`, `已套用到另外 ${picked.filter((x) => x !== selection).length} 张选中的照片。`)
                                : tz('Applied to the open frame.', '已套用到当前照片。'),
                            ),
                          )
                        }
                      >
                        <Menu.Check />
                        {picked.some((x) => x !== selection)
                          ? tz('Apply to picked frames', '套用到选中的照片')
                          : tz('Apply to open frame', '套用到当前照片')}
                      </Menu.Item>
                      <Menu.Item
                        onSelect={() => {
                          const text = encodePresetText(p.name, p.params, p.adjustments);
                          void navigator.clipboard
                            .writeText(text)
                            .then(() => setNotice(tz('Preset copied as text.', '预设已复制为文本。')))
                            .catch(() => setNotice(presetImportMessage('clipboard')));
                        }}
                      >
                        <Menu.Check />
                        {tz('Share as text', '分享为文本')}
                      </Menu.Item>
                      <Menu.Separator />
                      <Menu.Item onSelect={() => presetsStore.getState().remove(p.id)}>
                        <Menu.Check />
                        {tz('Delete', '删除')}
                      </Menu.Item>
                    </Menu.Content>
                  </Menu.Portal>
                </Menu.Root>
                </LayoutItem>
              ))}
          </LayoutList>
        </div>
      )}
    </div>
  );
}
