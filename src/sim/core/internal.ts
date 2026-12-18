// sim-core の内部の共通部品。外へは index.ts が必要なものだけを公開する。
import type { PlayerId, PlayerInput, PlayerState, RoundState, SimEvent } from '../types';

export const NEUTRAL_INPUT: PlayerInput = { moveX: 0, moveZ: 0, dash: false, burst: false };

/** 時刻の比較に使う許容誤差 (秒)。 */
export const EPS = 1e-9;

/**
 * イベントの出力先。stepRound の中だけで作る1ステップ分の蓄積で、外へは渡さない
 * (E-4: ステップ内の出力バッファ。状態は常に新しいオブジェクトで返す)。
 */
export type Emit = (event: SimEvent) => void;

/** 爆ぜの衝撃波。actions が積み、hits が解決する。 */
export interface BurstAttack {
  readonly kind: 'burst';
  readonly attacker: PlayerId;
  readonly x: number;
  readonly y: number;
  readonly z: number;
}

/** 爆発 (花火ダッシュと流星)。 */
export interface ExplosionAttack {
  readonly kind: 'explosion';
  readonly source: 'firework' | 'meteor';
  readonly by: PlayerId | null;
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly radius: number;
  /** 水面の爆発か。 */
  readonly inWater: boolean;
  readonly knockback: number;
  readonly lift: number;
  readonly flameDamage: number;
  readonly hitstun: number;
  /** 中心と相手が重なるときの吹き飛ぶ向き。 */
  readonly dirX: number;
  readonly dirZ: number;
}

/** 奥義の衝撃波。actions が積み、hits が解決する。 */
export interface SuperAttack {
  readonly kind: 'super';
  readonly attacker: PlayerId;
  readonly x: number;
  readonly y: number;
  readonly z: number;
}

export type Attack = BurstAttack | ExplosionAttack | SuperAttack;

/** 1人の被害者に対する1回分の効果。同じステップの分をまとめて適用する (処理順で有利不利が出ないように)。 */
export interface HitRecord {
  readonly victim: PlayerId;
  /** KO の認定先 (消灯の5秒以内に最後に当てた者)。チームメイト、流星、相殺、突風は null。 */
  readonly credit: PlayerId | null;
  /** 付与する速度 (火力による倍率はすでに掛けてある。奥義の構え中の倍率は適用時に1回だけ掛ける)。 */
  readonly vx: number;
  readonly vz: number;
  /** 上方向の初速。 */
  readonly up: number;
  readonly damage: number;
  readonly stun: number;
  /** true なら構え中の倍率を掛けない (相殺、突風)。 */
  readonly fixed: boolean;
  /** 突風を出したヒトダマ。 */
  readonly gustBy: PlayerId | null;
  /** 攻撃者に入る灯気 (credit が null のときは入らない)。 */
  readonly chargeGain?: number;
}

export interface Move2 { readonly x: number; readonly z: number }

/** NaN や範囲外の入力を、長さ1以下の移動ベクトルにする。 */
export function moveVector(input: PlayerInput): Move2 {
  const x = Number.isFinite(input.moveX) ? input.moveX : 0;
  const z = Number.isFinite(input.moveZ) ? input.moveZ : 0;
  const len = Math.hypot(x, z);
  return len > 1 ? { x: x / len, z: z / len } : { x, z };
}

export function inputFor(inputs: readonly PlayerInput[], id: PlayerId): PlayerInput {
  return inputs[id] ?? NEUTRAL_INPUT;
}

export function mapPlayers(state: RoundState, fn: (p: PlayerState) => PlayerState): RoundState {
  return { ...state, players: state.players.map(fn) };
}

export function withPatches(state: RoundState, patches: readonly (readonly [PlayerId, Partial<PlayerState>])[]): RoundState {
  if (patches.length === 0) return state;
  return {
    ...state,
    players: state.players.map((p) => patches.reduce((acc, [id, patch]) => (id === p.id ? { ...acc, ...patch } : acc), p)),
  };
}

/** 長さ 0 のときは fallback を返す単位ベクトル。 */
export function unit(x: number, z: number, fallback: Move2): Move2 {
  const len = Math.hypot(x, z);
  return len < 1e-9 ? fallback : { x: x / len, z: z / len };
}

export function lerpAt(min: number, max: number, t: number): number {
  return min + (max - min) * t;
}
