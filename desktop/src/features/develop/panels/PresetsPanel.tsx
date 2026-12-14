// PresetsPanel.tsx — named looks: save the current film, paper and grade,
// apply one with a click, rename, update or delete it. The list is the user's
// own data (ui2.presets), not a project setting.

import { useState } from 'react';
import { Ellipsis } from '../../../controls/icons';
import { Button, IconButton, Menu } from '../../../design/primitives';
import { tz } from '../../../i18n';
import { LayoutItem, LayoutList } from '../../../motion/primitives';
import { applyLook, useSession } from '../../../state/session';
import { presetsStore, usePresets } from '../../../state/presets';

export function PresetsPanel() {
  const items = usePresets((s) => s.items);
  const selection = useSession((s) => s.selection);
  const params = useSession((s) => s.sidecar.params);
  const adjustments = useSession((s) => s.sidecar.adjustments);
  const [name, setName] = useState('');
  const [renaming, setRenaming] = useState<{ id: string; name: string } | null>(null);

  const save = () => {
    const clean = name.trim();
    if (!clean || !selection) return;
    presetsStore.getState().save(clean, params, adjustments);
    setName('');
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
