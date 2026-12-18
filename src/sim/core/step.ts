// 1ステップの更新 (F-4 の順序)。状態は新しいオブジェクトを返し、引数は書き換えない。
import type { PlayerInput, RoundState, SimEvent, StepResult } from '../types';
import { stepActions } from './actions';
import { stepChargeEvents } from './chargeEvents';
import { stepCollide } from './collide';
import { stepFlame } from './flame';
import { stepGhosts } from './ghost';
import { stepHits } from './hits';
import { stepEmberPickups, stepEmbers } from './embers';
import { stepItems, stepPickups } from './items';
import { stepMeteors } from './meteors';
import { stepMovement } from './movement';
import { stepEndedTimers, stepRoundEnd } from './roundEnd';
import { stepTide, submergeBonfires } from './tide';
import { stepWater } from './water';

function fightStep(state: RoundState, inputs: readonly PlayerInput[], dt: number, emit: (e: SimEvent) => void): RoundState {
  // 2. 環境: 潮 → かがり火の水没 → アイテム → 流星
  const tided = submergeBonfires({ ...state, tide: stepTide(state, dt, emit) }, emit);
  const itemed = stepItems(tided, dt, emit);
  const meteored = stepMeteors(stepEmbers(itemed, dt, emit), dt, emit);
  // 3〜4. タイマーと行動
  const acted = stepActions(meteored.state, inputs, dt, emit);
  const prev = acted.state.players;
  // 5. 移動、6. 攻撃、7. 衝突、8. 足場と水
  const moved = stepMovement(acted.state, inputs, dt);
  const hit = stepHits(moved, prev, [...meteored.attacks, ...acted.attacks], emit);
  const collided = stepCollide(hit);
  const watered = stepWater(collided, prev, dt, emit, false);
  // 9. 火力とアイテムの取得、10. ヒトダマ、11. 決着
  const fed = stepEmberPickups(stepPickups(stepFlame(watered, dt), emit), emit);
  const ended = stepRoundEnd(stepGhosts(fed, inputs, dt, emit, true), emit);
  return stepChargeEvents(state.players, ended, emit);
}

function endedStep(state: RoundState, inputs: readonly PlayerInput[], dt: number, emit: (e: SimEvent) => void): RoundState {
  const timed = stepEndedTimers(state, dt);
  const moved = stepMovement(timed, inputs, dt);
  const collided = stepCollide(moved);
  const watered = stepWater(collided, timed.players, dt, emit, true);
  return stepGhosts(watered, inputs, dt, emit, false);
}

/** inputs の添字 = PlayerId (長さ4)。dt は常に SIM_DT を渡す。 */
export function stepRound(state: RoundState, inputs: readonly PlayerInput[], dt: number): StepResult {
  const events: SimEvent[] = [];   // このステップの出力バッファ (E-4: ステップ内の蓄積。外へは返却値としてだけ出る)
  const emit = (e: SimEvent): void => { events.push(e); };
  const advanced: RoundState = { ...state, tick: state.tick + 1, time: state.time + dt };
  const next = advanced.phase === 'fight' ? fightStep(advanced, inputs, dt, emit) : endedStep(advanced, inputs, dt, emit);
  return { state: next, events };
}
