// 奥義「大灯火」 (改訂9 1-4): 同時押しの判定、構え、中断、発動、衝撃波の命中。
import { CHARGE, EMBER, INPUT, SUPER } from '../../config/tuning';
import { dirFromFacing } from '../../shared/math';
import type { PlayerState, RoundState } from '../types';
import { knockbackMultiplier } from './flame';
import { EPS, unit } from './internal';
import type { Attack, Emit, HitRecord, SuperAttack } from './internal';
import { isInvulnerable, knockRecord, powerOf } from './knock';

/** 押下から経った秒 (入力バッファの残りから逆算。バッファが切れていれば null)。 */
function pressAge(buffered: number): number | null {
  return buffered > EPS ? INPUT.bufferSec - buffered : null;
}

/** 奥義の条件: 灯気 100、地上で水の外、被弾の硬直中でない (idle のときだけ呼ぶ)。 */
export function superReady(p: PlayerState): boolean {
  return p.charge >= CHARGE.max && p.grounded && !p.inWater;
}

/** ダッシュと爆ぜの押下が SUPER.pairWindow 秒以内に両方立っている。 */
export function pairPressed(p: PlayerState): boolean {
  const a = pressAge(p.bufferedDash);
  const b = pressAge(p.bufferedBurst);
  return a !== null && b !== null && Math.abs(a - b) <= SUPER.pairWindow + EPS;
}

/**
 * 片方だけ押されて、もう片方がまだ待てる間 (押下から pairWindow 秒未満) は、ダッシュと爆ぜを始めずに待つ。
 * 灯気 100 のときだけ効く。これで同時押しの最初の 1 つが暴発しない。
 */
export function holdForPair(p: PlayerState): boolean {
  if (!superReady(p)) return false;
  const a = pressAge(p.bufferedDash);
  const b = pressAge(p.bufferedBurst);
  if ((a === null) === (b === null)) return false;
  return (a ?? b ?? 0) < SUPER.pairWindow - EPS;
}

export function startWindup(p: PlayerState, emit: Emit): PlayerState {
  emit({ type: 'superWindup', id: p.id, x: p.x, y: p.y, z: p.z, radius: SUPER.radius });
  return { ...p, charge: 0, action: 'superWindup', actionT: 0, bufferedDash: 0, bufferedBurst: 0 };
}

/** 構えの中断。灯気 SUPER.refund が戻る。 */
export function cancelWindup(p: PlayerState, emit: Emit): PlayerState {
  emit({ type: 'superCancel', id: p.id });
  return { ...p, charge: SUPER.refund };
}

/** 構えを進める。時間が来たら発動 (衝撃波を attacks に積む)。水に入ったら中断。 */
export function stepWindup(p: PlayerState, emit: Emit, attacks: Attack[]): PlayerState {
  if (p.inWater) return { ...cancelWindup(p, emit), action: 'idle', actionT: 0 };
  if (p.actionT < SUPER.windup - EPS) return p;
  attacks.push({ kind: 'super', attacker: p.id, x: p.x, y: p.y, z: p.z });
  emit({ type: 'superRelease', id: p.id, x: p.x, y: p.y, z: p.z, radius: SUPER.radius });
  return { ...p, action: 'superRelease', actionT: 0, stats: { ...p.stats, supers: p.stats.supers + 1 } };
}

/** 発動後の後隙が終わったら通常に戻る。 */
export function stepRelease(p: PlayerState): PlayerState {
  return p.actionT >= SUPER.recovery - EPS ? { ...p, action: 'idle', actionT: 0 } : p;
}

/** 衝撃波の命中: 中心で knockback、端で edgeMul 倍。味方は knockRecord が弱める (火力ダメージなし)。 */
export function superRecords(state: RoundState, attack: SuperAttack, emit: Emit): readonly HitRecord[] {
  const attacker = state.players.find((p) => p.id === attack.attacker) ?? null;
  if (attacker === null) return [];
  const records: HitRecord[] = [];
  for (const v of state.players) {
    if (!v.alive || v.id === attacker.id || isInvulnerable(v)) continue;
    const d = Math.hypot(v.x - attack.x, v.z - attack.z);
    if (d > SUPER.radius) continue;
    const dir = unit(v.x - attack.x, v.z - attack.z, dirFromFacing(attacker.facing));
    const falloff = 1 - (1 - SUPER.edgeMul) * Math.min(1, d / SUPER.radius);
    records.push(knockRecord(v, attacker, {
      dirX: dir.x, dirZ: dir.z, speed: SUPER.knockback * falloff, up: SUPER.lift,
      damage: SUPER.flameDamage, stun: SUPER.hitstun, chargeGain: EMBER.hitGain,
    }));
    emit({
      type: 'superHit', attacker: attacker.id, victim: v.id, x: v.x, y: v.y, z: v.z,
      power: powerOf(knockbackMultiplier(v.flame, v.mods)),
    });
  }
  return records;
}
