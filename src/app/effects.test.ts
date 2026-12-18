import { describe, expect, it, vi } from 'vitest';
import { PLAYER_COLORS } from '../config/palette';
import { FIREWORK, SHAKE_SCALE } from '../config/integration';
import { planFireworks, runEffect, runEffects, type EffectDeps } from './effects';
import type { FlowEffect } from './flowTypes';
import type { Settings } from './saveTypes';
import { DEFAULT_SAVE } from './save';

function fakeDeps() {
  const audio = { playSfx: vi.fn(), setMusic: vi.fn(), setVolumes: vi.fn() };
  const input = { setSoloKeyboard: vi.fn(), setRumbleEnabled: vi.fn() };
  const stage = { setShakeScale: vi.fn() };
  const host = {
    startAttract: vi.fn(), startRound: vi.fn(), beginFight: vi.fn(), stopSession: vi.fn(), setCamera: vi.fn(), setDawn: vi.fn(),
    setTimeScale: vi.fn(), fastForward: vi.fn(), launchFireworks: vi.fn(), setQuality: vi.fn(), persist: vi.fn(),
  };
  const deps: EffectDeps = { audio, input, stage, host, musicSeed: () => 77 };
  return { deps, audio, input, stage, host };
}

const roundConfig = { seed: 1, roundIndex: 0, islandKind: 'twin', whim: 'none', tideInterval: 18, participants: [], leaderIds: [], botGustInterval: 2.5 } as const;
const settings: Settings = { bgmVolume: 0.3, seVolume: 0.5, quality: 'mid', shake: 'weak', rumble: false };

describe('runEffect', () => {
  it('startAttract / startRound / beginFight / stopSession はセッション側へ', () => {
    const f = fakeDeps();
    runEffect({ type: 'startAttract' }, f.deps);
    runEffect({ type: 'startRound', config: roundConfig }, f.deps);
    runEffect({ type: 'beginFight' }, f.deps);
    runEffect({ type: 'stopSession' }, f.deps);
    expect(f.host.startAttract).toHaveBeenCalledTimes(1);
    expect(f.host.startRound).toHaveBeenCalledWith(roundConfig);
    expect(f.host.beginFight).toHaveBeenCalledTimes(1);
    expect(f.host.stopSession).toHaveBeenCalledTimes(1);
  });

  it('camera は mode / focusIds / duration をそのまま渡す', () => {
    const f = fakeDeps();
    runEffect({ type: 'camera', mode: 'finish', focusIds: [2], duration: 2.5 }, f.deps);
    expect(f.host.setCamera).toHaveBeenCalledWith('finish', [2], 2.5);
  });

  it('sfx は audio へ、music は種つきで audio へ', () => {
    const f = fakeDeps();
    runEffect({ type: 'sfx', id: 'uiConfirm' }, f.deps);
    runEffect({ type: 'music', mode: 'battle' }, f.deps);
    expect(f.audio.playSfx).toHaveBeenCalledWith('uiConfirm');
    expect(f.audio.setMusic).toHaveBeenCalledWith('battle', 77);
  });

  it('dawn / timeScale / fastForward / fireworks はセッション側へ', () => {
    const f = fakeDeps();
    runEffect({ type: 'dawn', on: true }, f.deps);
    runEffect({ type: 'timeScale', scale: 3 }, f.deps);
    runEffect({ type: 'fastForward' }, f.deps);
    runEffect({ type: 'fireworks', ids: [1, 3] }, f.deps);
    expect(f.host.setDawn).toHaveBeenCalledWith(true);
    expect(f.host.setTimeScale).toHaveBeenCalledWith(3);
    expect(f.host.fastForward).toHaveBeenCalledTimes(1);
    expect(f.host.launchFireworks).toHaveBeenCalledWith([1, 3]);
  });

  it('soloKeyboard は input へ', () => {
    const f = fakeDeps();
    runEffect({ type: 'soloKeyboard', device: 'kb2', actions: false }, f.deps);
    runEffect({ type: 'soloKeyboard', device: null, actions: true }, f.deps);
    expect(f.input.setSoloKeyboard).toHaveBeenNthCalledWith(1, 'kb2', false);
    expect(f.input.setSoloKeyboard).toHaveBeenNthCalledWith(2, null, true);
  });

  it('applySettings は音量、揺れ、振動、画質をそれぞれの相手へ', () => {
    const f = fakeDeps();
    runEffect({ type: 'applySettings', settings }, f.deps);
    expect(f.audio.setVolumes).toHaveBeenCalledWith(0.3, 0.5);
    expect(f.stage.setShakeScale).toHaveBeenCalledWith(SHAKE_SCALE.weak);
    expect(f.input.setRumbleEnabled).toHaveBeenCalledWith(false);
    expect(f.host.setQuality).toHaveBeenCalledWith('mid');
  });

  it('save は保存の口へ', () => {
    const f = fakeDeps();
    runEffect({ type: 'save', data: DEFAULT_SAVE }, f.deps);
    expect(f.host.persist).toHaveBeenCalledWith(DEFAULT_SAVE);
  });

  it('揺れの設定は 強=1 / 弱=0.5 / 切=0', () => {
    expect(SHAKE_SCALE).toEqual({ strong: 1, weak: 0.5, off: 0 });
  });

  it('runEffects は順番どおりに全部実行する', () => {
    const f = fakeDeps();
    const order: string[] = [];
    f.host.stopSession.mockImplementation(() => order.push('stop'));
    f.host.startAttract.mockImplementation(() => order.push('attract'));
    const list: FlowEffect[] = [{ type: 'stopSession' }, { type: 'startAttract' }];
    runEffects(list, f.deps);
    expect(order).toEqual(['stop', 'attract']);
  });
});

describe('planFireworks', () => {
  it('6発を 0.35 秒おきに、島の上空 (y 14〜20) へ、勝者の色で', () => {
    const shots = planFireworks([1], 5);
    expect(shots).toHaveLength(FIREWORK.count);
    shots.forEach((s, i) => {
      expect(s.delaySec).toBeCloseTo(i * FIREWORK.intervalSec, 9);
      expect(s.y).toBeGreaterThanOrEqual(FIREWORK.yMin);
      expect(s.y).toBeLessThanOrEqual(FIREWORK.yMax);
      expect(Math.hypot(s.x, s.z)).toBeLessThanOrEqual(FIREWORK.spread + 1e-9);
      expect(s.color).toBe(PLAYER_COLORS[1]);
    });
  });

  it('勝者が複数なら色を順に使う。種が同じなら同じ配置', () => {
    const a = planFireworks([0, 2], 9);
    expect(a.map((s) => s.color)).toEqual([0, 1, 0, 1, 0, 1].map((i) => PLAYER_COLORS[i === 0 ? 0 : 2]));
    expect(planFireworks([0, 2], 9)).toEqual(a);
    expect(planFireworks([0, 2], 10)).not.toEqual(a);
  });

  it('勝者がいなければ何も打たない', () => {
    expect(planFireworks([], 1)).toEqual([]);
  });
});
