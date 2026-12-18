import { describe, expect, it } from 'vitest';
import type { PlayerId } from '../../sim/types';
import { lanternPlacement, lanternSlots } from './lanternLayout';

const ledger = (n: number): readonly PlayerId[] => Array.from({ length: n }, (_, i) => (i % 4) as PlayerId);

describe('lanternSlots', () => {
  it('長さ 0 は空', () => {
    expect(lanternSlots([], 72, 24)).toEqual([]);
  });

  it('長さ 30 は全部、新しい 24 個だけ lit', () => {
    const slots = lanternSlots(ledger(30), 72, 24);
    expect(slots).toHaveLength(30);
    expect(slots.filter((s) => s.lit)).toHaveLength(24);
    expect(slots.slice(0, 6).every((s) => !s.lit)).toBe(true);
    expect(slots.slice(6).every((s) => s.lit)).toBe(true);
  });

  it('長さ 72 は全部。長さ 10 は全部が lit', () => {
    expect(lanternSlots(ledger(72), 72, 24)).toHaveLength(72);
    expect(lanternSlots(ledger(10), 72, 24).every((s) => s.lit)).toBe(true);
  });

  it('長さ 100 は末尾 72 個 (ledgerIndex 28〜99)、lit は新しい 24 個 (76〜99)', () => {
    const slots = lanternSlots(ledger(100), 72, 24);
    expect(slots).toHaveLength(72);
    expect(slots[0]?.ledgerIndex).toBe(28);
    expect(slots[71]?.ledgerIndex).toBe(99);
    const lit = slots.filter((s) => s.lit).map((s) => s.ledgerIndex);
    expect(lit).toHaveLength(24);
    expect(Math.min(...lit)).toBe(76);
  });

  it('持ち主は台帳のとおり', () => {
    const l: readonly PlayerId[] = [2, 0, 3, 3, 1];
    expect(lanternSlots(l, 72, 24).map((s) => s.owner)).toEqual(l);
  });

  it('同じ台帳なら同じ結果。台帳が伸びても既存の灯籠は動かない', () => {
    const a = lanternSlots(ledger(40), 72, 24);
    expect(lanternSlots(ledger(40), 72, 24)).toEqual(a);
    const b = lanternSlots(ledger(41), 72, 24);
    for (const s of a) {
      const same = b.find((t) => t.ledgerIndex === s.ledgerIndex);
      expect(same?.radius).toBe(s.radius);
      expect(same?.angle0).toBe(s.angle0);
      expect(same?.speed).toBe(s.speed);
    }
  });

  it('半径は 25〜31u、速さは毎秒 0.01〜0.03 rad', () => {
    for (const s of lanternSlots(ledger(72), 72, 24)) {
      expect(s.radius).toBeGreaterThanOrEqual(25);
      expect(s.radius).toBeLessThanOrEqual(31);
      expect(s.speed).toBeGreaterThanOrEqual(0.01);
      expect(s.speed).toBeLessThanOrEqual(0.03);
    }
  });
});

describe('lanternPlacement', () => {
  const slot = lanternSlots(ledger(5), 72, 24)[3]!;

  it('流れ終わった灯籠は輪の上を回る', () => {
    const p0 = lanternPlacement(slot, 0, 99);
    expect(Math.hypot(p0.x, p0.z)).toBeCloseTo(slot.radius, 9);
    expect(p0.flow01).toBe(1);
    const p1 = lanternPlacement(slot, 10, 99);
    expect(Math.atan2(p1.z, p1.x) - Math.atan2(p0.z, p0.x)).toBeCloseTo(slot.speed * 10, 6);
  });

  it('流れ出しは岸 (内側) から始まり、1.5 秒で輪に着く', () => {
    const start = lanternPlacement(slot, 5, 0);
    const mid = lanternPlacement(slot, 5, 0.75);
    const end = lanternPlacement(slot, 5, 1.5);
    const r = (p: { x: number; z: number }): number => Math.hypot(p.x, p.z);
    expect(r(start)).toBeLessThan(22);
    expect(r(mid)).toBeGreaterThan(r(start));
    expect(r(mid)).toBeLessThan(r(end));
    expect(r(end)).toBeCloseTo(slot.radius, 6);
    expect(start.flow01).toBe(0);
  });
});
