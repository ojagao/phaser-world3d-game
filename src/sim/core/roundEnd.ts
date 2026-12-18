// 決着の判定 (step 11、A-3-10) と、決着後の最小限の更新。
import { DASH } from '../../config/tuning';
import type { PlayerState, RoundState, TeamId } from '../types';
import { finishLunge } from './dash';
import { EPS } from './internal';
import type { Emit } from './internal';
import { aliveTeamsOf, rankPlayers } from './teams';

const MID_ACTIONS = new Set<PlayerState['action']>(['dash', 'waterSkip', 'burstStartup', 'superWindup', 'superRelease']);

/** 決着の瞬間に、移動を止める行動を idle に戻す。 */
function settleAction(p: PlayerState, emit: Emit, time: number): PlayerState {
  const base: PlayerState = { ...p, stats: { ...p.stats, surviveTime: time } };
  if (!MID_ACTIONS.has(p.action)) return base;
  const stopped = p.action === 'dash' || p.action === 'waterSkip' ? finishLunge(base) : { ...base, action: 'idle' as const, actionT: 0 };
  return { ...stopped, fireworkDash: false };
}

function winnerTeamOf(state: RoundState, first: readonly PlayerState['id'][]): TeamId | null {
  const teams = new Set(first.flatMap((id) => state.players.filter((p) => p.id === id).map((p) => p.team)));
  return teams.size === 1 ? ([...teams][0] ?? null) : null;
}

/** 生存チームが1以下なら phase を 'ended' にし、順位を確定して roundEnd を出す。 */
export function stepRoundEnd(state: RoundState, emit: Emit): RoundState {
  if (aliveTeamsOf(state.players).length > 1) return state;
  const players = state.players.map((p) => (p.alive ? settleAction(p, emit, state.time) : p));
  const ranking = rankPlayers(players);
  const winnerTeam = winnerTeamOf(state, ranking[0] ?? []);
  emit({ type: 'roundEnd', ranking, winnerTeam });
  return { ...state, players, phase: 'ended', endedAt: state.time, ranking };
}

function endedTimer(p: PlayerState, dt: number): PlayerState {
  if (p.action === 'hitstun' || p.action === 'recover') {
    const hitstunT = Math.max(0, p.hitstunT - dt);
    return hitstunT <= EPS ? { ...p, action: 'idle', actionT: 0, hitstunT: 0 } : { ...p, hitstunT };
  }
  if (p.action === 'dash' || p.action === 'waterSkip') {
    const actionT = p.actionT + dt;
    const total = p.action === 'dash' ? DASH.duration : DASH.skipDuration;
    return actionT >= total - EPS ? finishLunge(p) : { ...p, actionT };
  }
  return MID_ACTIONS.has(p.action) ? { ...p, action: 'idle', actionT: 0 } : p;
}

/** 決着後の更新: 硬直とダッシュの残り時間だけを進める (新しい行動は始まらない)。 */
export function stepEndedTimers(state: RoundState, dt: number): RoundState {
  return { ...state, players: state.players.map((p) => (p.alive ? endedTimer(p, dt) : p)) };
}
