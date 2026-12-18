// 爆ぜ (A-3-2): 押した瞬間に出る短い爆ぜの衝撃波の命中。
import { BURST, EMBER } from '../../config/tuning';
import { dirFromFacing } from '../../shared/math';
import type { PlayerState, RoundState } from '../types';
import { knockbackMultiplier } from './flame';
import { isInvulnerable, knockRecord, powerOf } from './knock';
import { unit } from './internal';
import type { BurstAttack, Emit, HitRecord } from './internal';

/** 衝撃波の中心で100%、半径の端で edgeFalloff (BURST.edgeFalloff) になる線形の減衰。 */
function falloff(distance: number, radius: number): number {
  return 1 - (1 - BURST.edgeFalloff) * Math.min(1, distance / radius);
}

/** 衝撃波の命中。自分以外の生存者が対象 (空中でも当たる。チームメイトは補正される)。 */
export function burstRecords(state: RoundState, attack: BurstAttack, emit: Emit): readonly HitRecord[] {
  const attacker = state.players.find((p) => p.id === attack.attacker) ?? null;
  if (attacker === null) return [];
  const records: HitRecord[] = [];
  for (const v of state.players) {
    if (!v.alive || v.id === attacker.id || isInvulnerable(v)) continue;
    const d = Math.hypot(v.x - attack.x, v.z - attack.z);
    if (d > BURST.radius) continue;
    records.push(hitOne(v, attacker, attack, d, emit));
  }
  return records;
}

function hitOne(v: PlayerState, attacker: PlayerState, attack: BurstAttack, d: number, emit: Emit): HitRecord {
  const dir = unit(v.x - attack.x, v.z - attack.z, dirFromFacing(attacker.facing));
  const record = knockRecord(v, attacker, {
    dirX: dir.x, dirZ: dir.z, speed: BURST.knockback * falloff(d, BURST.radius), up: BURST.lift,
    damage: BURST.flameDamage, stun: BURST.hitstun, chargeGain: EMBER.hitGain,
  });
  emit({
    type: 'burstHit', attacker: attacker.id, victim: v.id, x: v.x, y: v.y, z: v.z,
    power: powerOf(knockbackMultiplier(v.flame, v.mods)),
  });
  return record;
}
