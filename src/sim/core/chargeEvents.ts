// 灯気の段の変化と、火力が風前の灯に入った瞬間のイベント (ステップの最後に、開始時の状態と見比べて出す)。
import { FLAME } from '../../config/tuning';
import { chargeLevel } from '../players';
import type { PlayerState, RoundState } from '../types';
import type { Emit } from './internal';

export function stepChargeEvents(before: readonly PlayerState[], state: RoundState, emit: Emit): RoundState {
  for (const p of state.players) {
    const prev = before.find((q) => q.id === p.id);
    if (prev === undefined) continue;
    const from = chargeLevel(prev.charge);
    const to = chargeLevel(p.charge);
    if (from !== to) emit({ type: 'chargeLevel', id: p.id, level: to, up: to > from });
    if (p.alive && prev.flame >= FLAME.lowWarn && p.flame < FLAME.lowWarn) emit({ type: 'lowFlame', id: p.id });
  }
  return state;
}
