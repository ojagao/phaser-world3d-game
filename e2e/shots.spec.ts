// レビュー用のスクリーンショット一式 (H-2)。artifacts/shots/NN-name.png に保存する。
// PW_PORT=5173 npx playwright test e2e/shots.spec.ts   (quality=high。濃霧の夜では胴の画素を検査する)
import { expect, test, type Page } from '@playwright/test';
import type { PNG } from 'pngjs';
import { collectConsole, colorDistance, hexToRgb, isNotBlank, saveScreenshot, waitForGameReady, type Rgb } from './helpers';

interface Round { time: number; phase: string; tide: { suddenDeath: boolean }; meteors: number; players: { id: number; alive: boolean; x: number; y: number; z: number }[] }
interface Game {
  getFlow(): { screen: string; cursor: number; paused: boolean; introCountdown: number | null };
  getRound(): Round | null;
  getMatch(): { finished: boolean } | null;
  advance(seconds: number): void;
  quickStart(opts: Record<string, unknown>): void;
  setAutopilot(on: boolean): void;
  worldToScreen(x: number, y: number, z: number): { x: number; y: number; onScreen: boolean };
}
/** 関数の本文をページ内で実行する (クロージャは使えないので、値は arg で渡す)。 */
const game = <T, A = undefined>(page: Page, fn: (g: Game, arg: A) => T, arg?: A): Promise<T> =>
  page.evaluate(([src, a]) => (new Function('g', 'a', `return (${src})(g, a)`) as (g: unknown, a: unknown) => unknown)((window as unknown as { __GAME__: Game }).__GAME__, a) as never, [fn.toString(), arg] as const);

const FOG_COLOR = 0x1c2438;
const MIN_TORSO_LUMA = 40;
const MIN_FOG_DISTANCE = 40;
const TORSO_HEIGHT = 0.75;   // 足元から胴まで (u)
const PATCH = 2;   // 胴の位置の周り 5×5 画素の平均を見る (カメラと体が実時間で少し動くため)

const waitScreen = (page: Page, screen: string, timeout = 120_000): Promise<unknown> =>
  page.waitForFunction((s) => (window as unknown as { __GAME__: Game }).__GAME__.getFlow().screen === s, screen, { timeout });

test.describe.configure({ mode: 'serial' });

let counter = 0;
async function shot(page: Page, name: string): Promise<PNG> {
  counter += 1;
  const png = await saveScreenshot(page, `shots/${String(counter).padStart(2, '0')}-${name}`);
  expect(isNotBlank(png), `${name} が真っ黒でない`).toBe(true);
  return png;
}

/**
 * 生存者の胴の位置と、その周りの画素の平均を、ページ内で同じ瞬間に読む。
 * 体もカメラも実時間で動くので、画面を撮ってから位置を引くと、ずれた画素を見てしまう (e2e は preserveDrawingBuffer)。
 */
async function torsoPatches(page: Page): Promise<{ id: number; onScreen: boolean; mean: Rgb | null }[]> {
  return page.evaluate(([torsoHeight, patch]) => {
    const g = (window as unknown as { __GAME__: Game }).__GAME__;
    const canvas = document.querySelector('canvas');
    const round = g.getRound();
    if (!canvas || !round) return [];
    const copy = document.createElement('canvas');
    copy.width = canvas.width; copy.height = canvas.height;
    const ctx = copy.getContext('2d', { willReadFrequently: true });
    if (!ctx) return [];
    const at = round.players.filter((p) => p.alive).map((p) => ({ id: p.id, pos: g.worldToScreen(p.x, p.y + torsoHeight, p.z) }));
    ctx.drawImage(canvas, 0, 0);
    const k = copy.width / 1280;
    return at.map(({ id, pos }) => {
      if (!pos.onScreen) return { id, onScreen: false, mean: null };
      const x0 = Math.max(0, Math.round(pos.x * k) - patch); const y0 = Math.max(0, Math.round(pos.y * k) - patch);
      const w = Math.min(copy.width - x0, patch * 2 + 1); const h = Math.min(copy.height - y0, patch * 2 + 1);
      if (w <= 0 || h <= 0) return { id, onScreen: true, mean: null };
      const d = ctx.getImageData(x0, y0, w, h).data;
      let r = 0; let gr = 0; let bl = 0; const n = w * h;
      for (let i = 0; i < n; i++) { r += d[i * 4] ?? 0; gr += d[i * 4 + 1] ?? 0; bl += d[i * 4 + 2] ?? 0; }
      return { id, onScreen: true, mean: { r: r / n, g: gr / n, b: bl / n } };
    });
  }, [TORSO_HEIGHT, PATCH] as const);
}

async function moveCursorTo(page: Page, target: number): Promise<void> {
  for (let i = 0; i < 8 && (await game(page, (g) => g.getFlow())).cursor !== target; i++) {
    await page.keyboard.press('ArrowDown');
    await page.waitForTimeout(120);
  }
  expect((await game(page, (g) => g.getFlow())).cursor).toBe(target);
}

/** 条件を満たすまで 1 秒ずつ進める。ラウンドが先に終わったら false。 */
async function advanceUntil(page: Page, done: (r: Round) => boolean, maxSec: number): Promise<boolean> {
  for (let t = 0; t < maxSec; t++) {
    const r = await game(page, (g) => g.getRound());
    if (r === null || r.phase === 'ended') return false;
    if (done(r)) return true;
    await game(page, (g) => g.advance(1));
  }
  return false;
}

/** 種を変えながら、条件に届く試合を探す (CPU だけの試合は途中で決着することがある)。 */
async function startUntil(page: Page, opts: Record<string, unknown>, done: (r: Round) => boolean, maxSec: number): Promise<void> {
  for (let seed = 21; seed < 29; seed++) {
    await game(page, (g, o) => g.quickStart(o), { ...opts, seed });
    await waitScreen(page, 'playing');
    if (await advanceUntil(page, done, maxSec)) return;
  }
  throw new Error('条件に届く試合が見つかりませんでした');
}

async function startBots(page: Page, extra: Record<string, unknown> = {}): Promise<void> {
  await game(page, (g, o) => g.quickStart(o), { humans: 0, bots: 4, seed: 31, ...extra });
  await waitScreen(page, 'playing');
}

test('shots: 場面ごとのスクリーンショットを撮る', async ({ page }) => {
  test.setTimeout(900_000);
  const log = collectConsole(page);
  await page.goto('/?e2e=1&seed=11&quality=high');
  await waitForGameReady(page);
  await page.waitForTimeout(2500);
  await shot(page, 'title');

  await page.keyboard.press('Space');
  await waitScreen(page, 'modeSelect');
  await page.waitForTimeout(900);
  await shot(page, 'mode-select');

  await moveCursorTo(page, 3);   // あそびかた
  await page.keyboard.press('Space');
  await waitScreen(page, 'howto');
  await page.waitForTimeout(900);
  await shot(page, 'howto');
  await page.keyboard.press('Escape');
  await waitScreen(page, 'modeSelect');
  await moveCursorTo(page, 4);   // 設定
  await page.keyboard.press('Space');
  await waitScreen(page, 'settings');
  await page.waitForTimeout(900);
  await shot(page, 'settings');
  await page.keyboard.press('Escape');
  await waitScreen(page, 'modeSelect');
  await moveCursorTo(page, 0);
  await page.keyboard.press('Space');
  await waitScreen(page, 'lobby');
  await page.keyboard.press('KeyQ');   // 1P 参加
  await page.keyboard.press('KeyR');   // 2P 参加
  await page.waitForTimeout(1200);
  await shot(page, 'lobby-2p');

  await game(page, (g) => g.quickStart({ humans: 1, bots: 3, seed: 31 }));
  await waitScreen(page, 'roundIntro');
  await waitScreen(page, 'playing');
  await game(page, (g) => g.setAutopilot(true));
  await game(page, (g) => g.advance(5));
  await page.waitForTimeout(600);
  await shot(page, 'play-5s');
  await page.keyboard.press('Escape');
  await page.waitForFunction(() => (window as unknown as { __GAME__: Game }).__GAME__.getFlow().paused);
  await page.waitForTimeout(900);
  await shot(page, 'pause');
  await page.keyboard.press('Escape');

  await startUntil(page, { humans: 0, bots: 4 }, (r) => r.time >= 45, 60);
  await page.waitForTimeout(600);
  await shot(page, 'play-45s-tide3');

  await startUntil(page, { humans: 0, bots: 4, botLevel: 'easy' }, (r) => r.tide.suddenDeath, 150);
  await page.waitForTimeout(600);
  await shot(page, 'sudden-death');

  await startBots(page, { whim: 'fog' });
  await game(page, (g) => g.advance(12));
  await page.waitForTimeout(1500);
  await shot(page, 'fog-night');
  const patches = await torsoPatches(page);
  expect(patches.length, '濃霧の夜に生存者がいる').toBeGreaterThan(0);
  for (const { id, onScreen, mean } of patches) {
    if (!onScreen) continue;
    expect(mean, `プレイヤー${id}の胴が画面内`).not.toBeNull();
    const luma = 0.2126 * (mean?.r ?? 0) + 0.7152 * (mean?.g ?? 0) + 0.0722 * (mean?.b ?? 0);
    expect(luma, `プレイヤー${id}の胴の輝度`).toBeGreaterThanOrEqual(MIN_TORSO_LUMA);
    expect(colorDistance(mean ?? { r: 0, g: 0, b: 0 }, hexToRgb(FOG_COLOR)), `プレイヤー${id}の胴とフォグ色の色差`).toBeGreaterThanOrEqual(MIN_FOG_DISTANCE);
  }

  await startUntil(page, { humans: 0, bots: 4, whim: 'meteor' }, (r) => r.meteors > 0, 90);
  await page.waitForTimeout(400);
  await shot(page, 'meteor-night');

  await startBots(page, { fixedRounds: 1 });
  for (let i = 0; i < 200 && (await game(page, (g) => g.getFlow())).screen === 'playing'; i++) await game(page, (g) => g.advance(2));
  await waitScreen(page, 'roundEnd');
  await page.waitForTimeout(1500);
  await shot(page, 'round-end');
  for (let i = 0; i < 10 && (await game(page, (g) => g.getFlow())).screen !== 'scoreboard'; i++) await game(page, (g) => g.advance(1));
  await page.waitForTimeout(1500);
  await shot(page, 'scoreboard');
  for (let i = 0; i < 10 && (await game(page, (g) => g.getFlow())).screen !== 'result'; i++) await game(page, (g) => g.advance(1));
  await page.waitForTimeout(4500);   // 夜明けの3秒のブレンドを待つ
  await shot(page, 'result-dawn');

  expect(log.unexpected()).toEqual([]);
});

test('shots: ラウンド開始 (開始スイープとカウントダウン)', async ({ page }) => {
  test.setTimeout(300_000);
  const log = collectConsole(page);
  await page.goto('/?e2e=1&seed=11&quality=high&intro=full');
  await waitForGameReady(page);
  await game(page, (g) => g.quickStart({ humans: 1, bots: 3, seed: 31 }));
  await page.waitForFunction(() => {
    const g = (window as unknown as { __GAME__: Game }).__GAME__;
    return g.getFlow().screen === 'roundIntro' && g.getRound() !== null;
  }, null, { timeout: 60_000 });
  await page.waitForTimeout(1200);
  await shot(page, 'round-intro-sweep');
  await page.waitForFunction(() => (window as unknown as { __GAME__: Game }).__GAME__.getFlow().introCountdown === 2, null, { timeout: 60_000 });
  await shot(page, 'round-intro-countdown');
  expect(log.unexpected()).toEqual([]);
});
