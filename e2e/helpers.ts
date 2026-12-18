// 全 spec が使う共通ヘルパー (H-2)。probe モジュールの所有。
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { ConsoleMessage, Page } from '@playwright/test';
import { PNG } from 'pngjs';

/**
 * 数えない console 出力 (GPU ドライバ由来の定型文だけ)。プローブで実際に出た文言だけを狭い正規表現で入れる。
 * 出所と環境は docs/PROBE_RESULTS.md に記録する。
 */
export const ALLOWED_CONSOLE_PATTERNS: readonly RegExp[] = [
  // ソフトウェア WebGL (SwiftShader) でプローブが readPixels したときの警告。プローブ自身の画素の読み出しが原因で、本編では出ない。
  /^\[\.WebGL-0x[0-9a-f]+\]GL Driver Message \(OpenGL, Performance, GL_CLOSE_PATH_NV, High\): GPU stall due to ReadPixels( \(this message will no longer repeat\))?$/,
];

export interface ConsoleRecord { readonly type: string; readonly text: string }
export interface ConsoleCollector {
  /** 集めた error / warning / pageerror のすべて。 */
  readonly all: readonly ConsoleRecord[];
  /** 許可リストに一致しないもの (テストはこれが空であることを確かめる)。 */
  unexpected(): readonly ConsoleRecord[];
  /** 許可リストに一致して数えなかったもの。 */
  allowed(): readonly ConsoleRecord[];
}

export function isAllowedConsole(text: string): boolean {
  return ALLOWED_CONSOLE_PATTERNS.some((p) => p.test(text));
}

/** page.goto の前に呼ぶ。console の error と warning、pageerror を集める。 */
export function collectConsole(page: Page): ConsoleCollector {
  const all: ConsoleRecord[] = [];
  page.on('console', (m: ConsoleMessage) => {
    if (m.type() === 'error' || m.type() === 'warning') all.push({ type: m.type(), text: m.text() });
  });
  page.on('pageerror', (e: Error) => { all.push({ type: 'pageerror', text: e.message }); });
  return {
    all,
    unexpected: () => all.filter((r) => !isAllowedConsole(r.text)),
    allowed: () => all.filter((r) => isAllowedConsole(r.text)),
  };
}

// ---- PNG ----
export interface Rgb { readonly r: number; readonly g: number; readonly b: number }

export function decodePng(buffer: Buffer): PNG {
  return PNG.sync.read(buffer);
}
export function hexToRgb(hex: number): Rgb {
  return { r: (hex >> 16) & 0xff, g: (hex >> 8) & 0xff, b: hex & 0xff };
}
/** 指定座標 (左上が原点) の画素色。範囲外は null。 */
export function pixelAt(png: PNG, x: number, y: number): Rgb | null {
  const px = Math.round(x);
  const py = Math.round(y);
  if (px < 0 || py < 0 || px >= png.width || py >= png.height) return null;
  const i = (py * png.width + px) * 4;
  return { r: png.data[i] ?? 0, g: png.data[i + 1] ?? 0, b: png.data[i + 2] ?? 0 };
}
/** RGB の距離。 */
export function colorDistance(a: Rgb, b: Rgb): number {
  return Math.hypot(a.r - b.r, a.g - b.g, a.b - b.b);
}
/** 画像全体の平均輝度 (0〜255) と輝度の分散。 */
export function imageStats(png: PNG): { readonly mean: number; readonly variance: number } {
  const n = png.width * png.height;
  let sum = 0;
  let sumSq = 0;
  for (let i = 0; i < n; i++) {
    const lum = 0.2126 * (png.data[i * 4] ?? 0) + 0.7152 * (png.data[i * 4 + 1] ?? 0) + 0.0722 * (png.data[i * 4 + 2] ?? 0);
    sum += lum;
    sumSq += lum * lum;
  }
  const mean = sum / n;
  return { mean, variance: sumSq / n - mean * mean };
}
/** 真っ黒でない: 平均輝度が min より大きく、分散がある。 */
export function isNotBlank(png: PNG, minMean = 8): boolean {
  const s = imageStats(png);
  return s.mean > minMean && s.variance > 1;
}

// ---- 待ち合わせと保存 ----
/** window.__PROBE__.done を待つ。 */
export async function waitForProbeDone(page: Page, timeoutMs = 240_000): Promise<void> {
  await page.waitForFunction(() => (window as unknown as { __PROBE__?: { done?: boolean } }).__PROBE__?.done === true, null, { timeout: timeoutMs });
}
/** window.__GAME__.ready を待つ (integration が実装するフック)。 */
export async function waitForGameReady(page: Page, timeoutMs = 60_000): Promise<void> {
  await page.waitForFunction(() => (window as unknown as { __GAME__?: { ready?: boolean } }).__GAME__?.ready === true, null, { timeout: timeoutMs });
}

export const ARTIFACTS_DIR = 'artifacts';

/** artifacts/<name>.png に保存して、その PNG を返す。name にはサブディレクトリを含めてよい。 */
export async function saveScreenshot(page: Page, name: string): Promise<PNG> {
  const file = join(ARTIFACTS_DIR, `${name}.png`);
  mkdirSync(join(file, '..'), { recursive: true });
  const buffer = await page.screenshot({ path: file });
  return decodePng(buffer);
}
/** artifacts/<name> にテキストやバイナリを保存する。 */
export function saveArtifact(name: string, data: string | Buffer): string {
  const file = join(ARTIFACTS_DIR, name);
  mkdirSync(join(file, '..'), { recursive: true });
  writeFileSync(file, data);
  return file;
}
