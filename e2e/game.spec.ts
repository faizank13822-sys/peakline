import { expect, test, type Page } from '@playwright/test';

type Api = {
  load(p: string, m?: string): Promise<void>; bot(n: string, s: number): void; step(s: number, i: { steer: number; btn: number }): void; draw(dt?: number): void;
  trick(id: string, o: Record<string, number>): string[]; state(): { mode: string; d: number; score: number; finished: boolean; phase: string; screen: string; speed: number };
  game: { stepMode: boolean; home(): void; begin(): void; screens: { replays(): Promise<void> }; store: { data: Record<string, never> }; replays: { all(): Promise<{ id: string }[]> }; stage: { renderer: { info: { memory: { geometries: number; textures: number } } } } };
};
declare global { interface Window { __peakline: Api } }

const problems: string[] = [];
test.beforeEach(async ({ page }) => {
  problems.length = 0;
  page.on('console', (m) => { if (m.type() === 'error' || (m.type() === 'warning' && /THREE|shader|program/i.test(m.text()) && !/GPU stall|swiftshader/i.test(m.text()))) problems.push(m.text()); });
  page.on('pageerror', (e) => problems.push(String(e)));
  await page.goto('/'); await page.waitForFunction(() => document.body.dataset.ready === '1');
  await page.evaluate(() => { window.__peakline.game.stepMode = true; });
});
test.afterEach(() => { expect(problems).toEqual([]); });
const state = (p: Page) => p.evaluate(() => window.__peakline.state());

test('menu to a full run, results, restart and replay', async ({ page }) => {
  await expect(page.getByRole('heading', { name: 'PEAKLINE' })).toBeVisible();
  await expect(page.locator('.sign')).toHaveCount(6);
  // The Ride button starts a run in the park that is picked on the map.
  await page.getByRole('button', { name: 'Ride', exact: true }).click();
  await expect.poll(async () => (await state(page)).phase).toBe('ride');
  await page.evaluate(() => { const P = window.__peakline; P.trick('k1', { steer: -127, spinFor: 0.8 }); P.bot('handsOff', 70); P.draw(); });
  await expect.poll(async () => { await page.evaluate(() => window.__peakline.draw()); return (await state(page)).screen; }).toBe('results');
  const s = await state(page); expect(s.finished).toBe(true); expect(s.score).toBeGreaterThan(5000);
  await expect(page.locator('.total b')).toHaveText(s.score.toLocaleString('en-US')); await expect(page.locator('.parts tr')).toHaveCount(5);
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem('peakline.save')!).bests['last-light:ski'].score)).toBe(s.score);
  // Replay plays the same run from storage.
  await page.getByRole('button', { name: 'Replay', exact: true }).click(); await expect.poll(async () => (await state(page)).phase).toBe('replay');
  await page.evaluate(() => { for (let i = 0; i < 4; i++) window.__peakline.draw(0.09); }); await expect(page.locator('.drifted')).toHaveCount(0);
  await page.keyboard.press('Escape'); await expect(page.locator('.s-home')).toBeVisible();
  await expect.poll(async () => page.evaluate(async () => (await window.__peakline.game.replays.all()).map((r) => r.id.split('-')[0]).sort().join())).toBe('best,run');
});

test('restart is instant and throws the run away', async ({ page }) => {
  await page.evaluate(() => window.__peakline.load('last-light')); await page.evaluate(() => { window.__peakline.bot('handsOff', 12); });
  expect((await state(page)).score).toBeGreaterThan(0);
  const ms = await page.evaluate(() => { const t = performance.now(); window.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyR' })); return performance.now() - t; });
  expect(ms).toBeLessThan(500); const s = await state(page); expect(s.mode).toBe('gate'); expect(s.score).toBe(0); expect(s.d).toBeLessThan(1);
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem('peakline.save') ?? '{"bests":{}}').bests['last-light:ski'])).toBeUndefined();
});

test('pause holds the run exactly where it was', async ({ page }) => {
  await page.evaluate(() => window.__peakline.load('last-light')); await page.evaluate(() => { window.__peakline.bot('handsOff', 5); window.__peakline.draw(); }); const a = await state(page);
  await page.keyboard.press('Escape'); await expect(page.getByRole('heading', { name: 'Paused' })).toBeVisible();
  await page.evaluate(() => { for (let i = 0; i < 20; i++) window.__peakline.draw(0.1); }); expect((await state(page)).d).toBe(a.d);
  await page.keyboard.press('Enter'); await expect(page.locator('.s-pause')).toHaveCount(0);
});

test('every park loads, rides and gives its memory back', async ({ page }) => {
  const seen: number[] = [];
  for (const park of ['ember-pipe', 'longshadow', 'hollow-pines', 'stormglass', 'lantern-row', 'last-light', 'ember-pipe']) {
    await page.evaluate((p) => window.__peakline.load(p), park); await page.evaluate(() => { window.__peakline.bot('handsOff', 6); window.__peakline.draw(); });
    expect((await state(page)).d).toBeGreaterThan(20); seen.push(await page.evaluate(() => window.__peakline.game.stage.renderer.info.memory.geometries));
  }
  expect(Math.abs(seen[6] - seen[0])).toBeLessThan(12);
});

test('menus work with the keyboard alone', async ({ page }) => {
  await page.locator('.sign.on').focus(); await page.keyboard.press('ArrowLeft'); const first = await page.evaluate(() => document.activeElement?.textContent); expect(first).toBeTruthy();
  await page.getByRole('button', { name: 'Settings' }).focus(); await page.keyboard.press('Enter'); await expect(page.getByRole('heading', { name: 'Settings' })).toBeVisible();
  await page.getByRole('tab', { name: 'Controls' }).click(); await page.locator('[data-key=butter]').click(); await page.keyboard.press('a'); await expect(page.getByRole('alert')).toContainText('is used for');
  await page.getByRole('button', { name: 'Reset to defaults' }).click(); await expect(page.getByRole('alert')).toHaveCount(0);
  await page.keyboard.press('Escape'); await expect(page.locator('.s-home')).toBeVisible();
  await page.getByRole('button', { name: /^Locker/ }).click(); await expect(page.getByRole('heading', { name: 'Locker' })).toBeVisible(); await page.keyboard.press('Escape'); await expect(page.locator('.s-home')).toBeVisible();
});

test('real keys ride the game in real time', async ({ page }) => {
  await page.evaluate(() => window.__peakline.load('last-light')); await page.evaluate(() => { window.__peakline.game.stepMode = false; });
  await page.keyboard.down('Space'); await expect.poll(async () => (await state(page)).mode).not.toBe('gate'); await page.keyboard.up('Space');
  await expect.poll(async () => (await state(page)).speed).toBeGreaterThan(9);
});
