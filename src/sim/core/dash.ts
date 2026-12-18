// ダッシュと水切りの開始・終了、ダッシュの命中と相殺 (A-3-2、B-2)。
import { BURST, DASH, EMBER, ITEM, MOVE } from '../../config/tuning';
import { dirFromFacing, facingFromDir, segmentCircleHit } from '../../shared/math';
import type { IslandData, PlayerId, PlayerState, RoundState } from '../types';
import { nearestShoreDir } from './ground';
import { knockbackMultiplier } from './flame';
import { isInvulnerable, isTeammate, knockRecord, powerOf } from './knock';
import { moveVector, unit } from './internal';
import type { Attack, Emit, ExplosionAttack, HitRecord, Move2 } from './internal';

const INPUT_DEADZONE = 0.1;

/** 入力方向。入力がなければ向いている方向。 */
export function dashDirection(p: PlayerState, input: Parameters<typeof moveVector>[0]): Move2 {
  const v = moveVector(input);
  return Math.hypot(v.x, v.z) > INPUT_DEADZONE ? unit(v.x, v.z, dirFromFacing(p.facing)) : dirFromFacing(p.facing);
}

export function startDash(p: PlayerState, dir: Move2, emit: Emit): PlayerState {
  emit({ type: 'dashStart', id: p.id, x: p.x, y: p.y, z: p.z, dirX: dir.x, dirZ: dir.z, firework: p.fireworkDash });
  return {
    ...p,
    action: 'dash', actionT: 0, bufferedDash: 0,
    dashDirX: dir.x, dashDirZ: dir.z, facing: facingFromDir(dir.x, dir.z),
    dashCd: DASH.cooldown * p.mods.dashCooldownMul,
    vx: dir.x * DASH.speed, vz: dir.z * DASH.speed,
  };
}

export function startSkip(p: PlayerState, dir: Move2, emit: Emit): PlayerState {
  emit({ type: 'waterSkip', id: p.id, x: p.x, z: p.z, dirX: dir.x, dirZ: dir.z });
  return {
    ...p,
    action: 'waterSkip', actionT: 0, bufferedDash: 0, waterSkipReady: false,
    dashDirX: dir.x, dashDirZ: dir.z, facing: facingFromDir(dir.x, dir.z),
    vx: dir.x * DASH.skipSpeed, vz: dir.z * DASH.skipSpeed,
  };
}

/** 水切りの向き: 入力があれば入力方向、なければ最寄りの岸。 */
export function skipDirection(p: PlayerState, input: Parameters<typeof moveVector>[0], island: IslandData, level: number): Move2 {
  const v = moveVector(input);
  if (Math.hypot(v.x, v.z) > INPUT_DEADZONE) return unit(v.x, v.z, dirFromFacing(p.facing));
  return nearestShoreDir(island, p.x, p.z, level, dirFromFacing(p.facing));
}

/** ダッシュや水切りが時間で終わったときの状態。速度を最高速の6割に落とす。 */
export function finishLunge(p: PlayerState): PlayerState {
  const speed = MOVE.maxSpeed * DASH.endSpeedMul;
  return { ...p, action: 'idle', actionT: 0, vx: p.dashDirX * speed, vz: p.dashDirZ * speed };
}

/** 外れた花火ダッシュの終点の爆発。 */
export function fireworkAt(p: PlayerState, x: number, y: number, z: number): ExplosionAttack {
  return {
    kind: 'explosion', source: 'firework', by: p.id, x, y, z, dirX: p.dashDirX, dirZ: p.dashDirZ, radius: ITEM.explosion.radius, inWater: false,
    knockback: ITEM.explosion.knockback, lift: ITEM.explosion.lift,
    flameDamage: ITEM.explosion.flameDamage, hitstun: ITEM.explosion.hitstun,
  };
}

// ---- 命中の解決 ----

export interface DashOutcome {
  readonly records: readonly HitRecord[];
  readonly patches: readonly (readonly [PlayerId, Partial<PlayerState>])[];
  readonly explosions: readonly Attack[];
}

const NO_OUTCOME: DashOutcome = { records: [], patches: [], explosions: [] };

/** 高さが近く、相手が空中でないか (lift は足場に対する相対値)。 */
function reachable(a: PlayerState, v: PlayerState): boolean {
  return v.lift < BURST.airInvulnLift && Math.abs(a.lift - v.lift) < DASH.heightTolerance;
}

/** 2つの移動線分 (同じ時間に進む) の最接近距離。 */
function minApproach(a0: PlayerState, a1: PlayerState, b0: PlayerState, b1: PlayerState): number {
  const rx = a0.x - b0.x;
  const rz = a0.z - b0.z;
  const dx = a1.x - a0.x - (b1.x - b0.x);
  const dz = a1.z - a0.z - (b1.z - b0.z);
  const len2 = dx * dx + dz * dz;
  const t = len2 < 1e-12 ? 0 : Math.min(1, Math.max(0, -(rx * dx + rz * dz) / len2));
  return Math.hypot(rx + dx * t, rz + dz * t);
}

interface ClashPair { readonly a: PlayerState; readonly b: PlayerState; readonly d: number }

function clashPairs(dashers: readonly PlayerState[], prevOf: (id: PlayerId) => PlayerState): readonly ClashPair[] {
  const candidates: ClashPair[] = [];
  for (let i = 0; i < dashers.length; i++) {
    for (let j = i + 1; j < dashers.length; j++) {
      const a = dashers[i]!;
      const b = dashers[j]!;
      if (isTeammate(a, b) || !reachable(a, b)) continue;
      const d = minApproach(prevOf(a.id), a, prevOf(b.id), b);
      if (d <= DASH.hitRadius) candidates.push({ a, b, d });
    }
  }
  candidates.sort((p, q) => p.d - q.d || p.a.id - q.a.id || p.b.id - q.b.id);
  const used = new Set<PlayerId>();
  return candidates.filter((c) => {
    if (used.has(c.a.id) || used.has(c.b.id)) return false;
    used.add(c.a.id);
    used.add(c.b.id);
    return true;
  });
}

function clashEffects(pair: ClashPair, emit: Emit): Pick<DashOutcome, 'records' | 'patches'> {
  const { a, b } = pair;
  emit({ type: 'clash', a: a.id, b: b.id, x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, z: (a.z + b.z) / 2 });
  const one = (self: PlayerState, other: PlayerState): [HitRecord, readonly [PlayerId, Partial<PlayerState>]] => {
    const away = unit(self.x - other.x, self.z - other.z, { x: -self.dashDirX, z: -self.dashDirZ });
    const record: HitRecord = {
      victim: self.id, credit: null, vx: away.x * DASH.clashKnockback, vz: away.z * DASH.clashKnockback,
      up: 0, damage: 0, stun: DASH.clashHitstun, fixed: true, gustBy: null,
    };
    return [record, [self.id, { dashCd: DASH.clashCooldown, stats: { ...self.stats, clashes: self.stats.clashes + 1 } }]];
  };
  const [ra, pa] = one(a, b);
  const [rb, pb] = one(b, a);
  return { records: [ra, rb], patches: [pa, pb] };
}

interface Strike { readonly victim: PlayerState; readonly t: number }

function firstStrike(a: PlayerState, prevA: PlayerState, victims: readonly PlayerState[]): Strike | null {
  let best: Strike | null = null;
  for (const v of victims) {
    if (v.id === a.id || !v.alive || isInvulnerable(v) || !reachable(a, v)) continue;
    const t = segmentCircleHit(prevA.x, prevA.z, a.x, a.z, v.x, v.z, DASH.hitRadius);
    if (t >= 0 && (best === null || t < best.t - 1e-12)) best = { victim: v, t };
  }
  return best;
}

function strikeEffects(a: PlayerState, prevA: PlayerState, strike: Strike, emit: Emit): DashOutcome {
  const v = strike.victim;
  const dash = { x: a.dashDirX, z: a.dashDirZ };
  const center = unit(v.x - a.x, v.z - a.z, dash);
  const dir = unit(dash.x * DASH.dirWeight + center.x * (1 - DASH.dirWeight), dash.z * DASH.dirWeight + center.z * (1 - DASH.dirWeight), dash);
  const recoil: Partial<PlayerState> = {
    action: 'recover', actionT: 0, hitstunT: DASH.attackerRecovery,
    vx: dash.x * DASH.attackerRecoil * DASH.speed, vz: dash.z * DASH.attackerRecoil * DASH.speed,
  };
  if (a.fireworkDash) {
    return { records: [], patches: [[a.id, { ...recoil, fireworkDash: false }]], explosions: [fireworkAt(a, prevA.x + (a.x - prevA.x) * strike.t, a.y, prevA.z + (a.z - prevA.z) * strike.t)] };
  }
  const record = knockRecord(v, a, {
    dirX: dir.x, dirZ: dir.z, speed: DASH.knockback, up: DASH.lift,
    damage: DASH.flameDamage, stun: DASH.hitstun, chargeGain: EMBER.hitGain,
  });
  emit({
    type: 'dashHit', attacker: a.id, victim: v.id, x: v.x, y: v.y, z: v.z, dirX: dir.x, dirZ: dir.z,
    power: powerOf(knockbackMultiplier(v.flame, v.mods)),
  });
  return { records: [record], patches: [[a.id, recoil]], explosions: [] };
}

function merge(a: DashOutcome, b: Partial<DashOutcome>): DashOutcome {
  return {
    records: [...a.records, ...(b.records ?? [])],
    patches: [...a.patches, ...(b.patches ?? [])],
    explosions: [...a.explosions, ...(b.explosions ?? [])],
  };
}

/** ダッシュ中の全員の相殺と命中を、ステップ開始時点の位置と現在の位置から求める。 */
export function resolveDashes(state: RoundState, prev: readonly PlayerState[], emit: Emit): DashOutcome {
  const dashers = state.players.filter((p) => p.alive && p.action === 'dash');
  if (dashers.length === 0) return NO_OUTCOME;
  const prevOf = (id: PlayerId): PlayerState => prev.find((p) => p.id === id) ?? state.players.find((p) => p.id === id)!;
  let out = NO_OUTCOME;
  const clashed = new Set<PlayerId>();
  for (const pair of clashPairs(dashers, prevOf)) {
    out = merge(out, clashEffects(pair, emit));
    clashed.add(pair.a.id);
    clashed.add(pair.b.id);
  }
  for (const a of dashers) {
    if (clashed.has(a.id)) continue;
    const prevA = prevOf(a.id);
    const strike = firstStrike(a, prevA, state.players);
    if (strike !== null) out = merge(out, strikeEffects(a, prevA, strike, emit));
  }
  return out;
}
