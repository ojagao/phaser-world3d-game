// スキップの長押し (A-3-11)。純粋関数。
import type { PlayerId } from '../sim/types';

export interface SkipVote { readonly held: readonly number[] }   // 添字 = PlayerId。A と B を同時に押し続けている秒

export const EMPTY_SKIP_VOTE: SkipVote = { held: [0, 0, 0, 0] };
const EPS = 1e-9;

/** voters (消灯した人間) の全員が needSec に達したら passed。離すと0に戻る。progress01 の添字 = PlayerId (長さ4)。 */
export function stepSkipVote(
  vote: SkipVote, holding: readonly boolean[], voters: readonly PlayerId[], realDt: number, needSec: number,
): { readonly vote: SkipVote; readonly progress01: readonly number[]; readonly passed: boolean } {
  const held = [0, 1, 2, 3].map((id) => (holding[id] === true ? (vote.held[id] ?? 0) + Math.max(0, realDt) : 0));
  const progress01 = held.map((h) => (needSec > 0 ? Math.min(1, h / needSec) : 1));
  const passed = voters.length > 0 && voters.every((id) => (held[id] ?? 0) + EPS >= needSec);
  return { vote: { held }, progress01, passed };
}
