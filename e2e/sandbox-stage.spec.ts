// render-stage の sandbox を開き、状態を切り替えて撮る (F-11、H-2)。PW_PORT=5183 npx playwright test e2e/sandbox-stage.spec.ts
import { expect, test, type Page } from '@playwright/test';
import { colorDistance, collectConsole, hexToRgb, isNotBlank, pixelAt, saveArtifact, saveScreenshot } from './helpers';

interface Point { x: number; y: number; depth: number; onScreen: boolean }
interface Stats { drawCalls: number; lightsDrawn: number; lightsDropped: number; tiledLights: boolean; quality: string }
interface Api {
  ready: boolean;
  stats(): Stats;
  setMode(m: string): void;
  setTideStage(n: number): void;
  setPreview(on: boolean): void;
  setFog(on: boolean): void;
  setQuality(tier: string): void;
  visible(): { lights: number; billboards: number };
  setMarker(on: boolean): void;
  setIsland(kind: string, peak01?: number): void;
  setDawn(on: boolean): void;
  dawnValue(): number;
  addLanterns(n: number): void;
  ledgerLength(): number;
  setDistance(d: number | null): void;
  rebuild(n: number): { meshesBefore: number; meshesAfter: number; lightsBefore: number; lightsAfter: number };
  counts(): { meshes: number; lights: number };
  waterMeshY(): number | null;
  waterLevel(): number;
  bonfireScreen(i: number): Point;
  project(x: number, y: number, z: number): Point;
  addTrauma(a: number): void;
  frames(): number;
}

const FOG_COLOR = 0x1c2438;

/** ブラウザ内の __STAGE_SANDBOX__ に関数を渡して実行する (関数は文字列化して送る)。 */
async function call<T, A = undefined>(page: Page, fn: (a: Api, arg: A) => T, arg?: A): Promise<T> {
  return page.evaluate(({ src, value }) => {
    const a = (window as unknown as { __STAGE_SANDBOX__: Api }).__STAGE_SANDBOX__;
    return (new Function('a', 'v', `return (${src})(a, v)`) as (x: Api, v: unknown) => unknown)(a, value) as never;
  }, { src: fn.toString(), value: arg }) as Promise<T>;
}

async function open(page: Page, quality: string): Promise<void> {
  await page.goto(`/?sandbox=stage&e2e=1&quality=${quality}`);
  await page.waitForFunction(() => (window as unknown as { __STAGE_SANDBOX__?: { ready: boolean } }).__STAGE_SANDBOX__?.ready === true, null, { timeout: 60_000 });
  await settle(page, 4);
}

/** 描画が n フレーム進むまで待つ。 */
async function settle(page: Page, n: number): Promise<void> {
  const start = await call(page, (a) => a.frames());
  await page.waitForFunction((target) => (window as unknown as { __STAGE_SANDBOX__: Api }).__STAGE_SANDBOX__.frames() >= target, start + n, { timeout: 120_000 });
}

test.describe.configure({ mode: 'serial' });

test('stage sandbox: 通常・濃霧・夜明けを撮る。コンソールエラー0、真っ黒でない、かがり火の投影位置が炎の色', async ({ page }) => {
  test.setTimeout(240_000);
  const log = collectConsole(page);
  await open(page, 'mid');

  await call(page, (a) => a.setMode('play'));
  await settle(page, 6);
  const normal = await saveScreenshot(page, 'sandbox-stage-normal');
  expect(isNotBlank(normal, 8), '通常の画面が真っ黒でない').toBe(true);

  // worldToScreen: かがり火の炎の位置の画素が暖色 (画質と揺れを含めた画面座標になっている)
  const flame = await call(page, (a) => a.bonfireScreen(0));
  expect(flame.onScreen).toBe(true);
  const px = pixelAt(normal, flame.x, flame.y);
  expect(px, '炎の画素').not.toBeNull();
  expect(px!.r, `炎の位置 (${flame.x.toFixed(0)}, ${flame.y.toFixed(0)}) の画素が暖色`).toBeGreaterThan(150);
  expect(px!.r).toBeGreaterThan(px!.b + 40);

  await call(page, (a) => a.setFog(true));
  await settle(page, 6);
  const fog = await saveScreenshot(page, 'sandbox-stage-fog');
  expect(isNotBlank(fog, 8), '濃霧の画面が真っ黒でない').toBe(true);

  await call(page, (a) => { a.setFog(false); a.setDawn(true); });
  await page.waitForFunction(() => (window as unknown as { __STAGE_SANDBOX__: Api }).__STAGE_SANDBOX__.dawnValue() >= 1, null, { timeout: 120_000 });
  await settle(page, 8);   // フラッシュ (0.5秒) が終わるまで
  const dawn = await saveScreenshot(page, 'sandbox-stage-dawn');
  expect(isNotBlank(dawn, 8), '夜明けの画面が真っ黒でない').toBe(true);
  expect(log.unexpected()).toEqual([]);
});

test('stage sandbox: カメラの各モード、潮の予告、流し灯籠、揺れ', async ({ page }) => {
  test.setTimeout(240_000);
  const log = collectConsole(page);
  await open(page, 'mid');
  await call(page, (a) => { a.addLanterns(40); a.setTideStage(2); a.setPreview(true); });
  for (const mode of ['attract', 'intro', 'finish', 'scoreboard', 'dawn', 'play']) {
    await call(page, (a) => { a.setDawn(false); });
    await call(page, (a, m: string) => a.setMode(m), mode);
    await settle(page, 5);
    const shot = await saveScreenshot(page, `sandbox-stage-mode-${mode}`);
    expect(isNotBlank(shot, 4), `${mode} が真っ黒でない`).toBe(true);
  }
  await call(page, (a) => a.addTrauma(1));
  await settle(page, 2);
  expect(log.unexpected()).toEqual([]);
});

test('stage sandbox: 濃霧で、play カメラの距離 22 / 40 / 64 のどれでも画面中央が霧の色に塗りつぶされない', async ({ page }) => {
  test.setTimeout(240_000);
  const log = collectConsole(page);
  await open(page, 'mid');
  // 注視点に、灯りを持つ目印 (プレイヤーの代わり) を置く。濃霧の夜の地面は灯りが無ければ元から暗いので、地面だけの色差では霧の影響を測れない
  await call(page, (a) => { a.setIsland('flat', 0.2); a.setFog(true); a.setMarker(true); a.setMode('play'); });
  for (const d of [22, 40, 64]) {
    await call(page, (a, dist: number) => a.setDistance(dist), d);
    await settle(page, 24);   // 距離の平滑化は forceDistance で即時
    const shot = await saveScreenshot(page, `sandbox-stage-fog-d${d}`);
    const center = pixelAt(shot, 640, 360)!;
    const diff = colorDistance(center, hexToRgb(FOG_COLOR));
    expect(diff, `距離 ${d} の画面中央とフォグ色の色差`).toBeGreaterThanOrEqual(40);
  }
  expect(log.unexpected()).toEqual([]);
});

test('stage sandbox: 画質「高」+ 流し灯籠72 + かがり火6 で lightsDropped 0。水面の y は水位と一致。buildIsland を10回くり返しても数が増えない', async ({ page }) => {
  test.setTimeout(300_000);
  const log = collectConsole(page);
  await open(page, 'high');
  await call(page, (a) => { a.addLanterns(80); a.setTideStage(1); });
  await settle(page, 8);
  const stats = await call(page, (a) => a.stats());
  saveArtifact('sandbox-stage-stats.json', JSON.stringify({ ...stats, lanterns: await call(page, (a) => a.ledgerLength()) }, null, 2));
  expect(stats.lightsDropped).toBe(0);
  expect(stats.drawCalls).toBeLessThanOrEqual(45);
  expect(stats.tiledLights).toBe(true);

  const level = await call(page, (a) => a.waterLevel());
  const meshY = await call(page, (a) => a.waterMeshY());
  expect(meshY).not.toBeNull();
  expect(Math.abs((meshY ?? 0) - level)).toBeLessThan(1e-9);

  await settle(page, 2);
  const r = await call(page, (a) => a.rebuild(10));
  expect(r.meshesAfter).toBe(r.meshesBefore);
  expect(r.lightsAfter).toBe(r.lightsBefore);
  expect(log.unexpected()).toEqual([]);
});

test('stage sandbox: worldToScreen はカメラの後ろと画面の外で onScreen が false', async ({ page }) => {
  const log = collectConsole(page);
  await open(page, 'low');
  await call(page, (a) => a.setMode('play'));
  await settle(page, 4);
  const front = await call(page, (a) => a.project(0, 2, 0));
  expect(front.onScreen).toBe(true);
  expect(front.depth).toBeGreaterThan(0);
  const behind = await call(page, (a) => a.project(0, 120, 200));
  expect(behind.depth).toBeLessThanOrEqual(0);
  expect(behind.onScreen).toBe(false);
  const away = await call(page, (a) => a.project(400, 2, 0));
  expect(away.onScreen).toBe(false);
  expect(log.unexpected()).toEqual([]);
});

test('stage sandbox: 画質の切り替え後も worldToScreen は正しい画面座標を返す (炎の位置が暖色)', async ({ page }) => {
  test.setTimeout(240_000);
  const log = collectConsole(page);
  await open(page, 'mid');
  for (const tier of ['low', 'high', 'mid']) {
    await call(page, (a, t: string) => a.setQuality(t), tier);
    await settle(page, 4);
    const flames = await call(page, (a) => [0, 1, 2, 3, 4, 5].map((i) => a.bonfireScreen(i)));
    const flame = flames.find((f) => f.onScreen && f.x > 60 && f.x < 1220 && f.y > 60 && f.y < 660);
    expect(flame, '画面内のかがり火がある').toBeDefined();
    if (flame === undefined) return;
    const shot = await saveScreenshot(page, `sandbox-stage-quality-${tier}`);
    const px = pixelAt(shot, flame.x, flame.y)!;
    expect(px.r, `${tier}: 炎の位置 (${flame.x.toFixed(0)}, ${flame.y.toFixed(0)}) の画素が暖色`).toBeGreaterThan(150);
    expect(px.r).toBeGreaterThan(px.b + 40);
  }
  expect(log.unexpected()).toEqual([]);
});

test('stage sandbox: 水没したかがり火は炎とライトが消え、葦は隠れる', async ({ page }) => {
  test.setTimeout(240_000);
  const log = collectConsole(page);
  await open(page, 'low');
  // 平らな島 (地面 y = 1.8)。水位 1.44 (段0) では陸、3.96 (段2) では水没する
  await call(page, (a) => a.setIsland('flat', 0.2));
  await settle(page, 3);
  const dry = await call(page, (a) => a.visible());
  expect(dry.lights).toBe(6);
  expect(dry.billboards).toBeGreaterThan(0);
  await call(page, (a) => a.setTideStage(2));
  await settle(page, 3);
  const wet = await call(page, (a) => a.visible());
  expect(wet.lights).toBe(0);
  expect(wet.billboards).toBe(0);
  expect(log.unexpected()).toEqual([]);
});

test('stage sandbox: タイルドライト非対応 (?tiled=0) では流し灯籠のライトを作らず、maxLights が 12 になる', async ({ page }) => {
  test.setTimeout(240_000);
  const log = collectConsole(page);
  await page.goto('/?sandbox=stage&e2e=1&quality=mid&tiled=0');
  await page.waitForFunction(() => (window as unknown as { __STAGE_SANDBOX__?: { ready: boolean } }).__STAGE_SANDBOX__?.ready === true, null, { timeout: 60_000 });
  await call(page, (a) => a.addLanterns(40));
  await settle(page, 6);
  const stats = await call(page, (a) => a.stats());
  expect(stats.tiledLights).toBe(false);
  const counts = await call(page, (a) => a.counts());
  expect(counts.lights).toBe(6);   // かがり火のライトだけ。流し灯籠のライトは作らない
  expect(stats.lightsDrawn).toBeLessThanOrEqual(12);
  const shot = await saveScreenshot(page, 'sandbox-stage-no-tiled');
  expect(isNotBlank(shot, 8)).toBe(true);
  expect(log.unexpected()).toEqual([]);
});
