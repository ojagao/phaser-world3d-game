// 火力 (A-3-1、B-4): 吹き飛び倍率と回復。
import { FLAME } from '../../config/tuning';
import { clamp01 } from '../../shared/math';
import type { PlayerMods, PlayerState, RoundState } from '../types';

/** 吹き飛び倍率 = 1 + (1 − 火力/100) × 1.2。mods の被吹き飛び倍率を掛ける。溜め中の倍率は含まない。 */
export function knockbackMultiplier(flame: number, mods: PlayerMods): number {
  return (1 + (1 - clamp01(flame / 100)) * FLAME.knockbackScale) * mods.knockbackTakenMul;
}

function nearLitBonfire(state: RoundState, p: PlayerState): boolean {
  return state.bonfires.some((b) => b.lit && Math.hypot(p.x - b.x, p.z - b.z) <= FLAME.bonfireRadius);
}

interface Regen { readonly rate: number; readonly cap: number }

/** 回復の毎秒と上限。かがり火の半径内なら 100 まで、外なら最後の被弾から FLAME.regenDelay 秒後に FLAME.regenCap まで。 */
function regenOf(state: RoundState, p: PlayerState): Regen {
  if (nearLitBonfire(state, p)) return { rate: FLAME.bonfireRate, cap: FLAME.max };
  return { rate: p.sinceDamage >= FLAME.regenDelay ? FLAME.regenRate : 0, cap: FLAME.regenCap };
}

export function stepFlame(state: RoundState, dt: number): RoundState {
  return {
    ...state,
    players: state.players.map((p) => {
      if (!p.alive || p.flame >= FLAME.max) return p;
      const regen = regenOf(state, p);
      const gain = regen.rate * p.mods.flameRegenMul * dt;
      if (gain <= 0 || p.flame >= regen.cap) return p;
      return { ...p, flame: Math.min(regen.cap, p.flame + gain) };
    }),
  };
}
