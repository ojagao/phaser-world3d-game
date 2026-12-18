// 発音数の制限 (純粋)。30ms のレート制限、全体16、同じ ID は4まで。

export interface LimiterState {
  readonly lastAt: Readonly<Record<string, number>>;
  readonly active: readonly { readonly id: string; readonly endsAt: number }[];
}

export const LIMITS = { minGapSec: 0.03, total: 16, perId: 4 } as const;

export function emptyLimiter(): LimiterState {
  return { lastAt: {}, active: [] };
}

interface Voice { readonly id: string; readonly endsAt: number }

function oldest(voices: readonly Voice[]): Voice | null {
  let best: Voice | null = null;
  for (const v of voices) if (best === null || v.endsAt < best.endsAt) best = v;
  return best;
}

/**
 * 発音してよいかを決める。
 * - 同じ ID の前回の発音から 30ms 以内なら拒否 (状態は変えない)。
 * - 上限に達していれば最も古い (endsAt が最小の) 発音を奪う。steal はその発音の endsAt (呼び出し側が止める対象の目印)。
 * 戻りの state には、許可したときだけ今回の発音が入る。
 */
export function allowVoice(
  state: LimiterState,
  id: string,
  now: number,
  duration: number,
): { readonly allow: boolean; readonly steal: number | null; readonly stealId: string | null; readonly state: LimiterState } {
  const last = state.lastAt[id];
  if (last !== undefined && now - last < LIMITS.minGapSec) return { allow: false, steal: null, stealId: null, state };

  let active = state.active.filter((v) => v.endsAt > now);
  let stolen: Voice | null = null;
  const sameId = active.filter((v) => v.id === id);
  if (sameId.length >= LIMITS.perId) stolen = oldest(sameId);
  else if (active.length >= LIMITS.total) stolen = oldest(active);
  if (stolen !== null) {
    const target = stolen;
    active = active.filter((v) => v !== target);
  }
  return {
    allow: true,
    steal: stolen === null ? null : stolen.endsAt,
    stealId: stolen === null ? null : stolen.id,
    state: { lastAt: { ...state.lastAt, [id]: now }, active: [...active, { id, endsAt: now + duration }] },
  };
}
