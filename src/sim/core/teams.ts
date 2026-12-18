// チームの集計 (生存チーム、順位)。
import type { PlayerId, PlayerState, RoundState, TeamId } from '../types';

/** 生存者のチームを重複なく昇順で。 */
export function aliveTeamsOf(players: readonly PlayerState[]): readonly TeamId[] {
  const teams = players.filter((p) => p.alive).map((p) => p.team);
  return [...new Set(teams)].sort((a, b) => a - b);
}

export function aliveTeams(state: RoundState): readonly TeamId[] {
  return aliveTeamsOf(state.players);
}

/** 順位: 生存者が1位の組、その後は消灯が遅い順。同じ時刻に消灯した者は同順位。 */
export function rankPlayers(players: readonly PlayerState[]): readonly (readonly PlayerId[])[] {
  const key = (p: PlayerState): number => (p.alive ? Infinity : (p.eliminatedAt ?? -Infinity));
  const times = [...new Set(players.map(key))].sort((a, b) => b - a);
  return times.map((t) => players.filter((p) => key(p) === t).map((p) => p.id).sort((a, b) => a - b));
}
