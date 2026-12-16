import { describe, expect, it } from 'vitest';
import { appMenuModel, shortcutLabel } from './menus';

describe('in-app application menu model', () => {
  it('has the seven desktop menu groups with items and unique ids', () => {
    const groups = appMenuModel();
    expect(groups.map((g) => g.id)).toEqual(['file', 'edit', 'view', 'frame', 'crop', 'tool', 'help']);
    expect(new Set(groups.map((g) => g.id)).size).toBe(groups.length);
    for (const g of groups) {
      expect(g.label.length).toBeGreaterThan(0);
      expect(g.items.filter((e) => e.kind === 'item').length).toBeGreaterThan(0);
    }
  });

  it('shows CmdOrCtrl accelerators as Ctrl in shortcut hints', () => {
    expect(shortcutLabel('CmdOrCtrl+Shift+O')).toBe('Ctrl+Shift+O');
    expect(shortcutLabel('CmdOrCtrl+,')).toBe('Ctrl+,');
    expect(shortcutLabel('F11')).toBe('F11');
    const file = appMenuModel().find((g) => g.id === 'file')!;
    const labels = file.items.map((e) => (e.kind === 'item' ? e.label : '---'));
    expect(labels).toContain('Quit');
    expect(file.items.some((e) => e.kind === 'item' && e.accelerator === 'CmdOrCtrl+Q')).toBe(true);
  });
});
