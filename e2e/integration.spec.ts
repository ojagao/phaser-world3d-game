// 統合の確認 (Wave 4 ゲート): タイトル → 対戦開始 → 20秒以上の実時間プレイ → ラウンド決着 → 結果。console エラー0。
// スクリーンショットは docs/shots/ に保存する。PW_PORT=5173 npx playwright test e2e/integration.spec.ts
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test, type Page } from '@playwright/test';
import { collectConsole, decodePng, isNotBlank, waitForGameReady } from './helpers';

interface Round { time: number; phase: string; tide: { stage?: number } }
interface Game {
  getFlow(): { screen: string };
  getRound(): Round | null;
  advance(seconds: number): void;
  quickStart(opts: Record<string, unknown>): void;
  setAutopilot(on: boolean): void;
}
const game = <T>(page: Page, fn: (g: Game) => T): Promise<T> =>
  page.evaluate((src) => (new Function('g', `return (${src})(g)`) as (g: unknown) => unknown)((window as unknown as { __GAME__: Game }).__GAME__) as never, fn.toString());

const SHOT_DIR = join(process.cwd(), 'docs', 'shots');

async function snap(page: Page, name: string): Promise<void> {
  mkdirSync(SHOT_DIR, { recursive: true });
  const buf = await page.screenshot({ path: join(SHOT_DIR, `${name}.png`) });
  expect(isNotBlank(decodePng(buf)), `${name} が真っ黒でない`).toBe(true);
}

test('統合: タイトルから結果まで通しで遊ぶ', async ({ page }) => {
  test.setTimeout(600_000);
  const log = collectConsole(page);
  await page.goto('/?seed=7&quality=high&e2e=1&intro=full');
  await waitForGameReady(page);
  await page.waitForTimeout(3000);
  await snap(page, '01-title');

  await game(page, (g) => g.quickStart({ humans: 1, bots: 3, seed: 31, fixedRounds: 1 }));
  await page.waitForFunction(() => (window as unknown as { __GAME__: Game }).__GAME__.getFlow().screen === 'playing', null, { timeout: 120_000 });
  await game(page, (g) => g.setAutopilot(true));
  await page.waitForFunction(() => ((window as unknown as { __GAME__: Game }).__GAME__.getRound()?.time ?? 0) > 3, null, { timeout: 120_000 });
  await snap(page, '02-play-early');

  // 実時間で 20 秒以上
  const t0 = Date.now();
  await page.waitForTimeout(20_000);
  expect(Date.now() - t0).toBeGreaterThanOrEqual(20_000);
  await page.waitForFunction(() => {
    const r = (window as unknown as { __GAME__: Game }).__GAME__.getRound();
    return r === null || r.phase === 'ended' || (r.tide.stage ?? 0) >= 1;
  }, null, { timeout: 300_000 });
  await snap(page, '03-play-tide');

  for (let i = 0; i < 200 && (await game(page, (g) => g.getFlow())).screen !== 'result'; i++) {
    await game(page, (g) => g.advance(3));
    if ((await game(page, (g) => g.getFlow())).screen === 'roundEnd') await snap(page, '04-round-end');
  }
  await page.waitForTimeout(4500);
  await snap(page, '05-result');
  expect((await game(page, (g) => g.getFlow())).screen).toBe('result');
  expect(log.unexpected()).toEqual([]);
});
