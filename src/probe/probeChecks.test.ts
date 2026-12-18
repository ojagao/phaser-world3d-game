import { describe, expect, it } from 'vitest';
import { CAMERA } from '../config/feel/camera';
import { ISLAND_SIZE } from '../config/world';
import { desiredPlayPose, projectToNdc, textureToScreen } from '../shared/cameraMath';
import {
  OPTIONAL_CHECK_IDS, REQUIRED_CHECK_IDS, boxScreenRect, colorDistance, grayboxTargets, hexToRgb, isOnScreen,
  labelTouchesBox, luminance, makeCheck, moonUv, ndcToTexturePx, pixelAtBottomUp, pixelAtTopDown, rgbToHex, sampleRing,
  scrollSignVerdict, summarizeChecks, summarizeNumbers, verifyHeightMatch, worldSamplePoints,
} from './probeChecks';

describe('色の計算', () => {
  it('hexToRgb と rgbToHex は往復できる', () => {
    expect(hexToRgb(0xff5533)).toEqual({ r: 255, g: 85, b: 51 });
    expect(rgbToHex({ r: 255, g: 85, b: 51 })).toBe(0xff5533);
    expect(rgbToHex({ r: 300, g: -4, b: 12.4 })).toBe(0xff000c);
  });
  it('colorDistance は RGB のユークリッド距離', () => {
    expect(colorDistance({ r: 0, g: 0, b: 0 }, { r: 3, g: 4, b: 0 })).toBe(5);
    expect(colorDistance(hexToRgb(0x123456), hexToRgb(0x123456))).toBe(0);
  });
  it('luminance は 0〜255 で、白は 255、黒は 0、緑が最も明るい', () => {
    expect(luminance({ r: 255, g: 255, b: 255 })).toBeCloseTo(255, 5);
    expect(luminance({ r: 0, g: 0, b: 0 })).toBe(0);
    expect(luminance({ r: 0, g: 255, b: 0 })).toBeGreaterThan(luminance({ r: 255, g: 0, b: 0 }));
  });
});

describe('画素の読み出し', () => {
  // 2×2: 上段 = 赤, 緑 / 下段 = 青, 白 (RGBA)
  const topDown = new Uint8Array([255, 0, 0, 255, 0, 255, 0, 255, 0, 0, 255, 255, 255, 255, 255, 255]);
  const bottomUp = new Uint8Array([0, 0, 255, 255, 255, 255, 255, 255, 255, 0, 0, 255, 0, 255, 0, 255]);
  it('上から数える配列から読む。範囲外は null', () => {
    expect(pixelAtTopDown({ width: 2, height: 2, data: topDown }, 1, 0)).toEqual({ r: 0, g: 255, b: 0 });
    expect(pixelAtTopDown({ width: 2, height: 2, data: topDown }, 0, 1)).toEqual({ r: 0, g: 0, b: 255 });
    expect(pixelAtTopDown({ width: 2, height: 2, data: topDown }, 2, 0)).toBeNull();
    expect(pixelAtTopDown({ width: 2, height: 2, data: topDown }, -1, 0)).toBeNull();
  });
  it('WebGL の readPixels (下から数える) でも同じ画素が取れる', () => {
    const f = { width: 2, height: 2, data: bottomUp };
    expect(pixelAtBottomUp(f, 0, 0)).toEqual({ r: 255, g: 0, b: 0 });
    expect(pixelAtBottomUp(f, 1, 1)).toEqual({ r: 255, g: 255, b: 255 });
  });
  it('座標は四捨五入する', () => {
    expect(pixelAtTopDown({ width: 2, height: 2, data: topDown }, 0.6, 0.4)).toEqual({ r: 0, g: 255, b: 0 });
  });
});

describe('投影の換算', () => {
  it('NDC の中心はテクスチャの中心', () => {
    expect(ndcToTexturePx({ x: 0, y: 0 }, 1998, 1125)).toEqual({ x: 999, y: 562.5 });
    expect(ndcToTexturePx({ x: 1, y: 1 }, 100, 50)).toEqual({ x: 100, y: 0 });
    expect(ndcToTexturePx({ x: -1, y: -1 }, 100, 50)).toEqual({ x: 0, y: 50 });
  });
  it('isOnScreen は depth > 0 と 1280×720 の内側', () => {
    expect(isOnScreen(0, 0, 1)).toBe(true);
    expect(isOnScreen(1280, 720, 1)).toBe(true);
    expect(isOnScreen(1281, 10, 1)).toBe(false);
    expect(isOnScreen(10, -1, 1)).toBe(false);
    expect(isOnScreen(10, 10, 0)).toBe(false);
  });
  it('描画倍率が違っても、表示サイズが同じなら同じ画面座標になる', () => {
    const a = textureToScreen(999, 562.5, 640, 360, 1332, 750, 1998, 1125);
    const b = textureToScreen(666, 375, 640, 360, 1332, 750, 1332, 750);
    expect(a).toEqual(b);
    expect(a).toEqual({ x: 640, y: 360 });
  });
});

describe('graybox の配置', () => {
  it('四隅は ±16u の4点、足元は y = 0', () => {
    const t = grayboxTargets('corners');
    expect(t).toHaveLength(4);
    expect(t.map((p) => `${p.x},${p.z}`).sort()).toEqual(['-16,-16', '-16,16', '16,-16', '16,16']);
  });
  it('前後の配置は z = +24 が1つ、z = −5 が3つ', () => {
    const t = grayboxTargets('frontBack');
    expect(t.filter((p) => p.z === 24)).toHaveLength(1);
    expect(t.filter((p) => p.z === -5)).toHaveLength(3);
    for (const p of t) expect(Math.abs(p.x)).toBeLessThanOrEqual(ISLAND_SIZE / 2);
  });
  it('heightOf を渡すと足元の y に反映される', () => {
    const t = grayboxTargets('frontBack', (x, z) => x + z);
    expect(t.map((p) => p.y)).toEqual([24, -17, -5, 7]);
  });
  it('desiredPlayPose のカメラで、どちらの配置も全員が画面に入る (純関数としての確認)', () => {
    for (const kind of ['corners', 'frontBack'] as const) {
      const pts = grayboxTargets(kind);
      const pose = desiredPlayPose(pts.map((p) => ({ ...p, vx: 0, vz: 0 })), 40, CAMERA.play);
      expect(pose).not.toBeNull();
      if (pose === null) continue;
      for (const p of pts) {
        const n = projectToNdc(pose, 1332 / 750, { x: p.x, y: p.y + 1.5, z: p.z });
        expect(n.depth).toBeGreaterThan(0);
        expect(Math.abs(n.x)).toBeLessThanOrEqual(0.84 + 1e-6);
        expect(Math.abs(n.y)).toBeLessThanOrEqual(0.84 + 1e-6);
      }
    }
  });
});

describe('箱とラベルの重なり', () => {
  it('boxScreenRect は点群の外接矩形', () => {
    expect(boxScreenRect([{ x: 10, y: 20 }, { x: 30, y: 5 }, { x: 18, y: 40 }])).toEqual({ left: 10, top: 5, right: 30, bottom: 40 });
  });
  it('ラベルが箱の真上に接していれば重なる', () => {
    const box = { left: 100, top: 100, right: 130, bottom: 160 };
    expect(labelTouchesBox({ left: 105, top: 80, right: 125, bottom: 98 }, box, 6)).toBe(true);
  });
  it('横にずれている、または離れすぎているものは重ならない', () => {
    const box = { left: 100, top: 100, right: 130, bottom: 160 };
    expect(labelTouchesBox({ left: 200, top: 80, right: 220, bottom: 98 }, box, 6)).toBe(false);
    expect(labelTouchesBox({ left: 105, top: 40, right: 125, bottom: 58 }, box, 6)).toBe(false);
  });
});

describe('空の月の位置 (C-5)', () => {
  it('−z 方向は u = 0.5、真上は v = 0、水平は v = 0.5', () => {
    expect(moonUv({ x: 0, y: 0, z: -1 })).toEqual({ u: 0.5, v: 0.5 });
    expect(moonUv({ x: 0, y: 1, z: 0 }).v).toBeCloseTo(0, 9);
  });
  it('+x の側は u が増える。月光の逆向きは右上、奥', () => {
    const m = moonUv({ x: 0.5, y: 0.62, z: -0.6 });
    expect(m.u).toBeGreaterThan(0.5);
    expect(m.u).toBeCloseTo(0.5 + Math.atan2(0.5, 0.6) / (2 * Math.PI), 9);
    expect(m.v).toBeLessThan(0.5);
  });
});

describe('統計と判定', () => {
  it('summarizeNumbers は平均、最小、最大、標準偏差', () => {
    const s = summarizeNumbers([2, 4, 4, 4, 5, 5, 7, 9]);
    expect(s.mean).toBe(5);
    expect(s.min).toBe(2);
    expect(s.max).toBe(9);
    expect(s.stddev).toBe(2);
    expect(summarizeNumbers([])).toEqual({ mean: 0, min: 0, max: 0, stddev: 0 });
  });
  it('verifyHeightMatch は最大誤差としきい値で判定する', () => {
    expect(verifyHeightMatch([{ expected: 1, actual: 1 + 5e-5 }], 1e-4)).toEqual({ ok: true, maxError: expect.closeTo(5e-5, 10), count: 1 });
    expect(verifyHeightMatch([{ expected: 1, actual: 1.01 }], 1e-4).ok).toBe(false);
    expect(verifyHeightMatch([], 1e-4).ok).toBe(false);
  });
  it('scrollSignVerdict は +スクロールで模様が止まるかを返す', () => {
    expect(scrollSignVerdict({ plusKeepsPattern: true, minusKeepsPattern: false })).toMatchObject({ ok: true, sign: '+' });
    expect(scrollSignVerdict({ plusKeepsPattern: false, minusKeepsPattern: true })).toMatchObject({ ok: true, sign: '-' });
    expect(scrollSignVerdict({ plusKeepsPattern: false, minusKeepsPattern: false }).ok).toBe(false);
    expect(scrollSignVerdict({ plusKeepsPattern: true, minusKeepsPattern: true }).ok).toBe(false);
  });
  it('sampleRing は円周上の点を返す', () => {
    const pts = sampleRing({ x: 1, y: 2, z: 3 }, 2, 4);
    expect(pts).toHaveLength(4);
    for (const p of pts) expect(Math.hypot(p.x - 1, p.z - 3)).toBeCloseTo(2, 9);
  });
  it('worldSamplePoints は箱の中心と四隅の内側', () => {
    const pts = worldSamplePoints({ x: 0, y: 1, z: 0 }, 2);
    expect(pts[0]).toEqual({ x: 0, y: 1, z: 0 });
    expect(pts.length).toBeGreaterThan(1);
  });
  it('summarizeChecks は必須の失敗と未実行を数える', () => {
    const all = [...REQUIRED_CHECK_IDS].map((id) => makeCheck(id, true, 'ok'));
    expect(summarizeChecks(all)).toEqual({ requiredOk: true, failedRequired: [], missingRequired: [] });
    const bad = all.map((c) => (c.id === 'emit-at' ? makeCheck('emit-at', false, 'x') : c)).filter((c) => c.id !== 'perf');
    expect(summarizeChecks(bad)).toEqual({ requiredOk: false, failedRequired: ['emit-at'], missingRequired: ['perf'] });
  });
  it('必須と任意の id に重複がなく、設計書の数 (必須13、任意8) と一致する', () => {
    expect(REQUIRED_CHECK_IDS).toHaveLength(13);
    expect(OPTIONAL_CHECK_IDS).toHaveLength(8);
    expect(new Set([...REQUIRED_CHECK_IDS, ...OPTIONAL_CHECK_IDS]).size).toBe(21);
  });
});
