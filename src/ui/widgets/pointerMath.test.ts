import { describe, expect, it } from 'vitest';
import type { FlowState } from '../../app/flowTypes';
import { MAX_STEPS, pointerDevice, stepButtons, volumeButtons, volumeTarget } from './pointerMath';

const flow = (over: Partial<Pick<FlowState, 'screen' | 'pause' | 'lobby'>>): Pick<FlowState, 'screen' | 'pause' | 'lobby'> => ({
  screen: 'modeSelect', pause: null,
  lobby: { slots: [], options: { teamMode: 'ffa', botCount: 3, botLevel: 'normal', goal: 10, island: 'random' }, cursor: 0, countdown: null },
  ...over,
});

describe('stepButtons', () => {
  it('向きと回数 (同じなら空)', () => {
    expect(stepButtons(1, 4, 'up', 'down')).toEqual(['down', 'down', 'down']);
    expect(stepButtons(3, 2, 'left', 'right')).toEqual(['left']);
    expect(stepButtons(2, 2, 'up', 'down')).toEqual([]);
  });
  it('上限と不正な値', () => {
    expect(stepButtons(0, 100, 'up', 'down')).toHaveLength(MAX_STEPS);
    expect(stepButtons(Number.NaN, 2, 'up', 'down')).toEqual([]);
  });
});

describe('pointerDevice', () => {
  it('ポーズは持ち主 (誰でもなら kb1)、ロビーは先頭の参加者、ほかは kb1', () => {
    const pause = { owner: 'pad1', reason: 'user', cursor: 0, view: 'menu', lostDevice: null, confirm: null } as const;
    expect(pointerDevice(flow({ pause }))).toBe('pad1');
    expect(pointerDevice(flow({ pause: { ...pause, owner: null } }))).toBe('kb1');
    const slot = { kind: 'empty', device: null, ready: false, botLevel: 'normal', botStyle: 'rusher', team: 0, notice: null } as const;
    const lobby = { ...flow({}).lobby, slots: [slot, { ...slot, kind: 'human', device: 'pad2' }, slot, slot] } as const;
    expect(pointerDevice(flow({ screen: 'lobby', lobby }))).toBe('pad2');
    expect(pointerDevice(flow({ screen: 'lobby' }))).toBe('kb1');
    expect(pointerDevice(flow({ screen: 'result' }))).toBe('kb1');
  });
});

describe('音量', () => {
  it('位置を 0.1 刻みに丸め、現在値からの押下を作る', () => {
    expect(volumeTarget(0.64)).toBe(0.6);
    expect(volumeTarget(2)).toBe(1);
    expect(volumeTarget(-1)).toBe(0);
    expect(volumeButtons(0.6, 0.8)).toEqual(['right', 'right']);
    expect(volumeButtons(0.3, 0.1)).toEqual(['left', 'left']);
    expect(volumeButtons(0.7, 0.7)).toEqual([]);
  });
});
