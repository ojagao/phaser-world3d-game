import { describe, expect, it } from 'vitest';
import { planTeams } from './index';
import type { PlayerId, TeamMode } from '../types';

const ID: readonly PlayerId[] = [0, 1, 2, 3];
const humansOf = (n: number): PlayerId[] => ID.slice(0, n);
const shape = (mode: TeamMode, humans: readonly PlayerId[], bots = 0): string => {
  const p = planTeams(mode, humans, bots);
  return p.seats.map((s) => `${s.id}${s.isBot ? 'c' : 'h'}${s.team}`).join(' ');
};

describe('planTeams: 個人戦', () => {
  it('人間 n 人で CPU の数は 2〜4 体合計に収まる', () => {
    const expected: Record<number, [number, number]> = { 1: [1, 3], 2: [0, 2], 3: [0, 1], 4: [0, 0] };
    for (let n = 1; n <= 4; n++) {
      const [lo, hi] = expected[n] as [number, number];
      for (const req of [-2, 0, 1, 2, 3, 9]) {
        const plan = planTeams('ffa', humansOf(n), req);
        expect(plan.ok).toBe(true);
        expect(plan.botCount).toBe(Math.min(hi, Math.max(lo, req)));
        expect(plan.seats).toHaveLength(n + plan.botCount);
      }
    }
  });
  it('各自が別チーム (team = id)、CPU は空いている小さい id', () => {
    expect(shape('ffa', [1, 3], 1)).toBe('0c0 1h1 3h3');
    expect(shape('ffa', [2], 3)).toBe('0c0 1c1 2h2 3c3');
    expect(shape('ffa', [3], 1)).toBe('0c0 3h3');
  });
  it('人間が 0 人または 5 人以上は選べない', () => {
    expect(planTeams('ffa', [], 2).ok).toBe(false);
  });
});

describe('planTeams: 協力', () => {
  it('人間1: (人間+CPU) 対 CPU2', () => {
    const p = planTeams('humansVsCpu', [0], 0);
    expect(p).toMatchObject({ ok: true, reason: null, botCount: 3 });
    expect(shape('humansVsCpu', [0])).toBe('0h0 1c0 2c1 3c1');
  });
  it('人間2: 人間2 対 CPU2', () => {
    expect(planTeams('humansVsCpu', [0, 1], 3).botCount).toBe(2);
    expect(shape('humansVsCpu', [0, 1])).toBe('0h0 1h0 2c1 3c1');
  });
  it('人間3人以上は ok: false (tooManyHumans)', () => {
    for (const n of [3, 4]) {
      expect(planTeams('humansVsCpu', humansOf(n), 0)).toEqual({ ok: false, reason: 'tooManyHumans', botCount: 0, seats: [] });
    }
  });
  it('CPU は空いている小さい id、味方 CPU はそのうち最小', () => {
    expect(shape('humansVsCpu', [1])).toBe('0c0 1h0 2c1 3c1');
  });
});

describe('planTeams: 2対2', () => {
  it('人間1: (人間+CPU) 対 CPU2', () => {
    expect(planTeams('pairs', [0], 0).botCount).toBe(3);
    expect(shape('pairs', [0])).toBe('0h0 1c0 2c1 3c1');
  });
  it('人間2: (1人目+CPU) 対 (2人目+CPU)', () => {
    expect(planTeams('pairs', [0, 1], 0).botCount).toBe(2);
    expect(shape('pairs', [0, 1])).toBe('0h0 1h1 2c0 3c1');
  });
  it('人間3: (1人目+2人目) 対 (3人目+CPU)', () => {
    expect(planTeams('pairs', [0, 1, 2], 0).botCount).toBe(1);
    expect(shape('pairs', [0, 1, 2])).toBe('0h0 1h0 2h1 3c1');
  });
  it('人間4: (1+2) 対 (3+4)', () => {
    expect(planTeams('pairs', [0, 1, 2, 3], 0).botCount).toBe(0);
    expect(shape('pairs', [3, 2, 1, 0])).toBe('0h0 1h0 2h1 3h1');
  });
});

describe('planTeams: 共通', () => {
  it('3つのチーム分け × 人間1〜4人のすべてで席は id の昇順・重複なし', () => {
    for (const mode of ['ffa', 'humansVsCpu', 'pairs'] as const) {
      for (let n = 1; n <= 4; n++) {
        const plan = planTeams(mode, humansOf(n), 0);
        const ids = plan.seats.map((s) => s.id);
        expect(ids).toEqual([...ids].sort());
        expect(new Set(ids).size).toBe(ids.length);
        if (plan.ok) expect(plan.seats.length).toBeGreaterThanOrEqual(2);
        if (plan.ok && mode !== 'ffa') expect(plan.seats).toHaveLength(4);
      }
    }
  });
  it('人間の重複は1人にまとめる', () => {
    expect(planTeams('ffa', [1, 1], 0).seats.filter((s) => !s.isBot)).toHaveLength(1);
  });
});
