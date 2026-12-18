import { describe, expect, it } from 'vitest';
import { EMPTY_LANTERN_FEED, stepLanternFeed, type LanternFeed } from './lanternFeed';

const F = 1 / 60;

function run(feed: LanternFeed, ledger: number, releasing: boolean, seconds: number) {
  let f = feed;
  let released = 0;
  for (let i = 0; i < Math.round(seconds * 60); i++) {
    const r = stepLanternFeed(f, ledger, releasing, false, F, 0.25);
    f = r.feed;
    released += r.released;
  }
  return { feed: f, released };
}

describe('lanternFeed', () => {
  it('発表中は0.25秒ごとに1個', () => {
    expect(run(EMPTY_LANTERN_FEED, 10, true, 1).released).toBe(4);
    expect(run(EMPTY_LANTERN_FEED, 10, true, 1).feed.shown).toBe(4);
  });
  it('1フレームに流すのは最大1個 (長いフレームでも)', () => {
    const r = stepLanternFeed(EMPTY_LANTERN_FEED, 10, true, false, 2, 0.25);
    expect(r.released).toBe(1);
  });
  it('台帳を超えては流さない', () => {
    const r = run(EMPTY_LANTERN_FEED, 2, true, 3);
    expect(r.feed.shown).toBe(2);
    expect(r.released).toBe(2);
  });
  it('発表の外では進まない', () => {
    const r = run({ shown: 3, timer: 0.2 }, 10, false, 2);
    expect(r.feed.shown).toBe(3);
    expect(r.released).toBe(0);
  });
  it('flushAll で残りが一度に出る (released は0)', () => {
    const r = stepLanternFeed({ shown: 1, timer: 0.1 }, 7, false, true, F, 0.25);
    expect(r.feed).toEqual({ shown: 7, timer: 0 });
    expect(r.released).toBe(0);
  });
  it('台帳が短くなると shown も短くなる', () => {
    const r = stepLanternFeed({ shown: 8, timer: 0 }, 0, false, false, F, 0.25);
    expect(r.feed.shown).toBe(0);
  });
});
