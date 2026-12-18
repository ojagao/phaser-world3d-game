// 人間が全員消灯したときの待ち時間対策 (A-3-11)。純粋関数。
import { FLOW_TIMING } from '../config/flow';
import { result, unchanged } from './flowMenus';
import type { FlowResult, FlowState } from './flowTypes';

const canSpectate = (state: FlowState): boolean => state.screen === 'playing' && state.match !== null && state.spectate === null;

/** humansOut を受けた。ひとり旅は journeyOutDelay 後に早送り、それ以外はすぐ倍速にする。 */
export function startSpectate(state: FlowState): FlowResult {
  if (!canSpectate(state)) return unchanged(state);
  const next: FlowState = { ...state, spectate: { since: 0, fastForwarded: false } };
  return state.mode === 'journey'
    ? result(next)
    : result(next, { type: 'timeScale', scale: FLOW_TIMING.spectateSpeed });
}

/** 対戦・今日の島で、消灯した人間の全員がスキップを押し終えた。 */
export function skipRound(state: FlowState): FlowResult {
  const { spectate } = state;
  if (state.screen !== 'playing' || state.mode === 'journey' || spectate === null || spectate.fastForwarded) return unchanged(state);
  return result({ ...state, spectate: { ...spectate, fastForwarded: true } }, { type: 'fastForward' });
}

/** 観戦の経過時間を進める。ひとり旅は journeyOutDelay を超えたら早送りを1回だけ出す。 */
export function tickSpectate(state: FlowState, dt: number): FlowResult {
  const { spectate } = state;
  if (spectate === null) return result(state);
  const since = spectate.since + dt;
  const autoSkip = state.mode === 'journey' && !spectate.fastForwarded && since >= FLOW_TIMING.journeyOutDelay;
  const next: FlowState = { ...state, spectate: { since, fastForwarded: spectate.fastForwarded || autoSkip } };
  return autoSkip ? result(next, { type: 'fastForward' }) : result(next);
}
