import { describe, expect, it } from 'vitest';
import { DEFAULT_SAVE, parseSave, serializeSave } from './save';
import type { SaveData } from './saveTypes';

const custom: SaveData = {
  version: 1,
  settings: { bgmVolume: 0.2, seVolume: 1, quality: 'mid', shake: 'weak', rumble: false },
  tutorialDone: true,
  journeyStars: [3, 2, 1, 0, 0, 0],
  journeyBestNight: 3,
  dailyBest: { dateKey: '2026-12-12', score: 17 },
  totals: { matches: 5, kos: 22 },
};
const mutate = (patch: Record<string, unknown>): string => JSON.stringify({ ...custom, ...patch });

describe('save', () => {
  it('既定値', () => {
    expect(DEFAULT_SAVE.settings).toEqual({ bgmVolume: 0.6, seVolume: 0.8, quality: 'auto', shake: 'strong', rumble: true });
    expect(DEFAULT_SAVE.journeyStars).toEqual([0, 0, 0, 0, 0, 0]);
    expect(DEFAULT_SAVE.journeyBestNight).toBe(0);
    expect(DEFAULT_SAVE.dailyBest).toBeNull();
  });

  it('往復で一致する', () => {
    expect(parseSave(serializeSave(custom))).toEqual(custom);
    expect(parseSave(serializeSave(DEFAULT_SAVE))).toEqual(DEFAULT_SAVE);
  });

  it('null、空、壊れた JSON は既定値', () => {
    for (const raw of [null, '', '{', 'abc', '[]', 'null', '123', '"x"']) expect(parseSave(raw)).toEqual(DEFAULT_SAVE);
  });

  it('版違いは既定値', () => {
    expect(parseSave(mutate({ version: 2 }))).toEqual(DEFAULT_SAVE);
    expect(parseSave(mutate({ version: undefined }))).toEqual(DEFAULT_SAVE);
  });

  /** 壊れた項目だけが既定値になり、他の項目は保存した値のまま残る。 */
  const onlyReset = (patch: Record<string, unknown>, expected: Partial<SaveData>): void => {
    expect(parseSave(mutate(patch))).toEqual({ ...custom, ...expected });
  };
  const dflt = DEFAULT_SAVE.settings;

  it('範囲外の値は、その項目だけ既定値', () => {
    onlyReset({ settings: { ...custom.settings, bgmVolume: 1.5 } }, { settings: { ...custom.settings, bgmVolume: dflt.bgmVolume } });
    onlyReset({ settings: { ...custom.settings, seVolume: -0.1 } }, { settings: { ...custom.settings, seVolume: dflt.seVolume } });
    for (const journeyStars of [[4, 0, 0, 0, 0, 0], [0, 0, 0], [0, 0, 0, 0, 0, 1.5]]) onlyReset({ journeyStars }, { journeyStars: DEFAULT_SAVE.journeyStars });
    for (const journeyBestNight of [7, -1]) onlyReset({ journeyBestNight }, { journeyBestNight: 0 });
    onlyReset({ totals: { matches: -1, kos: 0 } }, { totals: DEFAULT_SAVE.totals });
    onlyReset({ dailyBest: { dateKey: '2026-12-12', score: -5 } }, { dailyBest: null });
  });

  it('型違いは、その項目だけ既定値', () => {
    onlyReset({ settings: { ...custom.settings, quality: 'ultra' } }, { settings: { ...custom.settings, quality: dflt.quality } });
    onlyReset({ settings: { ...custom.settings, shake: 1 } }, { settings: { ...custom.settings, shake: dflt.shake } });
    onlyReset({ settings: { ...custom.settings, rumble: 'yes' } }, { settings: { ...custom.settings, rumble: dflt.rumble } });
    onlyReset({ settings: null }, { settings: dflt });
    onlyReset({ tutorialDone: 'true' }, { tutorialDone: false });
    onlyReset({ journeyStars: 'abc' }, { journeyStars: DEFAULT_SAVE.journeyStars });
    onlyReset({ journeyBestNight: '3' }, { journeyBestNight: 0 });
    for (const dailyBest of [{ dateKey: 20261212, score: 1 }, { dateKey: 'today', score: 1 }, 5]) onlyReset({ dailyBest }, { dailyBest: null });
    onlyReset({ totals: null }, { totals: DEFAULT_SAVE.totals });
    onlyReset({ totals: { matches: 'a', kos: 0 } }, { totals: DEFAULT_SAVE.totals });
  });

  it('項目が欠けていても、ほかの項目は残る', () => {
    onlyReset({ totals: undefined }, { totals: DEFAULT_SAVE.totals });
  });

  it('余計なキーは捨てる', () => {
    const parsed = parseSave(mutate({ extra: 1 }));
    expect(parsed).toEqual(custom);
    expect('extra' in parsed).toBe(false);
  });

  it('dailyBest が null でも読める', () => {
    expect(parseSave(mutate({ dailyBest: null })).dailyBest).toBeNull();
  });
});
