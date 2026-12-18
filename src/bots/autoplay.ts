// 自動対戦: 全員を bot として最後まで回す。テストとデバッグの早送りで使う。
import { BURST, CHARGE, DASH, SUPER } from '../config/tuning';
import { SIM_DT } from '../config/world';
import type { BotContext } from '../contracts/bots';
import { createRound, landAreaAbove, stepRound } from '../sim/core';
import { heightAt } from '../sim/heightfield';
import { chargeLevel } from '../sim/players';
import type { IslandData, PlayerId, PlayerInput, RoundConfig, RoundState, SimEvent } from '../sim/types';
import { decideBot } from './decide';
import { createBotMemory } from './memory';
import type { BotMemory } from './memory';
import { NEUTRAL } from './steering';

export interface AutoplayResult {
  readonly final: RoundState;
  readonly duration: number;
  readonly eventCounts: Readonly<Record<string, number>>;
  /** 誰にも当てられていない消灯。サドンデスで足場 (最後に立っていた陸) が水位の下になった後のものは除く。 */
  readonly selfDestructs: number;
  readonly firstOutAt: number | null;
  /** 潮が5段目になった後の dashHit の数。 */
  readonly lateDashHits: number;
  /** 最後の消灯が、サドンデスの水没 (誰にも当てられていない) で決まったか。 */
  readonly endedBySink: boolean;
  /** 最初の被弾 (ダッシュ・爆ぜ・奥義の命中) の時刻。誰も当てられなければ null。 */
  readonly firstHitAt: number | null;
  /** 誰かの手柄になった消灯 (KO) の数と、そのうち吹き消し (火力 0) の数。 */
  readonly kos: number;
  readonly snuffKos: number;
  /** 奥義の構えの数と、その行き先。interrupted = 中断、whiffed = 発動したが 1 人にも当たらなかった、landed = 当たった。 */
  readonly superWindups: number;
  readonly superInterrupted: number;
  readonly superWhiffed: number;
  readonly superLanded: number;
  /** 与えた火力ダメージの内訳 (命中時の灯気の段の倍率込み。花火玉と流星は含まない)。 */
  readonly dashDamage: number;
  readonly burstDamage: number;
  readonly superDamage: number;
  /** 1 人が 1 ラウンドに撃った奥義の最大回数。 */
  readonly maxSupersByOne: number;
}

export const DEFAULT_CONTEXT: BotContext = { matchScores: [0, 0, 0, 0], rubberBand: false, humanTargetMul: 1, singleHunter: false };

const LAST_STAGE = 5;
/** サドンデスで島がほぼ沈んだとみなす陸地の面積 (u²)。 */
const SUNK_AREA = 4;
/** サドンデスの水位が、最後に立っていた陸の高さからこの範囲まで来ていたら「足場が沈んだ」とみなす (u)。 */
const SUNK_MARGIN = 0.5;

interface Tally {
  readonly counts: Record<string, number>;
  selfDestructs: number;
  firstOutAt: number | null;
  lateDashHits: number;
  endedBySink: boolean;
  firstHitAt: number | null;
  kos: number;
  snuffKos: number;
  superWindups: number;
  superInterrupted: number;
  superWhiffed: number;
  superLanded: number;
  dashDamage: number;
  burstDamage: number;
  superDamage: number;
  readonly supersBy: Record<number, number>;
}

/** 命中時 (ステップ開始時点) の攻撃側の灯気の段の火力ダメージ倍率を掛けた、1 人への火力ダメージ。 */
function damageOf(before: RoundState, attacker: PlayerId, base: number): number {
  const p = before.players.find((q) => q.id === attacker);
  return base * CHARGE.damageMul[chargeLevel(p?.charge ?? 0)];
}

function record(tally: Tally, events: readonly SimEvent[], state: RoundState, before: RoundState): void {
  const superHitters = new Set<number>(events.flatMap((e) => (e.type === 'superHit' ? [e.attacker] : [])));
  for (const e of events) {
    if (e.type === 'superWindup') tally.superWindups += 1;
    if (e.type === 'superCancel') tally.superInterrupted += 1;
    if (e.type === 'dashHit') tally.dashDamage += damageOf(before, e.attacker, DASH.flameDamage);
    if (e.type === 'burstHit') tally.burstDamage += damageOf(before, e.attacker, BURST.flameDamage);
    if (e.type === 'superHit') tally.superDamage += damageOf(before, e.attacker, SUPER.flameDamage);
    if (e.type === 'superRelease') {
      tally.supersBy[e.id] = (tally.supersBy[e.id] ?? 0) + 1;
      if (superHitters.has(e.id)) tally.superLanded += 1;
      else tally.superWhiffed += 1;
    }
    tally.counts[e.type] = (tally.counts[e.type] ?? 0) + 1;
    if ((e.type === 'dashHit' || e.type === 'burstHit' || e.type === 'superHit') && tally.firstHitAt === null) tally.firstHitAt = state.time;
    if (e.type === 'dashHit' && before.tide.stage >= LAST_STAGE) tally.lateDashHits += 1;
    if (e.type !== 'extinguish') continue;
    if (tally.firstOutAt === null) tally.firstOutAt = state.time;
    if (e.by !== null) {
      tally.kos += 1;
      if (e.cause === 'snuffed') tally.snuffKos += 1;
      continue;
    }
    const sudden = before.tide.suddenDeath;
    const sunk = sudden && (landAreaAbove(before.island, before.tide.level) < SUNK_AREA || heightAt(before.island, e.landX, e.landZ) < before.tide.level + SUNK_MARGIN);
    if (!sunk) tally.selfDestructs += 1;
    if (sudden && e.last) tally.endedBySink = true;
  }
}

function memoriesOf(config: RoundConfig): Map<PlayerId, BotMemory> {
  const map = new Map<PlayerId, BotMemory>();
  for (const p of config.participants) map.set(p.id, createBotMemory(p.id, p.botLevel, p.botStyle, config.seed + config.roundIndex * 977));
  return map;
}

/** 全員を bot として最後まで (または maxSeconds まで) 回す。 */
export function simulateRound(
  config: RoundConfig, island: IslandData, maxSeconds: number, ctx: BotContext = DEFAULT_CONTEXT,
  startCharge: readonly number[] = [],
): AutoplayResult {
  const created = createRound(config, island);
  let state: RoundState = startCharge.length === 0 ? created : { ...created, players: created.players.map((p) => ({ ...p, charge: startCharge[p.id] ?? p.charge })) };
  let memories = memoriesOf(config);
  const tally: Tally = { counts: {}, selfDestructs: 0, firstOutAt: null, lateDashHits: 0, endedBySink: false, firstHitAt: null, kos: 0, snuffKos: 0, superWindups: 0, superInterrupted: 0, superWhiffed: 0, superLanded: 0, dashDamage: 0, burstDamage: 0, superDamage: 0, supersBy: {} };
  while (state.phase === 'fight' && state.time < maxSeconds) {
    const inputs: PlayerInput[] = [NEUTRAL, NEUTRAL, NEUTRAL, NEUTRAL];
    const next = new Map<PlayerId, BotMemory>();
    for (const [id, mem] of memories) {
      const r = decideBot(mem, state, SIM_DT, ctx);
      inputs[id] = r.input;
      next.set(id, r.memory);
    }
    memories = next;
    const step = stepRound(state, inputs, SIM_DT);
    record(tally, step.events, step.state, state);
    state = step.state;
  }
  return {
    final: state, duration: state.endedAt ?? state.time, eventCounts: tally.counts,
    selfDestructs: tally.selfDestructs, firstOutAt: tally.firstOutAt, lateDashHits: tally.lateDashHits, endedBySink: tally.endedBySink,
    firstHitAt: tally.firstHitAt, kos: tally.kos, snuffKos: tally.snuffKos,
    superWindups: tally.superWindups, superInterrupted: tally.superInterrupted, superWhiffed: tally.superWhiffed, superLanded: tally.superLanded,
    dashDamage: tally.dashDamage, burstDamage: tally.burstDamage, superDamage: tally.superDamage,
    maxSupersByOne: Math.max(0, ...Object.values(tally.supersBy)),
  };
}
