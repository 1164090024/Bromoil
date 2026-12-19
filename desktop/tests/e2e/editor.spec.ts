// Layout and behaviour of the editor against the in-page mock host.

import { expect, test, type Page } from '@playwright/test';

async function openRoll(page: Page, query = '') {
  await page.goto('/?open=' + query);
  await expect
    .poll(
      () =>
        page.evaluate(() => {
          const w = window as unknown as {
            __spk: {
              sessionStore: { getState(): { selection: string | null; engineSession: string | null; nativeSize: unknown; developing: boolean } };
              frameImages: { print: unknown };
            };
          };
          const s = w.__spk.sessionStore.getState();
          return !!s.selection && !!s.engineSession && !!s.nativeSize && !s.developing && !!w.__spk.frameImages.print;
        }),
      { timeout: 20_000 },
    )
    .toBe(true);
  // The boot overlay fades before pointer gestures; wait it out like a person would.
  await expect(page.getByTestId('boot-splash')).toHaveCount(0, { timeout: 20_000 });
}

const state = (page: Page, expr: string) =>
  page.evaluate((e) => {
    const s = (window as unknown as { __spk: { sessionStore: { getState(): unknown } } }).__spk.sessionStore.getState();
    return new Function('s', `return ${e}`)(s);
  }, expr);

test('the boot splash announces startup, then leaves the workspace usable', async ({ page }) => {
  await page.goto('/?open=');
  const splash = page.getByTestId('boot-splash');
  await expect(splash).toBeVisible();
  await expect(splash).toHaveAttribute('role', 'status');
  await expect(splash).toContainText('Bromoil');
  await expect(splash.locator('.boot-tick')).toHaveCount(9);
  await expect(splash).toHaveCount(0, { timeout: 20_000 });
  await expect(page.getByTestId('left-rail')).toBeVisible();
});

test('a new photograph opens as the original, with no filter applied', async ({ page }) => {
  await openRoll(page);
  await expect(page.getByTestId('histogram')).toBeVisible({ timeout: 20_000 });
  await expect(page.getByTestId('tier-badge')).toHaveCount(0);
  await expect(page.getByTestId('unfiltered-hint')).toBeVisible();
  await expect(page.locator('[data-testid="film-list"] [aria-selected="true"]')).toHaveCount(0);
  expect(await state(page, 's.sidecar.state')).toBe('unprocessed');
});

test('the window: two rails, the bar, the canvas, the filmstrip', async ({ page }) => {
  await openRoll(page);
  await expect(page.getByTestId('left-rail')).toContainText('Film & Paper');
  await expect(page.getByTestId('right-rail')).toContainText('Parameters');
  await expect(page.locator('.thumb')).toHaveCount(8);
  await expect(page.getByTestId('histogram')).toBeVisible();
  await expect(page.getByTestId('navigator').locator('canvas')).toBeVisible();
});

test('the GL surface renders in a worker and falls back to the main thread on request', async ({ page }) => {
  const spans = () =>
    page.evaluate(() => {
      const w = window as unknown as { __spk: { perf: { snapshot(): { spans: Record<string, unknown> } } } };
      return Object.keys(w.__spk.perf.snapshot().spans);
    });
  await openRoll(page);
  await expect(page.getByTestId('histogram')).toBeVisible({ timeout: 20_000 });
  await expect.poll(spans).toContain('surface.output');
  await page.evaluate(() => window.localStorage.setItem('bromoil.renderWorker', 'off'));
  await openRoll(page);
  await expect(page.getByTestId('histogram')).toBeVisible({ timeout: 20_000 });
  await expect.poll(spans).toContain('gl.output');
  expect(await spans()).not.toContain('surface.output');
});

test('a rail drag paints the grid directly and the canvas settles to its new box', async ({ page }) => {
  await openRoll(page);
  const handle = page.getByRole('separator', { name: 'Resize the film rail' });
  const box = (await handle.boundingBox())!;
  const editor = page.getByTestId('editor');
  const canvas = page.locator('canvas.canvas-gl');
  const x = box.x + box.width / 2;
  const y = box.y + box.height / 2;
  const startWidth = await editor.evaluate((el) => parseFloat(getComputedStyle(el).getPropertyValue('--left-col')));
  const startCanvasWidth = await canvas.evaluate((el) => (el as HTMLCanvasElement).width);

  const startStored = await page.evaluate(() => (window as unknown as { __spk: { settingsStore: { getState(): { leftWidth: number } } } }).__spk.settingsStore.getState().leftWidth);
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x + 48, y, { steps: 6 });
  // The live preview reaches the CSS variable before the settings store changes.
  await expect.poll(() => editor.evaluate((el) => parseFloat(getComputedStyle(el).getPropertyValue('--left-col')))).toBeGreaterThan(startWidth + 40);
  expect(await page.evaluate(() => (window as unknown as { __spk: { settingsStore: { getState(): { leftWidth: number } } } }).__spk.settingsStore.getState().leftWidth)).toBe(startStored);
  await page.mouse.up();

  await expect.poll(() => page.evaluate(() => (window as unknown as { __spk: { settingsStore: { getState(): { leftWidth: number } } } }).__spk.settingsStore.getState().leftWidth)).toBeGreaterThan(startStored + 40);
  // Only after the drag goes quiet does the canvas backing store change size.
  await expect.poll(() => canvas.evaluate((el) => (el as HTMLCanvasElement).width)).toBeLessThan(startCanvasWidth - 20);
});

test('the integrated title bar: Bromoil menu, drag region and no native chrome controls in the harness', async ({ page }) => {
  await openRoll(page);
  const menuButton = page.getByTestId('app-menu');
  await expect(menuButton).toBeVisible();
  await expect(menuButton).toContainText('Bromoil');
  await expect(page.getByTestId('topbar').getByTestId('drag-region')).toBeVisible();
  // Window buttons exist only in the Tauri shell, not the browser harness.
  await expect(page.getByTestId('window-controls')).toHaveCount(0);

  await menuButton.click();
  await expect(page.getByTestId('app-menu-content')).toBeVisible();
  for (const id of ['file', 'edit', 'view', 'frame', 'crop', 'tool', 'help']) {
    await expect(page.getByTestId(`app-menu-${id}`)).toBeVisible();
  }
  await page.getByTestId('app-menu-file').hover();
  const settings = page.getByRole('menuitem', { name: /Settings/ });
  await expect(settings).toBeVisible();
  await expect(settings).toContainText('Ctrl+,');
  await settings.click();
  await expect(page.getByTestId('settings')).toBeVisible();
  await page.keyboard.press('Escape');

  // Labels follow the language switch without reinstalling a native menu.
  await page.evaluate(() => (window as unknown as { __spk: { settingsStore: { getState(): { set(k: string, v: string): void } } } }).__spk.settingsStore.getState().set('language', 'simplifiedChinese'));
  await expect(menuButton).toHaveAttribute('aria-label', 'Bromoil 菜单');
  await menuButton.click();
  await expect(page.getByTestId('app-menu-file')).toContainText('文件');
  await page.keyboard.press('Escape');
  await page.evaluate(() => (window as unknown as { __spk: { settingsStore: { getState(): { set(k: string, v: string): void } } } }).__spk.settingsStore.getState().set('language', 'english'));
});

test('the Safelight shell: gutters, frame numbers and the slider instrument', async ({ page }) => {
  await openRoll(page);

  // Floating cards sit on the ground plane with one gutter all around.
  const geometry = await page.evaluate(() => {
    const win = document.querySelector('.window')!;
    const winRect = win.getBoundingClientRect();
    const pad = parseFloat(getComputedStyle(win).paddingTop);
    const top = document.querySelector('.topbar')!.getBoundingClientRect();
    const status = document.querySelector('.status-bar')!.getBoundingClientRect();
    return { pad, topInset: top.top - winRect.top, bottomInset: winRect.bottom - status.bottom };
  });
  expect(geometry.pad).toBeGreaterThan(6);
  expect(Math.abs(geometry.topInset - geometry.pad)).toBeLessThan(0.6);
  expect(Math.abs(geometry.bottomInset - geometry.pad)).toBeLessThan(0.6);

  // Contact-sheet frame numbers follow the roll order.
  await expect(page.locator('.thumb .thumb-index')).toHaveCount(8);
  expect(await page.locator('.thumb .thumb-index').first().textContent()).toBe('01');

  // The signature slider: nine ticks, neutral fill at rest, amber while moving.
  const slider = page.getByRole('slider', { name: 'Film Exposure' });
  await expect(slider.locator('.tick')).toHaveCount(9);
  const restFill = await slider.locator('.fill').evaluate((el) => getComputedStyle(el).backgroundColor);
  expect(restFill).toBe('rgb(195, 202, 209)');
  const box = await slider.boundingBox();
  expect(box).not.toBeNull();
  await page.mouse.move(box!.x + box!.width * 0.5, box!.y + box!.height * 0.5);
  await page.mouse.down();
  await expect(page.locator('.scrub-row.dragging')).toHaveCount(1);
  await expect
    .poll(() => slider.locator('.fill').evaluate((el) => getComputedStyle(el).backgroundColor))
    .toBe('rgb(255, 138, 61)');
  await page.mouse.up();
  await expect(page.locator('.scrub-row.dragging')).toHaveCount(0);

  // Double-click resets to zero and flashes the zero tick once.
  await slider.dblclick();
  await expect(slider.locator('.zero.flash')).toHaveCount(1);
});

test('a film edit reaches the sidecar and the engine', async ({ page }) => {
  await openRoll(page);
  await page.locator('[data-stock="kodak_gold_200"]').click();
  expect(await state(page, 's.sidecar.params.filmStock')).toBe('kodak_gold_200');
  await expect(page.getByTestId('tier-badge')).toHaveText('full', { timeout: 20_000 });
  await page.keyboard.press('Control+z');
  expect(await state(page, 's.sidecar.params.filmStock')).toBe('kodak_portra_400');
});

test('native detail arrives as visible tiles, not one full-frame payload', async ({ page }) => {
  await openRoll(page);
  await page.locator('[data-stock="kodak_gold_200"]').click();
  await expect(page.getByTestId('tier-badge')).toHaveText('full', { timeout: 20_000 });
  // The host retains the native render; the JS frame holds only its descriptor.
  const full = await page.evaluate(() => (window as unknown as { __spk: { frameImages: { full: Record<string, unknown> | null } } }).__spk.frameImages.full);
  expect(full).toMatchObject({ width: 1800, height: 1200, tileSize: 1024 });
  expect(full).not.toHaveProperty('data');
  expect(await page.evaluate(() => (window as unknown as { __spkHostStats: { tiledFullPayload: number } }).__spkHostStats.tiledFullPayload)).toBe(0);

  // 100 % needs more pixels than the viewport preview holds; the canvas asks
  // the host only for the source cells under the viewport.
  await page.keyboard.press('.');
  await expect.poll(() => page.evaluate(() => (window as unknown as { __spkHostStats: { tileCalls: number } }).__spkHostStats.tileCalls), { timeout: 20_000 }).toBeGreaterThan(0);
  const stats = await page.evaluate(() => (window as unknown as { __spkHostStats: { tiledFullPayload: number; tileCalls: number; maxTileOut: number } }).__spkHostStats);
  expect(stats.tiledFullPayload).toBe(0);
  expect(stats.maxTileOut).toBeLessThanOrEqual(1024 * 1024 * 4);
  await expect(page.locator('.canvas-message')).toHaveCount(0);
});

test('trap 32: an arrow typed in a field does not change the frame', async ({ page }) => {
  await openRoll(page);
  const first = await state(page, 's.selection');
  const field = page.getByRole('textbox', { name: 'Film Exposure value' });
  await field.click();
  await page.keyboard.press('ArrowLeft');
  await page.keyboard.press('ArrowRight');
  expect(await state(page, 's.selection')).toBe(first);
  await page.keyboard.press('Escape');
  await page.getByTestId('canvas').click();
  await page.keyboard.press('ArrowRight');
  await expect.poll(() => state(page, 's.selection')).not.toBe(first);
});

test('a quarter turn swaps the output size readout', async ({ page }) => {
  await openRoll(page);
  await page.getByRole('tab', { name: 'Scene' }).click();
  const before = await page.getByTestId('crop-size').textContent();
  await page.getByTestId('rotate-right').click();
  const after = await page.getByTestId('crop-size').textContent();
  const [w, h] = before!.split(' · ')[0]!.split(' × ');
  expect(after!.startsWith(`${h} × ${w}`)).toBe(true);
});

test('a slow film change shows the progress indicator, then clears it', async ({ page }) => {
  await openRoll(page, '&renderDelay=280');
  await page.locator('[data-stock="kodak_gold_200"]').click();
  const progress = page.getByTestId('render-progress');
  await expect(progress).toBeVisible();
  await expect(progress).toContainText('Loading film filter');
  await expect(progress).toContainText('Kodak Gold 200');
  // The working lamp breathes beside the engine line and on the card while the render runs.
  await expect(page.locator('.status-bar .working-lamp')).toBeVisible();
  await expect(progress.locator('.render-progress-lamp')).toBeVisible();
  await expect(progress).toBeHidden({ timeout: 30_000 });
  await expect(page.locator('.status-bar .working-lamp')).toHaveCount(0);
});

test('the language switch renames the rails', async ({ page }) => {
  await openRoll(page);
  await page.evaluate(() => (window as unknown as { __spk: { settingsStore: { getState(): { set(k: string, v: string): void } } } }).__spk.settingsStore.getState().set('language', 'simplifiedChinese'));
  await expect(page.getByTestId('left-rail')).toContainText('胶片&相纸');
  await page.evaluate(() => (window as unknown as { __spk: { settingsStore: { getState(): { set(k: string, v: string): void } } } }).__spk.settingsStore.getState().set('language', 'english'));
  await expect(page.getByTestId('left-rail')).toContainText('Film & Paper');
});

test('motion is short, and reduced motion removes it', async ({ page }) => {
  await openRoll(page);

  // A menu enters from its side; the CSS animation is the contract here.
  await page.locator('.pill-menu').first().click();
  const menu = page.locator('.menu').first();
  await expect(menu).toBeVisible();
  expect(await menu.evaluate((el) => getComputedStyle(el).animationName)).toBe('menu-in');
  await page.keyboard.press('Escape');

  // One shared indicator per group, not a background on every button.
  const tabs = page.locator('.rail-tabs');
  await expect(tabs.locator('.motion-indicator')).toHaveCount(1);
  await tabs.getByRole('tab', { name: 'Scene' }).click();
  await expect(tabs.locator('.motion-indicator')).toHaveCount(1);
  await tabs.getByRole('tab', { name: 'Film' }).click();
  await expect(page.locator('.module-switch .motion-indicator')).toHaveCount(1);

  // A section collapses on the grid track, and its content leaves the tab order.
  const navigator = page.locator('[data-section="navigator"]');
  await navigator.locator('.disclosure').click();
  const collapse = navigator.locator('.motion-collapse');
  await expect(collapse).toHaveClass(/is-closed/);
  await expect(collapse.locator('.motion-collapse-inner')).toHaveAttribute('inert', '');
  await navigator.locator('.disclosure').click();
  await expect(collapse).not.toHaveClass(/is-closed/);

  // A collapsed rail leaves the tab order and the grid at zero.
  await page.evaluate(
    () =>
      (window as unknown as { __spk: { settingsStore: { getState(): { set(k: string, v: unknown): void } } } }).__spk.settingsStore
        .getState()
        .set('leftCollapsed', true),
  );
  await expect(page.locator('.rail.left')).toHaveClass(/collapsed/);
  await page.evaluate(
    () =>
      (window as unknown as { __spk: { settingsStore: { getState(): { set(k: string, v: unknown): void } } } }).__spk.settingsStore
        .getState()
        .set('leftCollapsed', false),
  );

  // The setting is a media query, so the same build can be quiet on request.
  await page.emulateMedia({ reducedMotion: 'reduce' });
  const duration = await page.locator('.editor').evaluate((el) => getComputedStyle(el).transitionDuration);
  expect(parseFloat(duration)).toBeLessThan(0.001);
});

test('the export page names the file and holds the frame while it runs', async ({ page }) => {
  await openRoll(page);
  await page.getByTestId('export-button').click();
  await expect(page.getByTestId('export-page')).toBeVisible();
  await expect(page.getByTestId('export-sample')).toContainText('DSC_0001_Portra_400');
  await page.getByTestId('export-run').click();
  await expect.poll(() => state(page, 's.batchExporting')).toBe(false);
  await expect(page.getByTestId('export-page')).toContainText('DSC_0001');
  // The completion readout sums the batch in large mono figures.
  const summary = page.getByTestId('export-summary');
  await expect(summary).toBeVisible();
  await expect(summary).toContainText('1/1');
  await expect(summary).toContainText('written');
});

test('shortcuts dialog opens from ? and F1, and Escape closes it', async ({ page }) => {
  await openRoll(page);
  await page.keyboard.press('Shift+/');
  await expect(page.getByTestId('shortcuts')).toBeVisible();
  await expect(page.getByTestId('shortcuts')).toContainText('Keyboard Shortcuts');
  await page.keyboard.press('Escape');
  await expect(page.getByTestId('shortcuts')).toHaveCount(0);
  await page.keyboard.press('F1');
  await expect(page.getByTestId('shortcuts')).toBeVisible();
  await page.getByTestId('shortcuts').getByRole('button', { name: 'Done' }).click();
  await expect(page.getByTestId('shortcuts')).toHaveCount(0);
});

test('bypass adjustments is a labelled, undoable edit', async ({ page }) => {
  await openRoll(page);
  await page.keyboard.press('Control+Shift+B');
  expect(await state(page, 's.sidecar.adjustments.enabled')).toBe(false);
  expect(await state(page, 's.history[s.historyIndex].label')).toBe('Bypass Adjustments');
  await page.keyboard.press('Control+z');
  expect(await state(page, 's.sidecar.adjustments.enabled')).toBe(true);
});

test('a slide film is direct-scanned, and returning to a negative prints again', async ({ page }) => {
  await openRoll(page);
  await page.locator('[data-stock="kodak_ektachrome_100"]').click();
  expect(await state(page, 's.sidecar.params.filmStock')).toBe('kodak_ektachrome_100');
  expect(await state(page, 's.sidecar.params.scanFilm')).toBe(true);
  expect(await state(page, 's.sidecar.params.digitalIntermediate')).toBe(false);
  await expect(page.locator('[data-testid="paper-list"] [data-stock="__positive"]')).toHaveAttribute('aria-selected', 'true');
  await expect(page.getByTestId('tier-badge')).toHaveText('full', { timeout: 20_000 });

  await page.locator('[data-stock="kodak_portra_400"]').click();
  expect(await state(page, 's.sidecar.params.scanFilm')).toBe(false);
});

test('straighten by line levels the crop from a drawn line', async ({ page }) => {
  await openRoll(page);
  await page.getByRole('tab', { name: 'Scene' }).click();
  await page.getByTestId('straighten-line').click();
  expect(await state(page, 's.straightenLine')).toBe(true);
  expect(await state(page, 's.tool')).toBe('crop');
  const box = await page.getByTestId('canvas').boundingBox();
  expect(box).not.toBeNull();
  const x0 = box!.x + box!.width * 0.3;
  const y0 = box!.y + box!.height * 0.45;
  await page.mouse.move(x0, y0);
  await page.mouse.down();
  await page.mouse.move(x0 + box!.width * 0.35, y0 + box!.height * 0.12, { steps: 6 });
  await page.mouse.up();
  await expect.poll(() => state(page, 's.sidecar.geometry.angle')).not.toBe(0);
  expect(await state(page, 's.straightenLine')).toBe(false);
  expect(await state(page, 's.history[s.historyIndex].label')).toBe('Straighten');
});

test('undo returns to the unfiltered original, also after reopening a saved film', async ({ page }) => {
  await openRoll(page);
  // The default film stock is also the placeholder first row: choosing it
  // must still apply a film and leave the original view.
  await page.locator('[data-testid="film-list"] [data-stock="kodak_portra_400"]').click();
  await expect.poll(() => state(page, 's.sidecar.state')).toBe('processed');
  expect(await state(page, 's.history.map(h => [h.unfiltered === true, h.label])')).toEqual([
    [true, 'Open'],
    [false, 'Kodak Portra 400'],
  ]);

  await page.keyboard.press('Control+z');
  await expect.poll(() => state(page, 's.sidecar.state')).toBe('unprocessed');
  expect(await state(page, 's.historyIndex')).toBe(0);
  await expect(page.getByTestId('unfiltered-hint')).toBeVisible();

  await page.keyboard.press('Control+y');
  await expect.poll(() => state(page, 's.sidecar.state')).toBe('processed');
  await expect.poll(() => page.evaluate(() => Object.keys(localStorage).some((k) => k.startsWith('sidecar:') && (localStorage.getItem(k) ?? '').includes('"processed"')))).toBe(true);

  // Reopening the saved film still offers the camera original as the prior step.
  await openRoll(page);
  expect(await state(page, 's.history.map(h => [h.unfiltered === true, h.label])')).toEqual([
    [true, 'Original'],
    [false, 'Open'],
  ]);
  expect(await state(page, 's.historyIndex')).toBe(1);
  await page.keyboard.press('Control+z');
  await expect.poll(() => state(page, 's.sidecar.state')).toBe('unprocessed');
  expect(await state(page, 's.historyIndex')).toBe(0);
  await expect(page.getByTestId('unfiltered-hint')).toBeVisible();
});

test('the history panel undo and redo buttons step the picture', async ({ page }) => {
  await openRoll(page);
  await page.getByRole('tab', { name: 'History' }).click();
  // With only the Open step there is nothing to undo yet.
  await expect(page.getByTestId('history-undo')).toBeDisabled();
  await expect(page.getByTestId('history-redo')).toBeDisabled();

  await page.getByRole('tab', { name: 'Film' }).click();
  await page.locator('[data-testid="film-list"] [data-stock="kodak_portra_400"]').click();
  await expect.poll(() => state(page, 's.sidecar.state')).toBe('processed');
  await page.getByRole('tab', { name: 'History' }).click();

  const undo = page.getByTestId('history-undo');
  const redo = page.getByTestId('history-redo');
  await expect(undo).toBeEnabled();
  await expect(redo).toBeDisabled();
  await undo.click();
  await expect.poll(() => state(page, 's.sidecar.state')).toBe('unprocessed');
  expect(await state(page, 's.historyIndex')).toBe(0);
  expect(await state(page, 's.showingOriginal')).toBe(false);
  await expect(undo).toBeDisabled();
  await expect(redo).toBeEnabled();

  await redo.click();
  await expect.poll(() => state(page, 's.sidecar.state')).toBe('processed');
  expect(await state(page, 's.historyIndex')).toBe(1);
  await expect(undo).toBeEnabled();

  // Clearing the ledger lives in the actions menu and leaves the picture as-is.
  await page.getByTestId('history-actions').click();
  await page.getByRole('menuitem', { name: 'Clear the history' }).click();
  await expect.poll(() => state(page, 's.history.length')).toBe(1);
  expect(await state(page, 's.history[0].label')).toBe('Current');
  await expect(undo).toBeDisabled();
});
