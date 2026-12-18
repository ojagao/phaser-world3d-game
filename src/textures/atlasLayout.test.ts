import { describe, expect, it } from 'vitest';
import { FRAME } from '../config/assets';
import { atlasLayout, ATLAS_SIZE, EXTRUDE_GUTTER } from './atlasLayout';

const frames = atlasLayout();

describe('atlasLayout', () => {
  it('FRAME の全名前をちょうど1回ずつ含む', () => {
    const names = frames.map((f) => f.name).sort();
    expect(names).toEqual(Object.values(FRAME).sort());
  });
  it('すべて1024の内側に収まり、外周にも8px以上の余白がある', () => {
    for (const f of frames) {
      expect(f.x).toBeGreaterThanOrEqual(EXTRUDE_GUTTER);
      expect(f.y).toBeGreaterThanOrEqual(EXTRUDE_GUTTER);
      expect(f.x + f.w).toBeLessThanOrEqual(ATLAS_SIZE - EXTRUDE_GUTTER);
      expect(f.y + f.h).toBeLessThanOrEqual(ATLAS_SIZE - EXTRUDE_GUTTER);
    }
  });
  it('フレーム同士は重ならず、8px以上離れる', () => {
    for (let i = 0; i < frames.length; i++) {
      for (let j = i + 1; j < frames.length; j++) {
        const a = frames[i]!;
        const b = frames[j]!;
        const gapX = Math.max(a.x - (b.x + b.w), b.x - (a.x + a.w));
        const gapY = Math.max(a.y - (b.y + b.h), b.y - (a.y + a.h));
        expect(Math.max(gapX, gapY), `${a.name} と ${b.name}`).toBeGreaterThanOrEqual(8);
      }
    }
  });
  it('面の模様だけが surface。white は32px以上', () => {
    const surfaces = frames.filter((f) => f.kind === 'surface').map((f) => f.name).sort();
    expect(surfaces).toEqual([FRAME.pole, FRAME.rock, FRAME.washi, FRAME.white, FRAME.wood].sort());
    for (const f of frames) if (f.kind === 'sprite') expect(surfaces).not.toContain(f.name);
    const white = frames.find((f) => f.name === FRAME.white)!;
    expect(white.w).toBeGreaterThanOrEqual(32);
    expect(white.h).toBeGreaterThanOrEqual(32);
  });
  it('C-5 のサイズ表どおり', () => {
    const size = (n: string): [number, number] => { const f = frames.find((x) => x.name === n)!; return [f.w, f.h]; };
    expect(size(FRAME.reedA)).toEqual([64, 128]);
    expect(size(FRAME.pole)).toEqual([32, 256]);
    expect(size(FRAME.dRing)).toEqual([256, 256]);
    expect(size(FRAME.washi)).toEqual([256, 256]);
    expect(size(FRAME.pDrop)).toEqual([32, 32]);
  });
  it('毎回同じ配置', () => {
    expect(atlasLayout()).toEqual(frames);
  });
});
