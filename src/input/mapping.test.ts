import { describe, expect, it } from 'vitest';
import { effectiveLayout, keyTargets, keysToMove, stickToMove, readPad, type SoloConfig } from './mapping';
import { KEYBOARD_MAP } from '../config/controls';

const NO_SOLO: SoloConfig = { device: null, withActions: false };
const targets = (code: string, solo: SoloConfig = NO_SOLO) =>
  keyTargets(code, solo).map((t) => `${t.device}:${t.button}`).sort();

describe('keyTargets', () => {
  it('maps every KEYBOARD_MAP key (including aliases) to its device and button', () => {
    expect(targets('KeyW')).toEqual(['kb1:up']);
    expect(targets('KeyQ')).toEqual(['kb1:dash']);
    expect(targets('KeyC')).toEqual(['kb1:dash']);
    expect(targets('Space')).toEqual(['kb1:dash']);
    expect(targets('KeyE')).toEqual(['kb1:burst']);
    expect(targets('KeyV')).toEqual(['kb1:burst']);
    expect(targets('KeyR')).toEqual(['kb2:dash']);
    expect(targets('KeyY')).toEqual(['kb2:burst']);
    expect(targets('KeyU')).toEqual(['kb3:dash']);
    expect(targets('KeyO')).toEqual(['kb3:burst']);
    expect(targets('Period')).toEqual(['kb4:dash']);
    expect(targets('Numpad0')).toEqual(['kb4:dash']);
    expect(targets('Slash')).toEqual(['kb4:burst']);
    expect(targets('NumpadEnter')).toEqual(['kb4:burst']);
    expect(targets('ArrowUp')).toEqual(['kb4:up']);
  });
  it('maps menu aliases to kb1', () => {
    expect(targets('Enter')).toEqual(['kb1:confirm']);
    expect(targets('Escape')).toEqual(['kb1:pause']);
    expect(targets('KeyP')).toEqual(['kb1:pause']);
  });
  it('never maps Shift', () => {
    expect(targets('ShiftLeft')).toEqual([]);
    expect(targets('ShiftRight')).toEqual([]);
  });
  it('solo with actions: arrows and J/K go to the solo device, J/K leave kb3 movement', () => {
    const solo: SoloConfig = { device: 'kb1', withActions: true };
    expect(targets('ArrowLeft', solo)).toEqual(['kb1:left']);
    expect(targets('KeyJ', solo)).toEqual(['kb1:dash']);
    expect(targets('KeyK', solo)).toEqual(['kb1:burst']);
  });
  it('menu (solo kb1 + actions): NumpadEnter is confirm, not kb4 burst; the lobby keeps it as burst', () => {
    expect(targets('NumpadEnter', { device: 'kb1', withActions: true })).toEqual(['kb1:confirm']);
    expect(targets('NumpadEnter', { device: 'kb1', withActions: false })).toEqual(['kb4:burst']);
    expect(targets('Slash', { device: 'kb1', withActions: true })).toEqual(['kb4:burst']);
  });
  it('solo on kb3 itself with actions: J/K stay kb3 movement, dash stays U', () => {
    const solo: SoloConfig = { device: 'kb3', withActions: true };
    expect(targets('KeyJ', solo)).toEqual(['kb3:left']);
    expect(targets('KeyK', solo)).toEqual(['kb3:down']);
    expect(effectiveLayout('kb3', solo).dash).toEqual(['KeyU']);
    expect(targets('ArrowLeft', solo)).toEqual(['kb3:left']);
  });
  it('solo without actions: only arrows move; J/K stay kb3 movement', () => {
    const solo: SoloConfig = { device: 'kb1', withActions: false };
    expect(targets('ArrowRight', solo)).toEqual(['kb1:right']);
    expect(targets('KeyJ', solo)).toEqual(['kb3:left']);
    expect(targets('KeyK', solo)).toEqual(['kb3:down']);
  });
  it('no solo: arrows are kb4, J/K are kb3', () => {
    expect(targets('ArrowDown')).toEqual(['kb4:down']);
    expect(targets('KeyJ')).toEqual(['kb3:left']);
  });
  it('solo on kb4 itself keeps arrows on kb4', () => {
    expect(targets('ArrowUp', { device: 'kb4', withActions: false })).toEqual(['kb4:up']);
  });
});

describe('effectiveLayout', () => {
  it('returns the base layout without solo', () => {
    expect(effectiveLayout('kb2', NO_SOLO)).toEqual(KEYBOARD_MAP.kb2);
  });
});

describe('keysToMove', () => {
  const layout = KEYBOARD_MAP.kb1;
  it('gives zero for no keys and cancels opposite keys', () => {
    expect(keysToMove(layout, new Set())).toEqual({ moveX: 0, moveZ: 0 });
    expect(keysToMove(layout, new Set(['KeyA', 'KeyD']))).toEqual({ moveX: 0, moveZ: 0 });
  });
  it('up is -z, right is +x', () => {
    expect(keysToMove(layout, new Set(['KeyW']))).toEqual({ moveX: 0, moveZ: -1 });
    expect(keysToMove(layout, new Set(['KeyD']))).toEqual({ moveX: 1, moveZ: 0 });
  });
  it('normalizes diagonals to length 1', () => {
    const m = keysToMove(layout, new Set(['KeyS', 'KeyA']));
    expect(Math.hypot(m.moveX, m.moveZ)).toBeCloseTo(1, 10);
    expect(m.moveX).toBeLessThan(0);
    expect(m.moveZ).toBeGreaterThan(0);
  });
});

describe('stickToMove', () => {
  it('applies a circular deadzone and rescales', () => {
    expect(stickToMove(0.2, 0)).toEqual({ moveX: 0, moveZ: 0 });
    expect(stickToMove(0.25, 0)).toEqual({ moveX: 0, moveZ: 0 });
    const small = stickToMove(0.26, 0);
    expect(small.moveX).toBeGreaterThan(0);
    expect(small.moveX).toBeLessThan(0.05);
    expect(stickToMove(1, 0)).toEqual({ moveX: 1, moveZ: 0 });
    expect(stickToMove(0.95, 0).moveX).toBeCloseTo(1, 10);
  });
  it('is circular: diagonal full tilt has length 1', () => {
    const m = stickToMove(1, 1);
    expect(Math.hypot(m.moveX, m.moveZ)).toBeCloseTo(1, 10);
    expect(m.moveX).toBeCloseTo(m.moveZ, 10);
  });
  it('treats non-finite values as zero', () => {
    expect(stickToMove(Number.NaN, 0.5).moveX).toBe(0);
  });
});

describe('readPad', () => {
  const pad = (axes: number[], pressed: number[] = []) => ({
    index: 0, connected: true, axes,
    buttons: Array.from({ length: 16 }, (_, i) => ({ pressed: pressed.includes(i), value: pressed.includes(i) ? 1 : 0 })),
  });
  it('reads stick, buttons and pause', () => {
    const s = readPad(pad([1, 0], [0, 9]));
    expect(s.input).toEqual({ moveX: 1, moveZ: 0, dash: true, burst: false });
    expect(s.pause).toBe(true);
  });
  it('maps alternate dash and burst buttons', () => {
    expect(readPad(pad([0, 0], [5])).input.dash).toBe(true);
    for (const b of [1, 2, 4]) expect(readPad(pad([0, 0], [b])).input.burst).toBe(true);
  });
  it('d-pad overrides the stick, normalized on diagonals', () => {
    const s = readPad(pad([-1, 0], [12, 15]));
    expect(s.input.moveX).toBeGreaterThan(0);
    expect(s.input.moveZ).toBeLessThan(0);
    expect(Math.hypot(s.input.moveX, s.input.moveZ)).toBeCloseTo(1, 10);
  });
  it('survives missing axes and buttons', () => {
    const s = readPad({ index: 0, connected: true, axes: [], buttons: [] });
    expect(s.input).toEqual({ moveX: 0, moveZ: 0, dash: false, burst: false });
  });
  it('reports menu directions from the d-pad and the stick beyond the threshold', () => {
    expect(readPad(pad([0, 0], [14])).dirs.left).toBe(true);
    expect(readPad(pad([0, 0.7])).dirs.down).toBe(true);
    expect(readPad(pad([0, 0.5])).dirs.down).toBe(false);
  });
});
