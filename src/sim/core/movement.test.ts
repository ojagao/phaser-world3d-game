import { describe, expect, it } from 'vitest';
import { MOVE } from '../../config/tuning';
import { facingFromDir } from '../../shared/math';
import { inputs, makeRound, player, run, speedOf } from './coreFixtures.test';

const solo = (o: Parameters<typeof makeRound>[0] = {}, opts: Parameters<typeof makeRound>[1] = {}) =>
  makeRound({ 0: { x: 0, z: 0, ...(o[0] ?? {}) }, 1: { x: 15, z: 15 } }, { ids: [0, 1], ...opts });

describe('移動: 爆ぜを押し続けても減速しない', () => {
  it('B を押したまま歩いても最高速に届く', () => {
    const s0 = solo({ 0: {} });
    const speed = speedOf(player(run(s0, 120, () => inputs({ 0: { moveX: 1, burst: true } })).state, 0));
    expect(speed).toBeCloseTo(MOVE.maxSpeed, 5);
  });
});

describe('移動: 加減速', () => {
  it('入力で約0.13秒で最高速 (7.0) になる', () => {
    const hold = () => inputs({ 0: { moveX: 1 } });
    expect(speedOf(player(run(solo(), 6, hold).state, 0))).toBeLessThan(MOVE.maxSpeed - 0.5);
    expect(speedOf(player(run(solo(), 8, hold).state, 0))).toBeCloseTo(MOVE.maxSpeed, 5);
    expect(speedOf(player(run(solo(), 60, hold).state, 0))).toBeCloseTo(MOVE.maxSpeed, 5);
  });

  it('斜め入力は正規化されて最高速を超えない', () => {
    const r = run(solo(), 60, () => inputs({ 0: { moveX: 1, moveZ: 1 } }));
    expect(speedOf(player(r.state, 0))).toBeCloseTo(MOVE.maxSpeed, 5);
    const over = run(solo(), 60, () => inputs({ 0: { moveX: 3, moveZ: 0 } }));
    expect(speedOf(player(over.state, 0))).toBeCloseTo(MOVE.maxSpeed, 5);
  });

  it('離して約0.16秒で停止する', () => {
    const s0 = solo({ 0: { vx: 7 } });
    expect(player(run(s0, 7).state, 0).vx).toBeGreaterThan(0.5);
    expect(player(run(s0, 10).state, 0).vx).toBe(0);
  });

  it('切り返しは加速度×1.5', () => {
    const s0 = solo({ 0: { vx: 7 } });
    const r = run(s0, 1, () => inputs({ 0: { moveX: -1 } }));
    // 1ステップで 55 × 1.5 / 60 = 1.375 だけ速度が変わる
    expect(7 - player(r.state, 0).vx).toBeCloseTo((MOVE.accel * MOVE.reverseAccelMul) / 60, 6);
  });

  it('向きは入力方向へ旋回する (前方 = (−sin f, −cos f))', () => {
    const r = run(solo(), 12, () => inputs({ 0: { moveX: 1 } }));
    expect(player(r.state, 0).facing).toBeCloseTo(facingFromDir(1, 0), 5);
    const idle = run(solo({ 0: { vx: 5 } }), 1);
    expect(Number.isFinite(player(idle.state, 0).facing)).toBe(true);
  });

  it('NaN や範囲外の入力でも壊れない', () => {
    const r = run(solo(), 10, () => inputs({ 0: { moveX: Number.NaN, moveZ: Infinity } }));
    expect(Number.isFinite(player(r.state, 0).x)).toBe(true);
    expect(Number.isFinite(player(r.state, 0).z)).toBe(true);
  });
});

describe('移動: 斜面', () => {
  it('27° では入力がなくても流されない', () => {
    const r = run(solo({}, { kind: 'ramp', slopeDeg: 27 }), 120);
    expect(player(r.state, 0).x).toBeCloseTo(0, 6);
    expect(player(r.state, 0).z).toBeCloseTo(0, 6);
  });

  it('34° では入力なしのとき約1.25u/s で下へ流され、速度は増え続けない', () => {
    const s0 = solo({}, { kind: 'ramp', slopeDeg: 34 });
    const one = player(run(s0, 60).state, 0);
    const two = player(run(s0, 120).state, 0);
    expect(one.x).toBeCloseTo(-1.25, 1);
    expect(two.x).toBeCloseTo(-2.5, 1);
    expect(one.vx).toBe(0);
    expect(two.vx).toBe(0);
  });

  it('34° でも入力している間は流されない', () => {
    const s0 = solo({}, { kind: 'ramp', slopeDeg: 34 });
    const r = run(s0, 60, () => inputs({ 0: { moveZ: 1 } }));
    expect(player(r.state, 0).x).toBeCloseTo(0, 6);
    expect(player(r.state, 0).z).toBeGreaterThan(3);
  });

  it('上り坂は最高速が下がる (34° の上りで70%)', () => {
    const r = run(solo({}, { kind: 'ramp', slopeDeg: 34 }), 40, () => inputs({ 0: { moveX: 1 } }));
    expect(speedOf(player(r.state, 0))).toBeCloseTo(MOVE.maxSpeed * 0.7, 1);
    const flat = run(solo(), 40, () => inputs({ 0: { moveX: 1 } }));
    expect(speedOf(player(flat.state, 0))).toBeCloseTo(MOVE.maxSpeed, 5);
  });
});

describe('移動: 濡れ砂と水中', () => {
  it('濡れ砂帯 (地面高が水位−0.25〜+0.5) では止まりにくい', () => {
    const wet = solo({ 0: { vx: 7 } }, { peak01: 0.16 });
    const dry = solo({ 0: { vx: 7 } });
    expect(player(run(wet, 10).state, 0).vx).toBeGreaterThan(4);
    expect(player(run(dry, 10).state, 0).vx).toBe(0);
  });

  it('水中では最高速55%', () => {
    const s0 = solo({ 0: { inWater: true } }, { peak01: 0.05 });
    const r = run(s0, 40, () => inputs({ 0: { moveX: 1 } }));
    expect(speedOf(player(r.state, 0))).toBeCloseTo(MOVE.maxSpeed * MOVE.waterSpeedMul, 5);
  });

  it('mods.moveSpeedMul が最高速に掛かる', () => {
    const base = solo();
    const mods = { ...player(base, 0).mods, moveSpeedMul: 1.1 };
    const s0 = makeRound({ 0: { x: 0, z: 0, mods }, 1: { x: 15, z: 15 } }, { ids: [0, 1] });
    expect(speedOf(player(run(s0, 30, () => inputs({ 0: { moveX: 1 } })).state, 0))).toBeCloseTo(7.7, 5);
  });
});

describe('移動: 空中と硬直', () => {
  it('空中の加速度は12', () => {
    const s0 = solo({ 0: { lift: 2, vy: 0, grounded: false } });
    const r = run(s0, 1, () => inputs({ 0: { moveX: 1 } }));
    expect(player(r.state, 0).vx).toBeCloseTo(12 / 60, 6);
  });

  it('被弾硬直中は入力を受けず、減速度10で滑る', () => {
    const s0 = solo({ 0: { vx: 10, action: 'hitstun', hitstunT: 0.3 } });
    const r = run(s0, 6, () => inputs({ 0: { moveX: -1 } }));
    expect(player(r.state, 0).vx).toBeCloseTo(10 - MOVE.hitstunDecel * 0.1, 4);
    expect(player(r.state, 0).action).toBe('hitstun');
  });

  it('浮きは足場に対する相対値で、上方向3.5なら約0.25秒で着地する', () => {
    const s0 = solo({ 0: { vy: 3.5, grounded: false, lift: 0 } });
    let s = s0;
    let steps = 0;
    do {
      s = run(s, 1).state;
      steps++;
    } while (!player(s, 0).grounded && steps < 100);
    expect(Math.abs(steps / 60 - 0.25)).toBeLessThanOrEqual(1.01 / 60);
    expect(player(s, 0).lift).toBe(0);
  });
});
