import { describe, expect, it } from 'vitest';
import type { HeadTag } from '../../contracts/ui';
import { COMPACT_SIDE_X, placeCompact } from './roundIntroLayout';

const tag = (x: number, y: number, over: Partial<HeadTag> = {}): HeadTag => ({
  id: 0, label: '1P', color: 0xffffff, x, y, onScreen: true, edgeAngle: 0, ghost: false, drown01: 0, gustImmune: false, bubble: null, team: null, ...over,
});

describe('placeCompact', () => {
  it('下中央が空いていれば中央のまま', () => {
    expect(placeCompact([tag(640, 300)], 800)).toEqual({ x: 640, maxW: 800 });
    expect(placeCompact([], 800).x).toBe(640);
  });
  it('下中央にキャラがいれば、空いている側へ (左右とも空なら左)', () => {
    expect(placeCompact([tag(650, 620)], 800).x).toBe(COMPACT_SIDE_X.left);
  });
  it('左下にもキャラがいれば右下へ', () => {
    expect(placeCompact([tag(650, 620), tag(250, 600)], 800).x).toBe(COMPACT_SIDE_X.right);
  });
  it('画面外のタグは数えない', () => {
    expect(placeCompact([tag(640, 620, { onScreen: false })], 800).x).toBe(640);
  });
});
