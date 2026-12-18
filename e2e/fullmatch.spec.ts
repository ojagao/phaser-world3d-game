// CPU 4体で3ラウンドを最後まで通す (H-2)。PW_PORT=5173 npx playwright test e2e/fullmatch.spec.ts
import { expect, test, type Page } from '@playwright/test';
import { collectConsole, isNotBlank, saveScreenshot, waitForGameReady } from './helpers';

interface Game {
  getFlow(): { screen: string };
  getMatch(): { roundIndex: number; scores: number[]; finished: boolean; winners: number[] } | null;
  getPerf(): { meshes: number; lights: number; emitters: number };
  advance(seconds: number): void;
  quickStart(opts: Record<string, unknown>): void;
}
const game = <T>(page: Page, fn: (g: Game) => T): Promise<T> =>
  page.evaluate((src) => (new Function('g', `return (${src})(g)`) as (g: unknown) => unknown)((window as unknown as { __GAME__: Game }).__GAME__) as never, fn.toString());

test('fullmatch: CPU 4体の3ラウンドが終わり、結果画面に順位が出る。メッシュとライトが増え続けない', async ({ page }) => {
  test.setTimeout(480_000);
  const log = collectConsole(page);
  await page.goto('/?e2e=1&seed=7');
  await waitForGameReady(page);
  await game(page, (g) => g.quickStart({ humans: 0, bots: 4, fixedRounds: 3 }));

  let afterFirst: { meshes: number; lights: number; emitters: number; lanterns: number } | null = null;
  let finished = false;
  let lastRound = 0;
  for (let i = 0; i < 200 && !finished; i++) {
    await game(page, (g) => g.advance(5));
    const m = await game(page, (g) => g.getMatch());
    finished = m?.finished === true;
    // 基準は 2 ラウンド目が始まって (盤面を作り終えて) から取る。得点表のあいだは前ラウンドの盤面の数で、タイミングで揺れる
    if (m !== null && m.roundIndex >= 1 && afterFirst === null && (await game(page, (g) => g.getFlow())).screen === 'playing') {
      const perf = await game(page, (g) => g.getPerf());
      afterFirst = { ...perf, lanterns: m.scores.reduce((a, b) => a + b, 0) };
    }
    lastRound = m?.roundIndex ?? lastRound;
  }
  expect(finished, '200 回の advance(5) で決着').toBe(true);
  expect(lastRound).toBe(3);
  for (let i = 0; i < 5 && (await game(page, (g) => g.getFlow())).screen !== 'result'; i++) await game(page, (g) => g.advance(5));   // 決着の演出と得点の発表を経て結果へ
  expect((await game(page, (g) => g.getFlow())).screen).toBe('result');
  await page.waitForTimeout(1200);
  expect(isNotBlank(await saveScreenshot(page, 'fullmatch/result'))).toBe(true);

  const perf = await game(page, (g) => g.getPerf());
  const match = await game(page, (g) => g.getMatch());
  expect(afterFirst).not.toBeNull();
  // 流し灯籠は得点に応じて増える (1個 = 箱3つ + 入れ物1つ + ライト)。それを除いて増えていないこと
  const lanternsNow = match?.scores.reduce((a, b) => a + b, 0) ?? 0;
  const extra = Math.max(0, lanternsNow - (afterFirst?.lanterns ?? 0));
  expect(perf.meshes - (afterFirst?.meshes ?? 0)).toBeLessThanOrEqual(extra * 4);
  expect(perf.lights - (afterFirst?.lights ?? 0)).toBeLessThanOrEqual(Math.min(24, lanternsNow));
  expect(perf.emitters).toBe(afterFirst?.emitters);
  // 結果画面から「もう一度」で新しいマッチが始まる (再戦)
  await game(page, (g) => g.advance(1.5));   // 結果画面の入力ロック (1.2 秒) を越える
  await page.keyboard.press('Space');
  await page.waitForFunction(() => (window as unknown as { __GAME__: Game }).__GAME__.getFlow().screen === 'roundIntro' || (window as unknown as { __GAME__: Game }).__GAME__.getFlow().screen === 'playing', null, { timeout: 60_000 });
  expect((await game(page, (g) => g.getMatch()))?.roundIndex).toBe(0);
  expect(log.unexpected()).toEqual([]);
});
