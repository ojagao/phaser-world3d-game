import { describe, expect, it } from 'vitest';
import { BOT_JOURNEY } from '../../config/bots';
import { botContextOf, createMatch, scoreRound } from './index';
import { endedRound, makeConfig } from './matchFixtures.test';

describe('createMatch', () => {
  it('初期状態', () => {
    const m = createMatch(makeConfig());
    expect(m).toMatchObject({ roundIndex: 0, scores: [0, 0, 0, 0], teamScores: [0, 0, 0, 0], history: [], lastWhim: 'none', nextWhimOverride: null, lanternLedger: [], finished: false, winners: [] });
  });
});

describe('botContextOf', () => {
  it('ひとり旅は humanTargetMul 0.8、singleHunter true', () => {
    const ctx = botContextOf(createMatch(makeConfig({ mode: 'journey', rubberBand: false })));
    expect(ctx).toEqual({ matchScores: [0, 0, 0, 0], rubberBand: false, humanTargetMul: 0.8, singleHunter: true });
    expect(ctx.humanTargetMul).toBe(BOT_JOURNEY.humanTargetMul);
  });
  it('対戦は倍率1、singleHunter なし、ラバーバンドは設定どおり、得点を渡す', () => {
    const m = scoreRound(createMatch(makeConfig({ rubberBand: true })), endedRound([[1], [0], [2], [3]])).match;
    expect(botContextOf(m)).toEqual({ matchScores: [1, 3, 0, 0], rubberBand: true, humanTargetMul: 1, singleHunter: false });
  });
});
