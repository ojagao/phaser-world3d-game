// チーム分け (A-4 の「チームの構成」の表)。純粋関数。
import type { PlayerId, TeamId, TeamMode } from '../types';

export interface TeamSeat { readonly id: PlayerId; readonly isBot: boolean; readonly team: TeamId }
export interface TeamPlan {
  readonly ok: boolean;                       // false = その組み合わせは選べない
  readonly reason: 'tooManyHumans' | null;    // 協力で人間が3人以上
  readonly botCount: 0 | 1 | 2 | 3;
  readonly seats: readonly TeamSeat[];        // 参加する席だけ。id の昇順。CPU は空いている小さい id から
}

const ALL_IDS: readonly PlayerId[] = [0, 1, 2, 3];
const TEAM_SIZE = 2;

const REJECTED: TeamPlan = { ok: false, reason: null, botCount: 0, seats: [] };

function uniqueSorted(humanIds: readonly PlayerId[]): PlayerId[] {
  return [...new Set(humanIds)].sort((a, b) => a - b);
}

function freeIds(humans: readonly PlayerId[], count: number): PlayerId[] {
  return ALL_IDS.filter((id) => !humans.includes(id)).slice(0, count);
}

function clamp(value: number, lo: number, hi: number): number {
  return Math.min(hi, Math.max(lo, value));
}

function toPlan(humans: readonly PlayerId[], botIds: readonly PlayerId[], teamOf: (id: PlayerId, isBot: boolean) => TeamId): TeamPlan {
  const seats: TeamSeat[] = [
    ...humans.map((id) => ({ id, isBot: false, team: teamOf(id, false) })),
    ...botIds.map((id) => ({ id, isBot: true, team: teamOf(id, true) })),
  ].sort((a, b) => a.id - b.id);
  return { ok: true, reason: null, botCount: botIds.length as TeamPlan['botCount'], seats };
}

function planFreeForAll(humans: readonly PlayerId[], requestedBots: number): TeamPlan {
  const n = humans.length;
  const botCount = clamp(Math.round(requestedBots) || 0, Math.max(0, 2 - n), 4 - n);
  return toPlan(humans, freeIds(humans, botCount), (id) => id);
}

/** 2人ずつの2チームに分ける。teamOfHuman は人間の並び (id 昇順) の何人目をどのチームにするか。CPU は足りないチームを小さい順に埋める。 */
function planTwoTeams(humans: readonly PlayerId[], teamOfHuman: (index: number) => TeamId): TeamPlan {
  const botIds = freeIds(humans, 4 - humans.length);
  const sizes: [number, number] = [0, 0];
  const humanTeam = new Map<PlayerId, TeamId>();
  humans.forEach((id, i) => {
    const team = teamOfHuman(i);
    humanTeam.set(id, team);
    sizes[team as 0 | 1] += 1;
  });
  const botTeam = new Map<PlayerId, TeamId>();
  for (const id of botIds) {
    const team: TeamId = (sizes[0] < TEAM_SIZE ? 0 : 1);
    botTeam.set(id, team);
    sizes[team as 0 | 1] += 1;
  }
  return toPlan(humans, botIds, (id, isBot) => (isBot ? botTeam.get(id) : humanTeam.get(id)) ?? 0);
}

function pairsTeamOfHuman(count: number): (index: number) => TeamId {
  // 1人: 全員 team 0。2人: 別々。3人以上: 1人目と2人目が組む。
  return (i) => (count === 2 ? (i as TeamId) : i < 2 ? 0 : 1);
}

/** A-4 の「チームの構成」の表。requestedBots は個人戦でだけ使う (合計2〜4体に切り詰める)。 */
export function planTeams(teamMode: TeamMode, humanIds: readonly PlayerId[], requestedBots: number): TeamPlan {
  const humans = uniqueSorted(humanIds);
  if (humans.length < 1 || humans.length > 4) return REJECTED;
  if (teamMode === 'ffa') return planFreeForAll(humans, requestedBots);
  if (teamMode === 'humansVsCpu') {
    if (humans.length >= 3) return { ok: false, reason: 'tooManyHumans', botCount: 0, seats: [] };
    return planTwoTeams(humans, () => 0);
  }
  return planTwoTeams(humans, pairsTeamOfHuman(humans.length));
}
