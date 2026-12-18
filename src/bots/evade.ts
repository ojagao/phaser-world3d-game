// 回避 (反応): 自分に向かうダッシュが始まった瞬間に成功率の抽選を1回だけ行い、専用の短い遅延の後に実行する (A-12)。
// 手段は、当たるまでの時間で決める: 爆ぜが間に合うなら短い爆ぜ、間に合わなければ (まだ当たっていなければ) 横へのダッシュ、ダッシュが撃てなければ横へ歩く。
// 3.2u から来るダッシュは 0.12秒で届くので、横ダッシュが間に合うのは実行が 0.08秒以内のときだけ (つよいの 60ms)。
import { BOT_LEVELS, BOT_PRESSURE, BOT_STYLES } from '../config/bots';
import { BURST, DASH } from '../config/tuning';
import type { PlayerState, RoundState, Vec2 } from '../sim/types';
import { drawFloat } from './memory';
import type { BotMemory, EvadeKind, RngBox } from './memory';
import { dashReady, enemiesOf } from './perception';
import { rotate } from './steering';

const THREAT_RANGE = 5;
const THREAT_LATERAL = DASH.hitRadius + 0.6;
const MAX_RATE = 0.98;
/** 反応の揺れ: 専用の遅延に (0.5〜2.5) 倍を掛ける。つよい (60ms) は 30〜150ms で、約 90ms 以内なら横ダッシュが間に合う。 */
const DELAY_JITTER_MIN = 0.5;
const DELAY_JITTER_SPAN = 2.0;
/** 爆ぜの押下から発生まで: 離す1ステップ + 予備動作 + 余裕。 */
const BURST_LEAD = BURST.startup + 0.04;
const EVADE_LOCK = 0.4;

export interface Incoming {
  readonly dirX: number;
  readonly dirZ: number;
  /** ダッシュの進行方向に沿った相手との距離。 */
  readonly along: number;
}

/** me に向かって走っているダッシュ。 */
export function incomingDash(e: PlayerState, me: PlayerState): Incoming | null {
  if (e.action !== 'dash') return null;
  const rx = me.x - e.x;
  const rz = me.z - e.z;
  const along = rx * e.dashDirX + rz * e.dashDirZ;
  const lateral = Math.abs(rx * e.dashDirZ - rz * e.dashDirX);
  if (along <= 0 || along > THREAT_RANGE || lateral > THREAT_LATERAL) return null;
  return { dirX: e.dashDirX, dirZ: e.dashDirZ, along };
}

function updateSeen(m: BotMemory, enemies: readonly PlayerState[]): readonly boolean[] {
  const seen = [...m.seenDashOf];
  for (const e of enemies) seen[e.id] = e.action === 'dash';
  return seen;
}

function busy(me: PlayerState): boolean {
  return me.action === 'dash' || me.action === 'hitstun' || me.action === 'waterSkip';
}

/**
 * 相手のダッシュの開始の瞬間を見つけ、抽選に当たれば evadeIn を設定する。
 * 戻り値は更新した記憶 (seenDashOf は毎回更新する)。
 */
export function observeDashes(m: BotMemory, state: RoundState, me: PlayerState, box: RngBox): BotMemory {
  const enemies = enemiesOf(state, me);
  const seen = updateSeen(m, enemies);
  const next: BotMemory = { ...m, seenDashOf: seen };
  if (m.evadeIn !== null || m.intent === 'evade' || busy(me)) return next;
  for (const e of enemies) {
    if (m.seenDashOf[e.id] === true || e.action !== 'dash') continue;
    const inc = incomingDash(e, me);
    if (inc === null) continue;
    const spec = BOT_LEVELS[m.level];
    const duel = state.players.filter((p) => p.alive).length <= 2 ? BOT_PRESSURE.duelEvadeAdd : 0;
    const rate = Math.min(MAX_RATE, (spec.evadeRate + duel) * BOT_STYLES[m.style].evadeMul);
    if (drawFloat(box) >= rate) return next;
    const side: 1 | -1 = drawFloat(box) < 0.5 ? 1 : -1;
    const delay = (spec.evadeDelayMs / 1000) * (DELAY_JITTER_MIN + DELAY_JITTER_SPAN * drawFloat(box));
    return { ...next, evadeIn: delay, evadeDir: { x: inc.dirX, z: inc.dirZ }, evadeSide: side };
  }
  return next;
}

/** 実行の瞬間に手段を決める。 */
export function pickEvadeKind(state: RoundState, me: PlayerState): EvadeKind {
  const attacker = enemiesOf(state, me).map((e) => ({ e, inc: incomingDash(e, me) })).find((x) => x.inc !== null);
  const tc = attacker?.inc === undefined || attacker.inc === null ? 0 : Math.max(0, attacker.inc.along - DASH.hitRadius) / DASH.speed;
  const burstOk = me.burstCd <= 0.05 && me.grounded && !me.inWater && me.action === 'idle';
  if (burstOk && tc >= BURST_LEAD) return 'burst';
  if (dashReady(me) && attacker?.inc !== undefined && attacker.inc !== null) return 'dash';
  return 'step';
}

/** evadeIn が尽きたとき。意図を evade に切り替える。 */
export function startEvade(m: BotMemory, state: RoundState, me: PlayerState): BotMemory {
  return { ...m, evadeIn: null, intent: 'evade', pendingIntent: null, pendingIn: 0, lockFor: EVADE_LOCK, evadeKind: pickEvadeKind(state, me) };
}

/** 避ける向き (相手のダッシュ方向に対して横)。 */
export function lateralOf(m: BotMemory): Vec2 {
  const d = m.evadeDir ?? { x: 0, z: -1 };
  return rotate(d, (m.evadeSide * Math.PI) / 2);
}
