// Layout and behaviour of the editor against the in-page mock host.

import { expect, test, type Page } from '@playwright/test';

async function openRoll(page: Page) {
  await page.goto('/?open=');
  await expect(page.getByTestId('tier-badge')).toHaveText('full', { timeout: 20_000 });
}

const state = (page: Page, expr: string) =>
  page.evaluate((e) => {
    const s = (window as unknown as { __spk: { sessionStore: { getState(): unknown } } }).__spk.sessionStore.getState();
    return new Function('s', `return ${e}`)(s);
  }, expr);

test('the window: two rails, the bar, the canvas, the filmstrip', async ({ page }) => {
  await openRoll(page);
  await expect(page.getByTestId('left-rail')).toContainText('Film & Paper');
  await expect(page.getByTestId('right-rail')).toContainText('Parameters');
  await expect(page.locator('.thumb')).toHaveCount(8);
  await expect(page.getByTestId('histogram')).toBeVisible();
  await expect(page.getByTestId('navigator').locator('canvas')).toBeVisible();
});

test('a film edit reaches the sidecar and the engine', async ({ page }) => {
  await openRoll(page);
  await page.locator('[data-stock="kodak_gold_200"]').click();
  expect(await state(page, 's.sidecar.params.filmStock')).toBe('kodak_gold_200');
  await expect(page.getByTestId('tier-badge')).toHaveText('full', { timeout: 20_000 });
  await page.keyboard.press('Control+z');
  expect(await state(page, 's.sidecar.params.filmStock')).toBe('kodak_portra_400');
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
});
