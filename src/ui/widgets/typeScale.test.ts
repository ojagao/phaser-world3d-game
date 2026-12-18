import { describe, expect, it } from 'vitest';
import { TIER, tierSize, tierStroke } from './typeScale';

describe('文字の 3 段 (題 56〜72 / 項目 28〜34 / 補足 20〜22)', () => {
  it('既定の大きさは各段の範囲の中', () => {
    for (const t of ['title', 'item', 'note'] as const) {
      expect(tierSize(t)).toBeGreaterThanOrEqual(TIER[t].min);
      expect(tierSize(t)).toBeLessThanOrEqual(TIER[t].max);
    }
  });
  it('範囲の外は丸める。最小は 20', () => {
    expect(tierSize('title', 30)).toBe(56);
    expect(tierSize('title', 200)).toBe(72);
    expect(tierSize('item', 12)).toBe(28);
    expect(tierSize('note', 10)).toBe(20);
    expect(tierSize('note', 40)).toBe(22);
  });
  it('段は大きさの順', () => {
    expect(TIER.title.min).toBeGreaterThan(TIER.item.max);
    expect(TIER.item.min).toBeGreaterThan(TIER.note.max);
  });
  it('縁取りは大きい字ほど太く、補足でも 3 以上', () => {
    expect(tierStroke(64)).toBeGreaterThan(tierStroke(30));
    expect(tierStroke(20)).toBeGreaterThanOrEqual(3);
  });
});
