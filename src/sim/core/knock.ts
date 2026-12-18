// 命中の効果を HitRecord にする共通部品 (チームメイトの補正と火力による倍率)。
import { CHARGE, FLAME, MOVE, SUPER } from '../../config/tuning';
import { clamp01 } from '../../shared/math';
import { chargeLevel } from '../players';
import type { PlayerState } from '../types';
import { knockbackMultiplier } from './flame';
import { EPS } from './internal';
import type { HitRecord } from './internal';

/** 火力5のときの倍率 (正規化の上限)。 */
const MAX_MULTIPLIER = 1 + (1 - FLAME.min / 100) * FLAME.knockbackScale;

/** 吹き飛び倍率を 0〜1 に正規化 (イベントの power)。 */
export function powerOf(multiplier: number): number {
  return clamp01((multiplier - 1) / (MAX_MULTIPLIER - 1));
}

/** 奥義の発動から SUPER.invuln 秒は、どの攻撃も当たらない。 */
export function isInvulnerable(p: PlayerState): boolean {
  return p.action === 'superRelease' && p.actionT < SUPER.invuln - EPS;
}

export function isTeammate(a: PlayerState, b: PlayerState): boolean {
  return a.id !== b.id && a.team === b.team;
}

export interface KnockSpec {
  /** 単位ベクトルの向き。 */
  readonly dirX: number;
  readonly dirZ: number;
  /** 倍率を掛ける前の速さ。 */
  readonly speed: number;
  readonly up: number;
  readonly damage: number;
  readonly stun: number;
  /** 当てた攻撃者に入る灯気 (敵に当てたときだけ)。 */
  readonly chargeGain?: number;
}

/**
 * attacker が null なら出どころなし (流星)。チームメイトへは吹き飛び×0.3、ダメージなし、硬直0.1、KO の認定なし。
 */
export function knockRecord(victim: PlayerState, attacker: PlayerState | null, spec: KnockSpec): HitRecord {
  const mult = knockbackMultiplier(victim.flame, victim.mods);
  const team = attacker !== null && isTeammate(attacker, victim);
  const scale = team ? MOVE.teamKnockbackMul : 1;
  const level = attacker === null ? 0 : chargeLevel(attacker.charge);
  const speed = spec.speed * mult * scale * CHARGE.knockMul[level]!;
  return {
    victim: victim.id,
    credit: team || attacker === null ? null : attacker.id,
    vx: spec.dirX * speed,
    vz: spec.dirZ * speed,
    up: spec.up * scale,
    damage: team ? 0 : spec.damage * CHARGE.damageMul[level]!,
    stun: team ? MOVE.teamHitstun : spec.stun,
    fixed: false,
    gustBy: null,
    ...(spec.chargeGain === undefined ? {} : { chargeGain: spec.chargeGain }),
  };
}
