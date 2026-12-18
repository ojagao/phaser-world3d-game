// 実ブラウザ (Chromium) の OfflineAudioContext で全効果音と山場の合計を測る。
// 実行: PW_PORT=5193 npx playwright test e2e/audioMeasure.spec.ts
// 測った表は stdout と artifacts/audio-measure.json に出る。
import { mkdirSync, writeFileSync } from 'node:fs';
import { expect, test, type Page } from '@playwright/test';
import type { SfxId } from '../src/contracts/audio';
import type { MixMeasure, SfxMeasure } from '../src/audio/measure';

type Measure = typeof import('../src/audio/measure');
const MODULE = '/src/audio/measure.ts';

/** 軽い空ページ (ゲームを起動しない) を返し、同じ origin の vite から測定モジュールを読み込む。 */
async function openLab(page: Page): Promise<void> {
  await page.route('**/audio-lab', (route) => route.fulfill({ contentType: 'text/html', body: '<!doctype html><title>audio-lab</title>' }));
  await page.goto('/audio-lab');
}

const measureAll = (page: Page): Promise<SfxMeasure[]> =>
  page.evaluate(async (path) => {
    const m = (await import(/* @vite-ignore */ path)) as Measure;
    return [...(await m.measureAllSfx())];
  }, MODULE);

const measureOne = (page: Page, id: SfxId, params: { intensity?: number; pitchStep?: number }): Promise<SfxMeasure> =>
  page.evaluate(async ([path, i, p]) => {
    const m = (await import(/* @vite-ignore */ path)) as Measure;
    return await m.measureSfx(i, p);
  }, [MODULE, id, params] as const);

const measureClimax = (page: Page, bgmVolume: number, seVolume: number, stress = false): Promise<MixMeasure> =>
  page.evaluate(async ([path, b, s, heavy]) => {
    const m = (await import(/* @vite-ignore */ path)) as Measure;
    return await m.measureMix({ sfx: heavy ? m.STRESS_SFX : m.CLIMAX_SFX, intensity: m.BATTLE_PEAK_INTENSITY, bgmVolume: b, seVolume: s, seconds: 6 });
  }, [MODULE, bgmVolume, seVolume, stress] as const);

const f = (n: number, d = 3): string => n.toFixed(d);

test('実測: 全効果音のピーク・RMS・終了秒・重心、山場の合計', async ({ page }) => {
  test.setTimeout(180_000);
  await openLab(page);
  const all = await measureAll(page);
  const by = new Map(all.map((r) => [r.id, r]));
  const rows = all.map((r) => `${r.id.padEnd(14)} peak=${f(r.peak)} rms50=${f(r.rms)} end=${f(r.endSec, 2)}s (max ${r.maxSec}) centroid=${Math.round(r.centroidHz)}Hz`);
  const pickups = await Promise.all([0, 3, 6, 10].map((s) => measureOne(page, 'emberPickup', { pitchStep: s })));
  const defaults = await measureClimax(page, 0.7, 0.8);
  const maxed = await measureClimax(page, 1, 1);
  const stressed = await measureClimax(page, 1, 1, true);
  const out = { sfx: all, emberPickupBySteps: pickups, climaxDefaultVolumes: defaults, climaxMaxVolumes: maxed, stressMaxVolumes: stressed };
  mkdirSync('artifacts', { recursive: true });
  writeFileSync('artifacts/audio-measure.json', JSON.stringify(out, null, 2));
  process.stdout.write(`${rows.join('\n')}\nclimax default=${JSON.stringify(defaults)} max=${JSON.stringify(maxed)} stress=${JSON.stringify(stressed)}\n`);

  for (const r of all) {
    expect(r.peak, `${r.id} のピーク`).toBeLessThanOrEqual(0.9);
    expect(r.endSec, `${r.id} の終了秒`).toBeLessThanOrEqual(r.maxSec + 0.02);
  }
  const rel = by.get('superRelease')!;
  for (const r of all) if (r.id !== 'superRelease') expect(r.rms * 1.1, `${r.id} の RMS は superRelease より 10% 以上小さい`).toBeLessThan(rel.rms);
  const sd = by.get('suddenDeath')!;
  expect(sd.rms, 'suddenDeath は 2 位以下').toBeLessThan(rel.rms);

  for (const p of pickups) {
    expect(p.peak, 'emberPickup のピーク').toBeLessThanOrEqual(0.35);
    expect(p.endSec, 'emberPickup の長さ').toBeLessThanOrEqual(0.2);
  }
  expect(pickups[1]!.centroidHz).toBeGreaterThan(pickups[0]!.centroidHz);
  expect(pickups[2]!.centroidHz).toBeGreaterThan(pickups[1]!.centroidHz);
  expect(pickups[3]!.centroidHz).toBeGreaterThan(pickups[2]!.centroidHz);

  const sn = by.get('snuff')!;
  const ex = by.get('extinguish')!;
  expect(Math.abs(sn.centroidHz - ex.centroidHz), 'snuff と extinguish の重心の差').toBeGreaterThanOrEqual(1500);
  expect(by.get('lowFlame')!.endSec).toBeLessThanOrEqual(0.45);

  expect(defaults.peak, '山場の合計 (既定音量)').toBeLessThanOrEqual(1);
  expect(maxed.peak, '山場の合計 (音量最大)').toBeLessThanOrEqual(1);
  expect(stressed.peak, '最悪の重ね (音量最大)').toBeLessThan(1);
});
