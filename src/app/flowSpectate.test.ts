import { describe, expect, it } from 'vitest';
import { FLOW_TIMING } from '../config/flow';
import { makeConfig } from '../sim/match/matchFixtures.test';
import { advance, chooseMode, endRound, ofType, pressAll, send, start, toModeSelect, toPlaying, type Run } from './flowFixtures.test';

function versusPlaying(): Run {
  const r = send(start().state, { type: 'quickStart', config: makeConfig({ goal: 99 }), bindings: ['kb1', null, null, null] });
  return toPlaying({ state: r.state, effects: r.effects });
}

function journeyPlaying(): Run {
  return toPlaying(pressAll(chooseMode(toModeSelect(), 1), [['kb1', 'dash']]));
}

describe('humansOut: 対戦・今日の島', () => {
  it('すぐ timeScale: spectateSpeed を出し、spectate を作る', () => {
    const r = send(versusPlaying().state, { type: 'humansOut' });
    expect(r.state.spectate).toEqual({ since: 0, fastForwarded: false });
    expect(ofType(r.effects, 'timeScale')).toEqual([{ type: 'timeScale', scale: FLOW_TIMING.spectateSpeed }]);
    expect(ofType(r.effects, 'fastForward')).toHaveLength(0);
  });

  it('spectate.since が実時間で進み、自動の早送りはしない', () => {
    const out = send(versusPlaying().state, { type: 'humansOut' }).state;
    const later = advance(out, 10);
    expect(later.state.spectate?.since).toBeCloseTo(10, 5);
    expect(ofType(later.effects, 'fastForward')).toHaveLength(0);
  });

  it('skipRound で fastForward を1回だけ出す', () => {
    const out = send(versusPlaying().state, { type: 'humansOut' }).state;
    const skip = send(out, { type: 'skipRound' });
    expect(ofType(skip.effects, 'fastForward')).toHaveLength(1);
    expect(skip.state.spectate?.fastForwarded).toBe(true);
    expect(ofType(send(skip.state, { type: 'skipRound' }).effects, 'fastForward')).toHaveLength(0);
  });

  it('spectate が無いときの skipRound は無視。humansOut の二重送信も無害', () => {
    const p = versusPlaying().state;
    expect(send(p, { type: 'skipRound' }).state).toBe(p);
    const out = send(p, { type: 'humansOut' }).state;
    expect(send(out, { type: 'humansOut' })).toEqual({ state: out, effects: [] });
  });

  it('roundEnded で timeScale 1 に戻り、spectate が null になる', () => {
    const out = send(versusPlaying().state, { type: 'humansOut' }).state;
    const e = endRound(out, [[1], [2], [3], [0]]);
    expect(e.state.spectate).toBeNull();
    expect(ofType(e.effects, 'timeScale')).toEqual([{ type: 'timeScale', scale: 1 }]);
  });
});

describe('humansOut: ひとり旅', () => {
  it('timeScale は出さず、journeyOutDelay 秒たったら fastForward を1回だけ出す', () => {
    const out = send(journeyPlaying().state, { type: 'humansOut' });
    expect(ofType(out.effects, 'timeScale')).toHaveLength(0);
    const early = advance(out, FLOW_TIMING.journeyOutDelay - 0.2);
    expect(ofType(early.effects, 'fastForward')).toHaveLength(0);
    const late = advance(early, 0.4);
    expect(ofType(late.effects, 'fastForward')).toHaveLength(1);
    expect(late.state.spectate?.fastForwarded).toBe(true);
    expect(ofType(advance(late, 5).effects, 'fastForward')).toHaveLength(0);
  });

  it('ひとり旅では skipRound は使わない', () => {
    const out = send(journeyPlaying().state, { type: 'humansOut' }).state;
    expect(send(out, { type: 'skipRound' }).state).toBe(out);
  });
});
