import { describe, expect, it } from 'vitest';
import { MOTION } from './motionMath';
import type Phaser from 'phaser';
import { enterItems, staggerByTime, staggerEndSec } from './transition';

const items = (n: number): { x: number; y: number; alpha: number }[] => Array.from({ length: n }, () => ({ x: 0, y: 0, alpha: 1 }));

describe('staggerByTime', () => {
  it('始まる前は透明で右にずれ、項目ごとに 30ms ずつ遅れて出る', () => {
    const list = items(3);
    staggerByTime(list, 0);
    expect(list.map((i) => i.alpha)).toEqual([0, 0, 0]);
    expect(list[0]?.x).toBe(MOTION.slidePx);
    staggerByTime(list, 0.06);
    expect(list[0]?.alpha).toBeGreaterThan(list[1]?.alpha ?? 1);
    expect(list[1]?.alpha).toBeGreaterThan(list[2]?.alpha ?? 1);
  });
  it('終わったら不透明で元の位置', () => {
    const list = items(4);
    staggerByTime(list, staggerEndSec(4) + 0.01, { restX: 10 });
    expect(list.every((i) => i.alpha === 1 && i.x === 10)).toBe(true);
  });
  it('終わる秒は 最後の遅れ + 180ms', () => {
    expect(staggerEndSec(1)).toBeCloseTo(0.18, 5);
    expect(staggerEndSec(5)).toBeCloseTo((4 * 30 + 180) / 1000, 5);
  });
});

describe('enterItems: 動きの途中でもう一度呼んでも、最後の位置を取り違えない', () => {
  it('2 回目の呼び出しは、途中の位置ではなく元の位置へ戻す', () => {
    const added: { targets: { x: number }; x: number; onComplete: () => void }[] = [];
    const scene = { tweens: { killTweensOf: () => undefined, add: (c: (typeof added)[number]) => { added.push(c); } } } as unknown as Phaser.Scene;
    const item = { x: 100, y: 0, alpha: 1 };
    enterItems(scene, [item], { dx: 28 });
    expect(item.x).toBe(128);
    item.x = 111;                         // 動きの途中
    enterItems(scene, [item], { dx: 28 });
    expect(added[1]?.x).toBe(100);        // 途中の 111 ではなく 100 へ
    added[1]?.onComplete();
    item.x = 100;
    enterItems(scene, [item], { dx: 28 });
    expect(added[2]?.x).toBe(100);
  });
  it('cancel は元の位置と不透明に戻す', () => {
    const scene = { tweens: { killTweensOf: () => undefined, add: () => undefined } } as unknown as Phaser.Scene;
    const item = { x: 40, y: 0, alpha: 1 };
    const run = enterItems(scene, [item]);
    run.cancel();
    expect(item).toEqual({ x: 40, y: 0, alpha: 1 });
  });
});
