// 起動 → タイトル → ロビー → 試合 → ポーズ (H-2)。PW_PORT=5173 npx playwright test e2e/smoke.spec.ts
import { expect, test, type Page } from '@playwright/test';
import { collectConsole, isNotBlank, saveScreenshot, waitForGameReady } from './helpers';

interface RoundView { time: number; players: { id: number; x: number; z: number }[]; eventCounts: Record<string, number> }
interface Game {
  getFlow(): { screen: string; paused: boolean };
  getRound(): RoundView | null;
  getPerf(): { drawCalls: number; lightsDropped: number };
}
const game = <T>(page: Page, fn: (g: Game) => T): Promise<T> =>
  page.evaluate((src) => (new Function('g', `return (${src})(g)`) as (g: unknown) => unknown)((window as unknown as { __GAME__: Game }).__GAME__) as never, fn.toString());

const waitScreen = (page: Page, screen: string, timeout = 60_000): Promise<unknown> =>
  page.waitForFunction((s) => (window as unknown as { __GAME__: Game }).__GAME__.getFlow().screen === s, screen, { timeout });

async function hold(page: Page, code: string, ms: number): Promise<void> {
  await page.keyboard.down(code);
  await page.waitForTimeout(ms);
  await page.keyboard.up(code);
}

test('smoke: 起動から試合とポーズまで、コンソールは静か', async ({ page }) => {
  test.setTimeout(240_000);
  const log = collectConsole(page);
  await page.goto('/?e2e=1&seed=42');
  await waitForGameReady(page);
  await page.waitForTimeout(1500);   // 何も操作しないうちのコンソールを確認する
  expect(log.unexpected(), '操作前のコンソール').toEqual([]);
  expect(isNotBlank(await saveScreenshot(page, 'smoke/01-title'))).toBe(true);

  await page.keyboard.press('Space');
  await waitScreen(page, 'modeSelect');
  await page.keyboard.press('Space');   // 「みんなで対戦」
  await waitScreen(page, 'lobby');
  await page.keyboard.press('KeyQ');    // 参加
  await page.keyboard.press('KeyQ');    // 準備OK
  await waitScreen(page, 'playing', 120_000);

  const before = await game(page, (g) => g.getRound());
  expect(before).not.toBeNull();
  const start = before?.players.find((p) => p.id === 0);
  await hold(page, 'KeyD', 1000);
  await page.keyboard.press('KeyQ');
  await page.waitForTimeout(1200);   // ダッシュが終わってから (爆ぜは押した瞬間に出る。ダッシュ中の押下は持ち越さない)
  await hold(page, 'KeyE', 600);
  await page.waitForFunction(() => ((window as unknown as { __GAME__: Game }).__GAME__.getRound()?.time ?? 0) > 5, null, { timeout: 120_000 });
  const after = await game(page, (g) => g.getRound());
  expect(after?.time ?? 0).toBeGreaterThan(5);
  const now = after?.players.find((p) => p.id === 0);
  expect(Math.hypot((now?.x ?? 0) - (start?.x ?? 0), (now?.z ?? 0) - (start?.z ?? 0))).toBeGreaterThanOrEqual(1);
  expect(after?.eventCounts['dashStart'] ?? 0).toBeGreaterThanOrEqual(1);
  expect(after?.eventCounts['burst'] ?? 0).toBeGreaterThanOrEqual(1);
  const perf = await game(page, (g) => g.getPerf());
  expect(perf.drawCalls).toBeGreaterThan(0);
  expect(perf.lightsDropped).toBe(0);
  expect(isNotBlank(await saveScreenshot(page, 'smoke/02-playing'))).toBe(true);

  await page.keyboard.press('Escape');
  await page.waitForFunction(() => (window as unknown as { __GAME__: Game }).__GAME__.getFlow().paused === true);
  const frozen = (await game(page, (g) => g.getRound()))?.time ?? 0;
  await page.waitForTimeout(800);
  expect(isNotBlank(await saveScreenshot(page, 'smoke/03-pause'))).toBe(true);
  expect((await game(page, (g) => g.getRound()))?.time ?? 0).toBe(frozen);
  await page.keyboard.press('Escape');
  await page.waitForFunction(() => (window as unknown as { __GAME__: Game }).__GAME__.getFlow().paused === false);

  // ポーズを「つづける」(KeyQ = dash) で閉じた押下が、試合のダッシュにならない
  const dashBefore = (await game(page, (g) => g.getRound()))?.eventCounts['dashStart'] ?? 0;
  await page.keyboard.press('Escape');
  await page.waitForFunction(() => (window as unknown as { __GAME__: Game }).__GAME__.getFlow().paused === true);
  await page.keyboard.down('KeyQ');
  await page.waitForFunction(() => (window as unknown as { __GAME__: Game }).__GAME__.getFlow().paused === false);
  await page.waitForTimeout(300);   // キーを保持したままステップを進める
  await page.keyboard.up('KeyQ');
  expect((await game(page, (g) => g.getRound()))?.eventCounts['dashStart'] ?? 0, 'ポーズを閉じた押下でダッシュしない').toBe(dashBefore);

  expect(log.unexpected(), '操作後のコンソール').toEqual([]);
});
