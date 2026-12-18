import { describe, expect, it } from 'vitest';
import { hash2, nextFloat, nextInt, nextRange, seedRng } from './rng';

function take(seed: number, n: number): number[] {
  let s = seedRng(seed);
  const out: number[] = [];
  for (let i = 0; i < n; i++) {
    const [v, next] = nextFloat(s);
    out.push(v);
    s = next;
  }
  return out;
}

describe('rng', () => {
  it('同じ種から同じ列、違う種から違う列', () => {
    expect(take(42, 20)).toEqual(take(42, 20));
    expect(take(42, 20)).not.toEqual(take(43, 20));
  });

  it('nextFloat は 0 以上 1 未満', () => {
    for (const v of take(7, 5000)) {
      expect(v).toBeGreaterThanOrEqual(0);
      expect(v).toBeLessThan(1);
    }
  });

  it('状態は引数を書き換えず、同じ状態からは同じ値', () => {
    const s = seedRng(1);
    expect(nextFloat(s)).toEqual(nextFloat(s));
  });

  it('nextRange は [min, max) に入る', () => {
    let s = seedRng(3);
    for (let i = 0; i < 2000; i++) {
      const [v, n] = nextRange(s, -2, 5);
      expect(v).toBeGreaterThanOrEqual(-2);
      expect(v).toBeLessThan(5);
      s = n;
    }
  });

  it('nextInt の端: minIncl を含み maxExcl を含まない。全値が出る', () => {
    let s = seedRng(11);
    const seen = new Set<number>();
    for (let i = 0; i < 2000; i++) {
      const [v, n] = nextInt(s, 3, 7);
      expect(Number.isInteger(v)).toBe(true);
      seen.add(v);
      s = n;
    }
    expect([...seen].sort()).toEqual([3, 4, 5, 6]);
  });

  it('nextInt: 幅1なら常に minIncl', () => {
    const [v] = nextInt(seedRng(5), 4, 5);
    expect(v).toBe(4);
  });

  it('hash2 は決定的で 0〜1、平均が 0.5 付近', () => {
    expect(hash2(1, 2, 3)).toBe(hash2(1, 2, 3));
    expect(hash2(1, 2, 3)).not.toBe(hash2(1, 3, 2));
    expect(hash2(1, 2, 3)).not.toBe(hash2(2, 2, 3));
    let sum = 0;
    let count = 0;
    const buckets = new Array<number>(10).fill(0);
    for (let x = 0; x < 100; x++) {
      for (let y = 0; y < 100; y++) {
        const v = hash2(99, x, y);
        expect(v).toBeGreaterThanOrEqual(0);
        expect(v).toBeLessThan(1);
        sum += v;
        count++;
        buckets[Math.min(9, Math.floor(v * 10))]! += 1;
      }
    }
    expect(sum / count).toBeGreaterThan(0.47);
    expect(sum / count).toBeLessThan(0.53);
    for (const b of buckets) expect(b).toBeGreaterThan(count / 10 * 0.8);
  });
});
