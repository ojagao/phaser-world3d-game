import { describe, expect, it } from 'vitest';
import { LIMITS, allowVoice, emptyLimiter, type LimiterState } from './limiter';

describe('allowVoice', () => {
  it('最初の発音は許可', () => {
    const r = allowVoice(emptyLimiter(), 'hit', 1, 0.2);
    expect(r.allow).toBe(true);
    expect(r.steal).toBeNull();
    expect(r.state.active).toHaveLength(1);
  });
  it('30ms 以内の同 ID は拒否し、状態は変わらない', () => {
    const a = allowVoice(emptyLimiter(), 'hit', 1, 0.5).state;
    const r = allowVoice(a, 'hit', 1.02, 0.5);
    expect(r.allow).toBe(false);
    expect(r.state).toBe(a);
  });
  it('30ms 以上あけば許可。別 ID は重ねてよい', () => {
    const a = allowVoice(emptyLimiter(), 'hit', 1, 0.5).state;
    expect(allowVoice(a, 'hit', 1.031, 0.5).allow).toBe(true);
    expect(allowVoice(a, 'dash', 1.001, 0.5).allow).toBe(true);
  });
  it('終わった発音は数えない', () => {
    const a = allowVoice(emptyLimiter(), 'hit', 1, 0.1).state;
    const r = allowVoice(a, 'dash', 2, 0.1);
    expect(r.state.active.map((v) => v.id)).toEqual(['dash']);
  });
  it('同 ID が上限に達したら最も古いものを奪う', () => {
    let s: LimiterState = emptyLimiter();
    for (let i = 0; i < LIMITS.perId; i++) s = allowVoice(s, 'hit', 1 + i * 0.05, 10).state;
    const r = allowVoice(s, 'hit', 2, 10);
    expect(r.allow).toBe(true);
    expect(r.steal).toBe(1 + 10); // 最古の endsAt
    expect(r.stealId).toBe('hit');
    expect(r.state.active.filter((v) => v.id === 'hit')).toHaveLength(LIMITS.perId);
  });
  it('全体が上限に達したら最も古い (endsAt が最小) ものを奪う', () => {
    let s: LimiterState = emptyLimiter();
    for (let i = 0; i < LIMITS.total; i++) s = allowVoice(s, `id${i}`, 1 + i * 0.001, 5 + i).state;
    const r = allowVoice(s, 'extra', 2, 5);
    expect(r.allow).toBe(true);
    expect(r.steal).toBe(1 + 5);
    expect(r.stealId).toBe('id0');
    expect(r.state.active).toHaveLength(LIMITS.total);
  });
  it('元の状態を書き換えない', () => {
    const s = emptyLimiter();
    allowVoice(s, 'hit', 1, 1);
    expect(s.active).toHaveLength(0);
    expect(Object.keys(s.lastAt)).toHaveLength(0);
  });
});
