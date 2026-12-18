import { describe, expect, it } from 'vitest';
import { applyHoldMask, applyLatch, clearLatch, EMPTY_HOLD_MASK, EMPTY_LATCHES, holdMaskOf, latchPresses } from './inputLatch';
import type { PlayerInput } from '../sim/types';

const HELD: PlayerInput = { moveX: 0.5, moveZ: -1, dash: false, burst: false };

describe('inputLatch', () => {
  it('ヒットストップ中に押して離したタップが、次のステップで dash: true になり、その次で false に戻る', () => {
    // ステップ0回のフレームで press だけが届く。保持状態は既に false
    const latched = latchPresses(EMPTY_LATCHES, [{ device: 'kb1', button: 'dash' }]);
    const first = applyLatch(HELD, latched.kb1);
    expect(first.dash).toBe(true);
    expect(first.moveX).toBe(0.5);
    expect(HELD.dash).toBe(false);
    const cleared = clearLatch(latched, 'kb1');
    expect(applyLatch(HELD, cleared.kb1).dash).toBe(false);
  });
  it('burst も同じ', () => {
    const latched = latchPresses(EMPTY_LATCHES, [{ device: 'pad0', button: 'burst' }]);
    expect(applyLatch(HELD, latched.pad0)).toMatchObject({ burst: true, dash: false });
    expect(applyLatch(HELD, clearLatch(latched, 'pad0').pad0).burst).toBe(false);
  });
  it('保持が既に true なら true のまま', () => {
    expect(applyLatch({ ...HELD, dash: true }, { dash: false, burst: false }).dash).toBe(true);
  });
  it('confirm や方向の press ではラッチが立たない', () => {
    const presses = (['confirm', 'cancel', 'pause', 'up', 'left'] as const).map((button) => ({ device: 'kb1' as const, button }));
    expect(latchPresses(EMPTY_LATCHES, presses)).toBe(EMPTY_LATCHES);
  });
  it('dash と burst が同じフレームに来ても両方立つ。デバイスごとに別', () => {
    const l = latchPresses(EMPTY_LATCHES, [
      { device: 'kb1', button: 'dash' }, { device: 'kb1', button: 'burst' }, { device: 'kb2', button: 'dash' },
    ]);
    expect(l.kb1).toEqual({ dash: true, burst: true });
    expect(l.kb2).toEqual({ dash: true, burst: false });
  });
  it('clearLatch は他のデバイスに触れない。引数を書き換えない', () => {
    const l = latchPresses(EMPTY_LATCHES, [{ device: 'kb1', button: 'dash' }, { device: 'kb2', button: 'dash' }]);
    const c = clearLatch(l, 'kb1');
    expect(c.kb1).toBeUndefined();
    expect(c.kb2).toEqual({ dash: true, burst: false });
    expect(l.kb1).toBeDefined();
    expect(clearLatch(l, 'pad3')).toBe(l);
  });
  it('latch が無ければ入力をそのまま返す', () => {
    expect(applyLatch(HELD, undefined)).toBe(HELD);
  });
});

describe('holdMask (ポーズを閉じた押下を試合の入力にしない)', () => {
  const reading: Record<string, PlayerInput> = {
    kb1: { moveX: 0, moveZ: 0, dash: true, burst: false },
    pad0: { moveX: 1, moveZ: 0, dash: false, burst: true },
    kb2: { moveX: 1, moveZ: 1, dash: false, burst: false },
  };
  it('holdMaskOf: dash か burst を保持しているデバイスだけ印を付ける', () => {
    const mask = holdMaskOf(['kb1', 'kb2', 'pad0'], (d) => reading[d] as PlayerInput);
    expect(mask).toEqual({ kb1: { dash: true, burst: false }, pad0: { dash: false, burst: true } });
    expect(holdMaskOf([], () => HELD)).toEqual(EMPTY_HOLD_MASK);
  });
  it('保持中は false、離したフレームで印が外れ、押し直すと true', () => {
    const mask = { dash: true, burst: false };
    const held = applyHoldMask({ ...HELD, dash: true }, mask);
    expect(held.input.dash).toBe(false);
    expect(held.mask).toEqual(mask);
    const released = applyHoldMask({ ...HELD, dash: false }, held.mask);
    expect(released.input.dash).toBe(false);
    expect(released.mask).toBeUndefined();
    const again = applyHoldMask({ ...HELD, dash: true }, released.mask);
    expect(again.input.dash).toBe(true);
  });
  it('burst も同じ。移動と印の無いボタンは変えず、引数は書き換えない', () => {
    const input: PlayerInput = { moveX: 0.3, moveZ: -0.2, dash: true, burst: true };
    const mask = { dash: false, burst: true };
    const r = applyHoldMask(input, mask);
    expect(r.input).toEqual({ moveX: 0.3, moveZ: -0.2, dash: true, burst: false });
    expect(r.mask).toEqual({ dash: false, burst: true });
    expect(input.burst).toBe(true);
    expect(mask).toEqual({ dash: false, burst: true });
  });
  it('印が無ければそのまま', () => {
    expect(applyHoldMask(HELD, undefined)).toEqual({ input: HELD, mask: undefined });
  });
});
