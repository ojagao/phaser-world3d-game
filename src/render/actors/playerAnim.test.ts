import { describe, expect, it } from 'vitest';
import { makeTestPlayer } from '../../sim/testing';
import type { SimEvent } from '../../sim/types';
import { createAnimator, poseInputOf } from './playerAnim';

const pos = () => ({ x: 0, z: 0 });
const hit: SimEvent = { type: 'dashHit', attacker: 1, victim: 0, x: 0, y: 0, z: 0, dirX: 1, dirZ: 0, power: 0.5 };

describe('createAnimator', () => {
  it('被弾イベントの直後に flash が 1 になり、0.08 秒後に 0 に戻る', () => {
    const a = createAnimator();
    const p = makeTestPlayer({ id: 0 });
    a.noteEvents([hit], 10, pos);
    expect(a.evaluate(p, 10, 1 / 60).pose.flash).toBe(1);
    expect(a.evaluate(p, 10.1, 1 / 60).pose.flash).toBe(0);
  });

  it('着地イベントで着地の潰れ (scaleY < 1) が始まる', () => {
    const a = createAnimator();
    const p = makeTestPlayer({ id: 2 });
    a.noteEvents([{ type: 'land', id: 2, x: 0, y: 0, z: 0, speed: 5 }], 3, pos);
    expect(a.evaluate(p, 3, 1 / 60).pose.scaleY).toBeLessThan(0.7);
    let last = 0;
    for (let i = 1; i <= 24; i++) last = a.evaluate(p, 3 + i / 60, 1 / 60).pose.scaleY;
    expect(last).toBeCloseTo(1, 1);
  });

  it('ヒットストップ中は直近の命中の当事者だけが震える', () => {
    const a = createAnimator();
    a.noteEvents([hit], 5, pos);
    a.setFrozen(true);
    expect(a.evaluate(makeTestPlayer({ id: 0 }), 5, 1 / 60).transient.frozen).toBe(true);
    expect(a.evaluate(makeTestPlayer({ id: 1 }), 5, 1 / 60).transient.frozen).toBe(true);
    expect(a.evaluate(makeTestPlayer({ id: 2 }), 5, 1 / 60).transient.frozen).toBe(false);
    a.setFrozen(false);
    expect(a.evaluate(makeTestPlayer({ id: 0 }), 5.01, 1 / 60).transient.frozen).toBe(false);
  });

  it('消灯イベントから 0.8 秒で沈む。reset で状態が消える', () => {
    const a = createAnimator();
    const dead = makeTestPlayer({ id: 1, alive: false });
    a.noteEvents([{ type: 'extinguish', id: 1, x: 0, z: 0, waterY: 1, by: null, assistBy: null, landX: 0, landZ: 0, last: false, cause: 'water' }], 7, pos);
    expect(a.evaluate(dead, 7.92, 1 / 60).pose.offsetY).toBeCloseTo(-0.6, 5);
    a.reset();
    expect(a.evaluate(makeTestPlayer({ id: 1 }), 8, 1 / 60).transient.sinceDeath).toBeUndefined();
  });

  it('姿勢は平滑化されて徐々に目標へ近づく (ダッシュ後の戻り)', () => {
    const a = createAnimator();
    a.evaluate(makeTestPlayer({ id: 0, action: 'dash', actionT: 0.1 }), 1, 1 / 60);
    const steps = Array.from({ length: 30 }, (_, i) => a.evaluate(makeTestPlayer({ id: 0 }), 1 + (i + 1) / 60, 1 / 60).pose.scaleZ);
    expect(steps[0]).toBeGreaterThan(1.2);
    expect(steps[1] ?? 0).toBeLessThan(steps[0] ?? 0);
    expect(steps[29]).toBeCloseTo(1, 1);
  });

  it('poseInputOf: 速度を最高速で正規化、消灯タイマーを 0〜1 に', () => {
    const i = poseInputOf(makeTestPlayer({ vx: 7, vz: 0, drown: 0.8 }));
    expect(i.speed01).toBeCloseTo(1, 9);
    expect(i.drown01).toBeCloseTo(0.5, 9);
  });
});
