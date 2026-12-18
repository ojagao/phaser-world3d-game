// 攻撃の判定と適用 (step 6)。全員の命中を同じ時点の状態から先に求め、まとめて適用する。
import { BURST, CHARGE, EMBER, FLAME, GHOST, SUPER } from '../../config/tuning';
import type { PlayerState, RoundState } from '../types';
import { burstRecords } from './burst';
import { resolveDashes } from './dash';
import { knockbackMultiplier } from './flame';
import { dropAtFeet } from './emberDrops';
import { isInvulnerable, knockRecord, powerOf } from './knock';
import { cancelWindup, superRecords } from './super';
import { unit, withPatches } from './internal';
import type { Attack, Emit, ExplosionAttack, HitRecord } from './internal';

function explosionRecords(state: RoundState, attack: ExplosionAttack, emit: Emit): readonly HitRecord[] {
  emit({
    type: 'explosion', source: attack.source, by: attack.by, x: attack.x, y: attack.y, z: attack.z,
    radius: attack.radius, inWater: attack.inWater,
  });
  const by = attack.by === null ? null : state.players.find((p) => p.id === attack.by) ?? null;
  const records: HitRecord[] = [];
  for (const v of state.players) {
    if (!v.alive || v.id === attack.by || isInvulnerable(v)) continue;
    if (Math.hypot(v.x - attack.x, v.z - attack.z) > attack.radius) continue;
    const dir = unit(v.x - attack.x, v.z - attack.z, { x: attack.dirX, z: attack.dirZ });
    records.push(knockRecord(v, by, {
      dirX: dir.x, dirZ: dir.z, speed: attack.knockback, up: attack.lift, damage: attack.flameDamage, stun: attack.hitstun,
    }));
    emit({ type: 'explosionHit', victim: v.id, by: attack.by, power: powerOf(knockbackMultiplier(v.flame, v.mods)) });
  }
  return records;
}

function recordsOf(state: RoundState, attacks: readonly Attack[], emit: Emit): readonly HitRecord[] {
  return attacks.flatMap((a) => {
    if (a.kind === 'burst') return burstRecords(state, a, emit);
    return a.kind === 'super' ? superRecords(state, a, emit) : explosionRecords(state, a, emit);
  });
}

/** 奥義の構え中は被吹き飛びが SUPER.windupVuln 倍になる。 */
function vulnerability(p: PlayerState, recs: readonly HitRecord[]): number {
  if (!recs.every((r) => !r.fixed)) return 1;
  return p.action === 'superWindup' ? SUPER.windupVuln : 1;
}

interface Hurt { readonly player: PlayerState; readonly lost: number }

/**
 * 灯気の増減。構え中の被弾は奥義の中断 (灯気 SUPER.refund が戻る。その 1 回は −15 を重ねない)。
 * それ以外はダメージのある被弾で EMBER.hitLoss を失う (0 未満にはならない。失った分は呼び出し側が火種にする)。
 */
function chargeAfterHit(p: PlayerState, damage: number, emit: Emit): { readonly player: PlayerState; readonly lost: number } {
  if (p.action === 'superWindup') return { player: cancelWindup(p, emit), lost: 0 };
  if (damage <= 0) return { player: p, lost: 0 };
  const lost = Math.min(p.charge, EMBER.hitLoss);
  return { player: { ...p, charge: p.charge - lost }, lost };
}

/** 1人の被害者への効果をまとめる。構え中の倍率は合計に1回だけ掛ける。 */
function applyToVictim(p: PlayerState, recs: readonly HitRecord[], time: number, emit: Emit): Hurt {
  const vuln = vulnerability(p, recs);
  const sum = recs.reduce((acc, r) => ({ x: acc.x + r.vx, z: acc.z + r.vz }), { x: 0, z: 0 });
  const damage = recs.reduce((acc, r) => acc + r.damage, 0);
  const up = recs.reduce((acc, r) => Math.max(acc, r.up), 0);
  const stun = recs.reduce((acc, r) => Math.max(acc, r.stun), 0);
  const credited = recs.filter((r) => r.credit !== null)
    .sort((a, b) => Math.hypot(b.vx, b.vz) - Math.hypot(a.vx, a.vz) || (a.credit ?? 0) - (b.credit ?? 0))[0];
  const gust = recs.find((r) => r.gustBy !== null);
  const charged = chargeAfterHit(p, damage, emit);
  const player: PlayerState = {
    ...charged.player,
    vx: sum.x * vuln, vz: sum.z * vuln,
    vy: up > 0 ? up : p.vy, grounded: up > 0 ? false : p.grounded,
    flame: Math.max(FLAME.min, p.flame - damage),
    sinceDamage: damage > 0 ? 0 : p.sinceDamage,
    action: 'hitstun', actionT: 0, hitstunT: stun,
    lastHitBy: credited?.credit ?? p.lastHitBy,
    lastHitAt: credited === undefined ? p.lastHitAt : time,
    lastGustBy: gust?.gustBy ?? p.lastGustBy,
    lastGustAt: gust === undefined ? p.lastGustAt : time,
    gustImmune: gust === undefined ? p.gustImmune : GHOST.GUST_IMMUNITY,
    stats: { ...p.stats, damageTaken: p.stats.damageTaken + damage },
  };
  return { player, lost: charged.lost };
}

interface Dealt { readonly hits: number; readonly gain: number }

/** 攻撃者ごとの命中数と、敵に当てて得る灯気。 */
function dealtBy(records: readonly HitRecord[]): ReadonlyMap<number, Dealt> {
  const dealt = new Map<number, Dealt>();
  for (const r of records) {
    if (r.credit === null) continue;
    const cur = dealt.get(r.credit) ?? { hits: 0, gain: 0 };
    dealt.set(r.credit, { hits: cur.hits + 1, gain: cur.gain + (r.chargeGain ?? 0) });
  }
  return dealt;
}

function creditDealt(p: PlayerState, d: Dealt | undefined): PlayerState {
  if (d === undefined) return p;
  const charge = p.alive ? Math.min(CHARGE.max, p.charge + d.gain) : p.charge;
  return { ...p, charge, stats: { ...p.stats, hitsDealt: p.stats.hitsDealt + d.hits } };
}

/** 記録を被害者ごとにまとめて適用し、攻撃者の命中数と灯気を数え、失った灯気を足元の火種にする。奥義の無敵中の相手への記録は捨てる。 */
export function applyRecords(state: RoundState, all: readonly HitRecord[], emit: Emit): RoundState {
  const invulnerable = new Set(state.players.filter(isInvulnerable).map((p) => p.id));
  const records = all.filter((r) => !invulnerable.has(r.victim));
  if (records.length === 0) return state;
  const dealt = dealtBy(records);
  const lostBy: Hurt[] = [];
  const players = state.players.map((p) => {
    const mine = records.filter((r) => r.victim === p.id);
    if (mine.length === 0) return creditDealt(p, dealt.get(p.id));
    const hurt = applyToVictim(p, mine, state.time, emit);
    lostBy.push({ player: p, lost: hurt.lost });
    return creditDealt(hurt.player, dealt.get(p.id));
  });
  const next: RoundState = { ...state, players };
  return lostBy.reduce<RoundState>((s, h) => dropAtFeet(s, h.player, h.lost, emit), next);
}

/** step 6。attacks は環境と行動が積んだこのステップの攻撃 (衝撃波、流星)。 */
export function stepHits(state: RoundState, prev: readonly PlayerState[], attacks: readonly Attack[], emit: Emit): RoundState {
  const dash = resolveDashes(state, prev, emit);
  const records = [...dash.records, ...recordsOf(state, [...attacks, ...dash.explosions], emit)];
  return applyRecords(withPatches(state, dash.patches), records, emit);
}
