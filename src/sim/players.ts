// プレイヤーの参照。players は参加者だけの配列なので、添字ではなく id で引く (E-6)。
import { CHARGE } from '../config/tuning';
import type { PlayerId, PlayerState, RoundState } from './types';

export function getPlayer(state: RoundState, id: PlayerId): PlayerState | null {
  return state.players.find((p) => p.id === id) ?? null;
}

export type ChargeLevel = 0 | 1 | 2 | 3;

/** 灯気の段 (0〜33 = 0、34〜66 = 1、67〜99 = 2、100 = 3)。sim、bots、描画、HUD が同じものを使う。 */
export function chargeLevel(charge: number): ChargeLevel {
  if (charge >= CHARGE.levelFrom[2]) return 3;
  if (charge >= CHARGE.levelFrom[1]) return 2;
  if (charge >= CHARGE.levelFrom[0]) return 1;
  return 0;
}
