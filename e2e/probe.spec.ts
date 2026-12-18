// プローブの E2E (H-2、F-2)。PW_PORT=5181 npx playwright test e2e/probe.spec.ts
import { expect, test } from '@playwright/test';
import {
  collectConsole, colorDistance, decodePng, hexToRgb, isNotBlank, pixelAt, saveArtifact, saveScreenshot, waitForProbeDone,
} from './helpers';

interface ProbeCheck { id: string; ok: boolean; detail: string }
interface ProbeSnapshot {
  done: boolean;
  checks: ProbeCheck[];
  renderer: string;
  images: Record<string, string>;
  holdPoints: { label: string; x: number; y: number; hex: number }[];
  glErrors: { stage: string; code: number }[];
}

const REQUIRED = [
  'boot-clean', 'canvas-frames', 'height-match', 'terrain-uv', 'project-map', 'emit-at', 'tiled-lights',
  'fog-read', 'water-order', 'ring-decal', 'all-on', 'graybox', 'perf',
];
const OPTIONAL = ['sky-moon', 'sky-swap', 'water-look', 'depth-near', 'atlas-bleed', 'atlas-repeat', 'mipmap', 'audio-unlock'];
/** 画素色の許容 (RGB の距離)。 */
const TOLERANCE = 60;

async function readProbe(page: import('@playwright/test').Page): Promise<ProbeSnapshot> {
  return page.evaluate(() => {
    const p = (window as unknown as { __PROBE__: ProbeSnapshot }).__PROBE__;
    return { done: p.done, checks: p.checks, renderer: p.renderer, images: p.images, holdPoints: p.holdPoints, glErrors: p.glErrors };
  });
}

test('probe: G-9 の必須項目がすべて ok で、コンソールにエラーが出ない', async ({ page }) => {
  test.setTimeout(300_000);
  const consoleLog = collectConsole(page);
  await page.goto('/?probe=1&e2e=1');
  await waitForProbeDone(page);
  const probe = await readProbe(page);

  const byId = new Map(probe.checks.map((c) => [c.id, c]));
  for (const id of REQUIRED) {
    expect(byId.has(id), `${id} が実行された`).toBe(true);
    expect(byId.get(id)?.ok, `${id}: ${byId.get(id)?.detail ?? ''}`).toBe(true);
  }
  expect(probe.glErrors, 'WebGL のエラー').toEqual([]);
  expect(probe.checks.find((c) => c.id === 'gl-context')).toBeUndefined();

  const optional = OPTIONAL.map((id) => `${byId.get(id)?.ok === true ? 'OK' : 'NG'} ${id}: ${byId.get(id)?.detail ?? '未実行'}`);
  saveArtifact('probe-result.json', JSON.stringify({ renderer: probe.renderer, checks: probe.checks, allowedConsole: consoleLog.allowed().map((c) => c.text) }, null, 2));
  test.info().annotations.push({ type: '任意項目', description: optional.join('\n') });

  for (const [id, url] of Object.entries(probe.images)) saveArtifact(`probe-${id}.png`, Buffer.from(url.split(',')[1] ?? '', 'base64'));
  const shot = await saveScreenshot(page, 'probe');
  expect(isNotBlank(shot)).toBe(true);
  expect(consoleLog.unexpected()).toEqual([]);
});

// 画面の PNG を読んで、投影した位置の画素色が期待色であることを確かめる (ページ内の readPixels とは別の経路)
for (const id of ['canvas-frames', 'terrain-uv', 'project-map']) {
  test(`probe: ${id} の画素色をスクリーンショットの PNG で確かめる`, async ({ page }) => {
    test.setTimeout(180_000);
    const consoleLog = collectConsole(page);
    await page.goto(`/?probe=1&e2e=1&hold=${id}`);
    await waitForProbeDone(page);
    await page.waitForTimeout(500);
    const probe = await readProbe(page);
    expect(probe.checks.find((c) => c.id === id)?.ok).toBe(true);
    expect(probe.holdPoints.length).toBeGreaterThan(0);
    const png = decodePng(await page.screenshot());
    saveArtifact(`probe-hold-${id}.png`, (await page.screenshot()));
    for (const p of probe.holdPoints) {
      const got = pixelAt(png, p.x, p.y);
      expect(got, `${p.label} が画面内`).not.toBeNull();
      if (got !== null) expect(colorDistance(got, hexToRgb(p.hex)), `${p.label} の画素色`).toBeLessThanOrEqual(TOLERANCE);
    }
    expect(consoleLog.unexpected()).toEqual([]);
  });
}
