// flow のテスト用の道具。本番コードからは import しない。
import { describe, expect, it } from 'vitest';
import { endedRound } from '../sim/match/matchFixtures.test';
import type { PlayerId, RoundState } from '../sim/types';
import { FLOW_TIMING } from '../config/flow';
import { createFlow, flowReduce } from './flow';
import type { Button, DeviceId, FlowEffect, FlowEvent, FlowResult, FlowState, Screen } from './flowTypes';
import { DEFAULT_SAVE } from './save';
import type { SaveData } from './saveTypes';

export const DATE_KEY = '2026-12-13';
export const SEED = 4242;

/** それまでの effects を積み上げる結果。 */
export interface Run { readonly state: FlowState; readonly effects: readonly FlowEffect[] }

export function start(save: SaveData = DEFAULT_SAVE, opts?: { readonly fastIntro?: boolean }): Run {
  const r = createFlow(save, DATE_KEY, SEED, opts);
  return { state: r.state, effects: r.effects };
}

/** 1イベントを流す。effects は「そのイベントで新しく出たもの」だけ。 */
export function send(run: Run | FlowState, event: FlowEvent): FlowResult {
  const state = 'screen' in run ? run : run.state;
  return flowReduce(state, event);
}

export function press(run: Run | FlowState, device: DeviceId, button: Button): FlowResult {
  return send(run, { type: 'press', press: { device, button } });
}

/** 続けて押す。effects は全部集める。 */
export function pressAll(run: Run | FlowState, presses: readonly (readonly [DeviceId, Button])[]): Run {
  let state: FlowState = 'screen' in run ? run : run.state;
  const effects: FlowEffect[] = [];
  for (const [device, button] of presses) {
    const r = press(state, device, button);
    state = r.state;
    effects.push(...r.effects);
  }
  return { state, effects };
}

/** dt 刻みで seconds 進める。effects は全部集める。 */
export function advance(run: Run | FlowState, seconds: number, dt = 0.05): Run {
  let state: FlowState = 'screen' in run ? run : run.state;
  const effects: FlowEffect[] = [];
  const steps = Math.round(seconds / dt);
  for (let i = 0; i < steps; i++) {
    const r = flowReduce(state, { type: 'tick', dt });
    state = r.state;
    effects.push(...r.effects);
  }
  return { state, effects };
}

/** scoreboard / result の入力ロックが明けるまで進める (それ以外の画面ではそのまま)。 */
export function settle(run: Run | FlowState): Run {
  const state: FlowState = 'screen' in run ? run : run.state;
  const lock = state.screen === 'scoreboard' ? FLOW_TIMING.scoreboardInputLock : state.screen === 'result' ? FLOW_TIMING.resultInputLock : 0;
  const left = lock - state.screenT;
  return left > 0 ? advance(state, Math.ceil((left + 0.01) / 0.05) * 0.05) : { state, effects: [] };
}

/** 指定の画面になるまで dt 刻みで進める (最大 limit 秒)。入力ロックは明けない。 */
export function advanceUntilRaw(run: Run | FlowState, screen: Screen, limit = 30, dt = 0.05): Run {
  let state: FlowState = 'screen' in run ? run : run.state;
  const effects: FlowEffect[] = [];
  for (let t = 0; t < limit && state.screen !== screen; t += dt) {
    const r = flowReduce(state, { type: 'tick', dt });
    state = r.state;
    effects.push(...r.effects);
  }
  return { state, effects };
}

/** 指定の画面になるまで進め、scoreboard / result なら入力ロックが明けるまで進める。 */
export function advanceUntil(run: Run | FlowState, screen: Screen, limit = 30, dt = 0.05): Run {
  const r = advanceUntilRaw(run, screen, limit, dt);
  const s = settle(r);
  return { state: s.state, effects: [...r.effects, ...s.effects] };
}

export function ofType<T extends FlowEffect['type']>(effects: readonly FlowEffect[], type: T): readonly Extract<FlowEffect, { type: T }>[] {
  return effects.filter((e): e is Extract<FlowEffect, { type: T }> => e.type === type);
}

/** タイトル → モード選択 (kb1 で押す)。 */
export function toModeSelect(run: Run = start()): Run {
  return pressAll(run, [['kb1', 'dash']]);
}

/** モード選択の cursor を index に合わせて決定する。 */
export function chooseMode(run: Run, index: number): Run {
  const downs = Array.from({ length: index }, () => ['kb1', 'down'] as const);
  return pressAll(run, [...downs, ['kb1', 'dash']]);
}

export function toLobby(mode: 'versus' | 'daily' = 'versus', save?: SaveData, opts?: { readonly fastIntro?: boolean }): Run {
  return chooseMode(toModeSelect(start(save, opts)), mode === 'versus' ? 0 : 2);
}

/** デバイスを参加させ、準備OKにする。 */
export function joinReady(run: Run, devices: readonly DeviceId[]): Run {
  return pressAll(run, devices.flatMap((d) => [[d, 'dash'], [d, 'dash']] as const));
}

/** ロビー → ラウンド開始 (roundIntro) まで進める。 */
export function toRoundIntro(devices: readonly DeviceId[] = ['kb1'], mode: 'versus' | 'daily' = 'versus', save?: SaveData, opts?: { readonly fastIntro?: boolean }): Run {
  const ready = joinReady(toLobby(mode, save, opts), devices);
  return advanceUntil(ready, 'roundIntro', 10);
}

/** roundIntro → playing まで進める。 */
export function toPlaying(run: Run): Run {
  return advanceUntil(run, 'playing', 20);
}

export function finalOf(state: FlowState, ranking: readonly (readonly PlayerId[])[], stats?: Parameters<typeof endedRound>[1]): RoundState {
  const participants = state.roundConfig?.participants;
  return endedRound(ranking, { participants, ...(stats ?? {}) });
}

export function endRound(run: Run | FlowState, ranking: readonly (readonly PlayerId[])[], stats?: Parameters<typeof endedRound>[1]): FlowResult {
  const state = 'screen' in run ? run : run.state;
  return send(state, { type: 'roundEnded', final: finalOf(state, ranking, stats) });
}

describe('flowFixtures (他のテストが使う道具。*.test.ts なのは matchFixtures を使うため)', () => {
  it('タイトルからモード選択へ進める', () => {
    expect(toModeSelect().state.screen).toBe('modeSelect');
  });
});
