// actors の sandbox を開き、各状態と各イベントの演出を順に撮る (H-2、F-12)。
// PW_PORT=5184 npx playwright test e2e/sandbox-actors.spec.ts
import { expect, test, type Page } from '@playwright/test';
import { PLAYER_COLORS } from '../src/config/palette';
import { collectConsole, colorDistance, hexToRgb, isNotBlank, pixelAt, saveArtifact, saveScreenshot, type Rgb } from './helpers';

interface Pt { x: number; y: number }
interface Stats { debug: { emitterCount: number; trailCount: number; models: { id: number; visible: boolean; footRingShown: boolean; waterRingShown: boolean; ghostShown: boolean }[] }; meshes: number; lights: number; emitters: number; drawCalls: number; lightsDropped: number; tiledLights: boolean }
interface Api {
  ready: boolean; states: string[]; events: string[]; state: number;
  applyState(i: number): void; fireEvent(i: number): void;
  screenOf(x: number, y: number, z: number): Pt | null;
  waterRingPoints(n: number): Pt[];
  stats(): Stats;
}

async function api<T>(page: Page, fn: (a: Api) => T): Promise<T> {
  return page.evaluate((src) => {
    const a = (window as unknown as { __ACTORS_SANDBOX__: Api }).__ACTORS_SANDBOX__;
    return (new Function('a', `return (${src})(a)`) as (x: Api) => unknown)(a) as never;
  }, fn.toString()) as Promise<T>;
}

const SETTLE_MS = 600;
const STATE_KEYS = ['Digit1', 'Digit2', 'Digit3', 'Digit4', 'Digit5', 'Digit6', 'Digit7', 'Digit8', 'Digit9', 'Digit0', 'Minus', 'Equal', 'BracketLeft', 'BracketRight', 'Quote'];

/** 色の「向き」が近いか: 明るさを正規化して比べる (ADD 合成と tint の明滅で明るさは変わるため)。 */
function sameHue(p: Rgb, target: Rgb): number {
  const n = (c: Rgb): Rgb => { const m = Math.max(c.r, c.g, c.b, 1); return { r: (c.r / m) * 255, g: (c.g / m) * 255, b: (c.b / m) * 255 }; };
  return colorDistance(n(p), n(target));
}

test.beforeEach(async ({ page }) => {
  await page.goto('/?sandbox=actors&e2e=1');
  await page.waitForFunction(() => (window as unknown as { __ACTORS_SANDBOX__?: { ready: boolean } }).__ACTORS_SANDBOX__?.ready === true, null, { timeout: 60_000 });
  await page.waitForTimeout(500);
});

test('actors sandbox: 各状態を順に切り替えてスクリーンショット、コンソールエラー0、真っ黒でない', async ({ page }) => {
  test.setTimeout(240_000);
  const log = collectConsole(page);
  const names = await api(page, (a) => a.states);
  expect(names).toHaveLength(15);
  for (let i = 0; i < names.length; i++) {
    await page.keyboard.press(STATE_KEYS[i] ?? '');
    await page.waitForTimeout(SETTLE_MS);
    expect(await api(page, (a) => a.state)).toBe(i);
    const shot = await saveScreenshot(page, `sandbox-actors-state-${i}-${['idle', 'run', 'dash', 'burst', 'jump', 'hit', 'water', 'out', 'ghost', 'charge1', 'charge2', 'charge3', 'super', 'lowflame', 'snuff'][i]}`);
    expect(isNotBlank(shot, 6), `${names[i]} が真っ黒でない`).toBe(true);
  }
  const stats = await api(page, (a) => a.stats());
  expect(stats.emitters).toBe(14);
  expect(stats.lightsDropped).toBe(0);
  expect(log.unexpected()).toEqual([]);
});

test('actors sandbox: 水中の状態で、水中リングの位置の画素がプレイヤー色に近い', async ({ page }) => {
  test.setTimeout(120_000);
  const log = collectConsole(page);
  await page.keyboard.press('Digit7');
  // 水中の 1P は島の外 (x=16.5) にいる。カメラを寄せて画面に入れる
  await page.evaluate(() => (window as unknown as { __ACTORS_SANDBOX__: { setCamera(...a: number[]): void } }).__ACTORS_SANDBOX__.setCamera(16.5, 8, 9, 16.5, 1, 0));
  await page.waitForTimeout(SETTLE_MS * 2);
  const stats = await api(page, (a) => a.stats());
  const p1 = stats.debug.models.find((m) => m.id === 0);
  expect(p1?.waterRingShown, '水中リングが出ている').toBe(true);
  expect(p1?.footRingShown, '足元リングは隠れている').toBe(false);
  const shot = await saveScreenshot(page, 'sandbox-actors-water-ring');
  const points = await api(page, (a) => a.waterRingPoints(24));
  expect(points.length).toBeGreaterThan(8);
  const target = hexToRgb(PLAYER_COLORS[0]);
  const scored = points.map((p) => ({ p, c: pixelAt(shot, p.x, p.y) })).filter((s): s is { p: Pt; c: Rgb } => s.c !== null)
    .map((s) => ({ ...s, hue: sameHue(s.c, target), lum: s.c.r + s.c.g + s.c.b }));
  saveArtifact('sandbox-actors-water-ring.json', JSON.stringify(scored, null, 1));
  const best = scored.reduce((a, b) => (a.hue <= b.hue ? a : b));
  expect(best.hue, `輪の上の最良の画素 ${JSON.stringify(best.c)} と朱 ${JSON.stringify(target)}`).toBeLessThan(60);
  expect(best.c.r, '輪は暗い水より明るい').toBeGreaterThan(120);
  expect(log.unexpected()).toEqual([]);
});

test('actors sandbox: すべてのイベントと流星を出しても、コンソールエラー0、数が増えない', async ({ page }) => {
  test.setTimeout(240_000);
  const log = collectConsole(page);
  const names = await api(page, (a) => a.events);
  expect(names.length).toBeGreaterThanOrEqual(13);
  const before = await api(page, (a) => a.stats());
  await page.keyboard.press('KeyQ');
  for (let i = 0; i < names.length; i++) {
    await api(page, (a) => a.fireEvent(0));   // 先に何か出してから目的のイベント
    await page.evaluate((k) => (window as unknown as { __ACTORS_SANDBOX__: Api }).__ACTORS_SANDBOX__.fireEvent(k), i);
    await page.waitForTimeout(120);
    if (['dashHit', 'fireworkExplosion', 'meteorImpact', 'victoryFirework'].includes(names[i] ?? '')) {
      const shot = await saveScreenshot(page, `sandbox-actors-event-${String(i).padStart(2, '0')}-${names[i]}`);
      expect(isNotBlank(shot, 6)).toBe(true);
    }
  }
  const after = await api(page, (a) => a.stats());
  expect(after.emitters).toBe(before.emitters);
  expect(after.lights).toBe(before.lights);
  expect(after.debug.trailCount).toBeLessThanOrEqual(40);
  expect(after.lightsDropped).toBe(0);
  expect(log.unexpected()).toEqual([]);
});
