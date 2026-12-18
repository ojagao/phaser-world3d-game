// ui の sandbox を開き、←/→ キーで全画面を順に撮る (H-2、F-13)。PW_PORT=5182 npx playwright test e2e/sandbox-ui.spec.ts
import { expect, test, type Page } from '@playwright/test';
import { collectConsole, isNotBlank, saveScreenshot } from './helpers';

interface Audit { texts: number; minFontPx: number; overflows: string[]; outside: string[] }
interface Api { ready: boolean; names: string[]; index: number; audit(): Audit }

const SETTLE_MS = 700;   // 0.2 秒のフェード + 点滅や拡大の落ち着き

async function api<T>(page: Page, fn: (a: Api) => T): Promise<T> {
  return page.evaluate((src) => {
    const a = (window as unknown as { __UI_SANDBOX__: Api }).__UI_SANDBOX__;
    return (new Function('a', `return (${src})(a)`) as (x: Api) => unknown)(a) as never;
  }, fn.toString()) as Promise<T>;
}

test('ui sandbox: 全画面を順にスクリーンショット、コンソールエラー0、文字は20px以上で枠からはみ出さない', async ({ page }) => {
  test.setTimeout(180_000);
  const log = collectConsole(page);
  await page.goto('/?sandbox=ui&e2e=1');
  await page.waitForFunction(() => (window as unknown as { __UI_SANDBOX__?: { ready: boolean } }).__UI_SANDBOX__?.ready === true, null, { timeout: 30_000 });
  const names = await api(page, (a) => a.names);
  expect(names.length).toBeGreaterThanOrEqual(11);

  const problems: string[] = [];
  for (let i = 0; i < names.length; i++) {
    await page.waitForTimeout(SETTLE_MS);
    const index = await api(page, (a) => a.index);
    expect(index, '表示中のサンプル').toBe(i);
    const audit = await api(page, (a) => a.audit());
    const shot = await saveScreenshot(page, `sandbox-ui-${String(i).padStart(2, '0')}-${names[i]}`);
    expect(isNotBlank(shot, 2), `${names[i]} が真っ黒でない`).toBe(true);
    if (audit.texts === 0) problems.push(`${names[i]}: 文字が1つも見えない`);
    if (audit.minFontPx < 20) problems.push(`${names[i]}: 最小の文字が ${audit.minFontPx}px`);
    for (const o of audit.overflows) problems.push(`${names[i]}: 幅の超過 ${o}`);
    for (const o of audit.outside) problems.push(`${names[i]}: 画面の外 ${o}`);
    await page.keyboard.press('ArrowRight');
  }
  expect(problems).toEqual([]);
  expect(log.unexpected()).toEqual([]);
});

test('ui sandbox: ← で前の画面に戻る', async ({ page }) => {
  await page.goto('/?sandbox=ui&e2e=1');
  await page.waitForFunction(() => (window as unknown as { __UI_SANDBOX__?: { ready: boolean } }).__UI_SANDBOX__?.ready === true, null, { timeout: 30_000 });
  await page.keyboard.press('ArrowLeft');
  const last = await api(page, (a) => a.names.length - 1);
  await expect.poll(() => api(page, (a) => a.index)).toBe(last);
});

/** 名前の場面まで → で進める。 */
async function gotoFrame(page: Page, name: string): Promise<void> {
  const target = await api(page, (a) => a.names.length);   // 一周分を上限に探す
  for (let i = 0; i < target; i++) {
    const at = await page.evaluate(() => { const a = (window as unknown as { __UI_SANDBOX__: Api }).__UI_SANDBOX__; return a.names[a.index]; });
    if (at === name) break;
    await page.keyboard.press('ArrowRight');
    await page.waitForTimeout(30);
  }
  await page.waitForTimeout(SETTLE_MS);
}

test('ui sandbox: マウスの乗せる / クリックが、上下 / 決定の押下として入力へ流れる', async ({ page }) => {
  await page.goto('/?sandbox=ui&e2e=1');
  await page.waitForFunction(() => (window as unknown as { __UI_SANDBOX__?: { ready: boolean } }).__UI_SANDBOX__?.ready === true, null, { timeout: 30_000 });
  await page.evaluate(() => {
    const w = window as unknown as { __presses: string[] };
    w.__presses = [];
    window.addEventListener('michishio:menu-press', (e) => { w.__presses.push(`${(e as CustomEvent).detail.button}`); });
  });
  const take = (): Promise<string[]> => page.evaluate(() => { const w = window as unknown as { __presses: string[] }; const out = w.__presses; w.__presses = []; return out; });

  await gotoFrame(page, 'modeSelect');   // カーソルは 2 番目 (添字 1)。4 番目の項目は添字 3
  await page.mouse.move(150, 440);
  await expect.poll(take).toEqual(['down', 'down']);
  await page.mouse.click(150, 440);
  expect(await take()).toEqual(['down', 'down', 'confirm']);

  await gotoFrame(page, 'howto');
  await page.mouse.click(900, 300);
  expect(await take()).toEqual(['confirm']);

  await gotoFrame(page, 'lobby-four');   // 3 人以上: 「協力」は使えないので、クリックしても何も流れない
  await page.mouse.click(505, 434);
  const pressed = await take();   // 行を選ぶ上下はあってよいが、値を変える左右と決定は流れない
  expect(pressed.filter((b) => b === 'left' || b === 'right' || b === 'confirm')).toEqual([]);
});
