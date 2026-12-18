import { describe, expect, it } from 'vitest';
import { FLOW_TIMING } from '../config/flow';
import { makeConfig } from '../sim/match/matchFixtures.test';
import type { MatchConfig } from '../sim/types';
import {
  advance, advanceUntil, advanceUntilRaw, settle, chooseMode, endRound, ofType, press, pressAll, send, start, toModeSelect, toPlaying, toRoundIntro,
  DATE_KEY, type Run,
} from './flowFixtures.test';
import { flowReduce } from './flow';
import { resultOptions } from './flowMatch';
import type { DeviceId, FlowState } from './flowTypes';
import { DEFAULT_SAVE } from './save';

/** 連打の抑止 (0.4 秒) を越えるよう、押下の間に時間をあけて続けて押す。 */
function pressSpaced(run: Run | FlowState, presses: readonly (readonly [DeviceId, Parameters<typeof press>[2]])[]): Run {
  let state: FlowState = 'screen' in run ? run : run.state;
  const effects: Run['effects'][number][] = [];
  for (const [device, button] of presses) {
    const r = press(advance(state, 0.45).state, device, button);
    state = r.state;
    effects.push(...r.effects);
  }
  return { state, effects };
}

const ONE_FIRST: readonly (readonly (0 | 1 | 2 | 3)[])[] = [[0], [1], [2], [3]];

function quick(config: MatchConfig, bindings: readonly (DeviceId | null)[] = ['kb1', null, null, null], save = DEFAULT_SAVE, fastIntro = false): Run {
  const s = start(save, { fastIntro });
  const r = send(s.state, { type: 'quickStart', config, bindings });
  return { state: r.state, effects: r.effects };
}

function playingOf(config: MatchConfig, save = DEFAULT_SAVE): Run {
  return toPlaying(quick(config, ['kb1', null, null, null], save));
}

describe('roundIntro', () => {
  it('introCountdown が null → 3 → 2 → 1 → (playing で) 0 → null と進み、beginFight はちょうど1回', () => {
    const r0 = toRoundIntro(['kb1']);
    expect(r0.state.screen).toBe('roundIntro');
    let state: FlowState = r0.state;
    const seen: (number | null)[] = [state.introCountdown];
    const effects = [];
    for (let i = 0; i < 400 && (state.screen === 'roundIntro' || state.screenT < 1.5); i++) {
      const r = flowReduce(state, { type: 'tick', dt: 0.05 });
      state = r.state;
      effects.push(...r.effects);
      if (seen[seen.length - 1] !== state.introCountdown) seen.push(state.introCountdown);
    }
    expect(seen).toEqual([null, 3, 2, 1, 0, null]);
    expect(ofType(effects, 'beginFight')).toHaveLength(1);
    expect(ofType(effects, 'sfx').filter((e) => e.id === 'countdown')).toHaveLength(3);
    expect(ofType(effects, 'sfx').filter((e) => e.id === 'go')).toHaveLength(1);
    expect(ofType(effects, 'camera').at(-1)).toMatchObject({ mode: 'play', duration: 0 });
    expect(state.screen).toBe('playing');
  });

  it('スイープの間はカウントダウンせず、スイープ後に 3 になる', () => {
    const r = toRoundIntro(['kb1']);
    expect(advance(r, FLOW_TIMING.introSweep - 0.2).state.introCountdown).toBeNull();
    expect(advance(r, FLOW_TIMING.introSweep + 0.2).state.introCountdown).toBe(3);
  });

  it('大きな dt でも beginFight は1回だけ', () => {
    const r = toRoundIntro(['kb1']);
    const big = send(r.state, { type: 'tick', dt: 30 });
    expect(big.state.screen).toBe('playing');
    expect(ofType(big.effects, 'beginFight')).toHaveLength(1);
  });

  it('fastIntro では 0.5 秒で beginFight。カウントダウンは省く。camera の duration は fastIntroTotal', () => {
    const r = toRoundIntro(['kb1'], 'versus', undefined, { fastIntro: true });
    expect(r.state.fastIntro).toBe(true);
    expect(advance(r, 0.4).state.screen).toBe('roundIntro');
    const end = advance(r, 0.6);
    expect(end.state.screen).toBe('playing');
    expect(ofType(end.effects, 'beginFight')).toHaveLength(1);
    expect(ofType(end.effects, 'sfx').filter((e) => e.id === 'countdown')).toHaveLength(0);
    expect(end.state.introCountdown).toBeNull();
    const q = quick(makeConfig({ goal: 3 }), ['kb1', null, null, null], DEFAULT_SAVE, true);
    expect(ofType(q.effects, 'camera')[0]).toMatchObject({ mode: 'intro', duration: FLOW_TIMING.fastIntroTotal });
  });

  it('roundIntro の入り方: startRound、intro カメラ (duration = introSweep)、battle 音楽、soloKeyboard', () => {
    const q = quick(makeConfig({ goal: 3 }));
    expect(q.effects.map((e) => e.type)).toEqual(['startRound', 'camera', 'music', 'soloKeyboard']);
    expect(ofType(q.effects, 'camera')[0]).toMatchObject({ mode: 'intro', duration: FLOW_TIMING.introSweep, focusIds: [] });
    expect(ofType(q.effects, 'startRound')[0]?.config.roundIndex).toBe(0);
    expect(ofType(q.effects, 'soloKeyboard')[0]).toMatchObject({ device: 'kb1', actions: true });
  });

  it('roundIntro 中の押下では何も起きない', () => {
    const r = toRoundIntro(['kb1']);
    expect(press(r.state, 'kb1', 'dash').state).toBe(r.state);
    expect(press(r.state, 'kb1', 'pause').state).toBe(r.state);
  });
});

describe('roundEnded → roundEnd → scoreboard → 次ラウンド / result', () => {
  it('roundEnded で scoreRound し、roundEnd へ。camera finish (duration = roundEnd)、花火、timeScale 1', () => {
    const p = playingOf(makeConfig({ goal: 10 }));
    const r = endRound(p, ONE_FIRST);
    expect(r.state.screen).toBe('roundEnd');
    expect(r.state.summary?.ranking[0]).toEqual([0]);
    expect(r.state.match?.scores[0]).toBeGreaterThanOrEqual(3);
    expect(ofType(r.effects, 'camera')[0]).toMatchObject({ mode: 'finish', focusIds: [0], duration: FLOW_TIMING.roundEnd });
    expect(ofType(r.effects, 'fireworks')[0]?.ids).toEqual([0]);
    expect(ofType(r.effects, 'timeScale')[0]?.scale).toBe(1);
  });

  it('roundEnd は roundEnd 秒、scoreboard は scoreboard 秒。長さが FLOW_TIMING と一致する', () => {
    const p = playingOf(makeConfig({ goal: 10 }));
    const e = endRound(p, ONE_FIRST);
    expect(advance(e, FLOW_TIMING.roundEnd - 0.1).state.screen).toBe('roundEnd');
    const sb = advance(e, FLOW_TIMING.roundEnd + 0.05);
    expect(sb.state.screen).toBe('scoreboard');
    expect(ofType(sb.effects, 'camera').at(-1)).toMatchObject({ mode: 'scoreboard', duration: 0 });
    expect(advance(sb, FLOW_TIMING.scoreboard - 0.2).state.screen).toBe('scoreboard');
    const next = advance(sb, FLOW_TIMING.scoreboard + 0.05);
    expect(next.state.screen).toBe('roundIntro');
    expect(next.state.roundConfig?.roundIndex).toBe(1);
    expect(ofType(next.effects, 'startRound')).toHaveLength(1);
    expect(ofType(next.effects, 'camera').at(-1)).toMatchObject({ mode: 'intro', duration: FLOW_TIMING.introSweep });
  });

  it('スコア発表は dash (confirm) で送れる', () => {
    const p = playingOf(makeConfig({ goal: 10 }));
    const sb = advanceUntil(endRound(p, ONE_FIRST), 'scoreboard');
    expect(press(sb.state, 'pad3', 'dash').state.screen).toBe('roundIntro');
    expect(press(sb.state, 'kb1', 'confirm').state.screen).toBe('roundIntro');
    expect(press(sb.state, 'kb1', 'up').state.screen).toBe('scoreboard');
  });

  it('目標点に届くと scoreboard の後に result。dawn、result 音楽、matchWin、save を出す', () => {
    const p = playingOf(makeConfig({ goal: 3 }));
    const sb = advanceUntil(endRound(p, ONE_FIRST), 'scoreboard');
    expect(sb.state.match?.finished).toBe(true);
    const res = press(sb.state, 'kb1', 'dash');
    expect(res.state.screen).toBe('result');
    expect(ofType(res.effects, 'camera')[0]).toMatchObject({ mode: 'dawn', duration: 0 });
    expect(ofType(res.effects, 'dawn')[0]?.on).toBe(true);
    expect(ofType(res.effects, 'music')[0]?.mode).toBe('result');
    expect(ofType(res.effects, 'sfx').some((e) => e.id === 'matchWin')).toBe(true);
    expect(ofType(res.effects, 'save')[0]?.data.totals.matches).toBe(1);
    expect(res.state.awards).toBeDefined();
    expect(res.state.save.totals.matches).toBe(1);
  });

  it('総計: 人間の KO 数が totals.kos に積まれる', () => {
    const p = playingOf(makeConfig({ goal: 3 }));
    const sb = advanceUntil(endRound(p, ONE_FIRST, { stats: { 0: { kos: 2 }, 1: { kos: 5 } } }), 'scoreboard');
    expect(press(sb.state, 'kb1', 'dash').state.save.totals).toEqual({ matches: 1, kos: 2 });
  });

  it('result の選択肢: もう一度 / ロビーへ / タイトルへ', () => {
    const p = playingOf(makeConfig({ goal: 3 }));
    const res = settle(press(advanceUntil(endRound(p, ONE_FIRST), 'scoreboard').state, 'kb1', 'dash')).state;
    expect(resultOptions(res)).toEqual(['again', 'lobby', 'title']);
    expect(press(res, 'kb1', 'down').state.cursor).toBe(1);
    expect(press(res, 'kb1', 'up').state.cursor).toBe(2);
    const again = press(res, 'kb1', 'dash');
    expect(again.state).toMatchObject({ screen: 'roundIntro' });
    expect(again.state.match?.scores).toEqual([0, 0, 0, 0]);
    expect(ofType(again.effects, 'dawn')[0]?.on).toBe(false);
    expect(ofType(again.effects, 'startRound')).toHaveLength(1);
    const lobby = pressSpaced(res, [['kb1', 'down'], ['kb1', 'dash']]);
    expect(lobby.state).toMatchObject({ screen: 'lobby', match: null });
    expect(ofType(lobby.effects, 'stopSession')).toHaveLength(1);
    expect(ofType(lobby.effects, 'dawn')[0]?.on).toBe(false);
    const title = pressSpaced(res, [['kb1', 'up'], ['kb1', 'dash']]);
    expect(title.state.screen).toBe('title');
    expect(ofType(title.effects, 'startAttract')).toHaveLength(1);
    expect(press(res, 'kb1', 'burst').state.screen).toBe('lobby');
    expect(press(res, 'kb1', 'pause').state.screen).toBe('lobby');
  });

  it('もう一度 (対戦) は別の種で始まる。今日の島は同じ種', () => {
    const versus = playingOf(makeConfig({ goal: 3, baseSeed: 77 }));
    const vres = settle(press(advanceUntil(endRound(versus, ONE_FIRST), 'scoreboard').state, 'kb1', 'dash')).state;
    expect(press(vres, 'kb1', 'dash').state.match?.config.baseSeed).not.toBe(77);
    const daily = toPlaying(quick(makeConfig({ mode: 'daily', goal: 3, fixedRounds: 1, baseSeed: 88 })));
    const dres = settle(press(advanceUntil(endRound(daily, ONE_FIRST), 'scoreboard').state, 'kb1', 'dash')).state;
    expect(press(dres, 'kb1', 'dash').state.match?.config.baseSeed).toBe(88);
  });

  it('quickStart: whimOverride と fixedRounds がそのまま使われる', () => {
    const cfg = makeConfig({ whimOverride: 'meteor', fixedRounds: 2, goal: 99 });
    const q = quick(cfg);
    expect(q.state.roundConfig?.whim).toBe('meteor');
    const p = toPlaying(q);
    const sb = advanceUntil(endRound(p, ONE_FIRST), 'scoreboard');
    const second = press(sb.state, 'kb1', 'dash');
    expect(second.state).toMatchObject({ screen: 'roundIntro' });
    expect(second.state.roundConfig?.whim).toBe('meteor');
    const p2 = toPlaying(second);
    const sb2 = advanceUntil(endRound(p2, ONE_FIRST), 'scoreboard');
    expect(sb2.state.match?.finished).toBe(true);
    expect(press(sb2.state, 'kb1', 'dash').state.screen).toBe('result');
  });

  it('debugSetWhim の後の次ラウンドの roundConfig.whim が固定される (次の1回だけ)', () => {
    const p = playingOf(makeConfig({ goal: 99 }));
    const sb = advanceUntil(endRound(p, ONE_FIRST), 'scoreboard');
    const set = send(sb.state, { type: 'debugSetWhim', whim: 'fog' });
    const next = press(set.state, 'kb1', 'dash');
    expect(next.state.roundConfig?.whim).toBe('fog');
    const p2 = toPlaying(next);
    const sb2 = advanceUntil(endRound(p2, ONE_FIRST), 'scoreboard');
    expect(press(sb2.state, 'kb1', 'dash').state.roundConfig?.whim).not.toBe('fog');
  });

  it('match が無いときの roundEnded / debugSetWhim は無視', () => {
    const s = start().state;
    expect(send(s, { type: 'debugSetWhim', whim: 'fog' }).state).toBe(s);
  });
});

describe('soloKeyboard (試合中)', () => {
  it('人間のキーボードが1台ならそのデバイス、2台以上かパッドだけなら null。actions は true', () => {
    const one = quick(makeConfig(), ['kb3', null, null, null]);
    expect(ofType(one.effects, 'soloKeyboard')[0]).toMatchObject({ device: 'kb3', actions: true });
    const two = quick(makeConfig(), ['kb1', 'kb2', null, null]);
    expect(ofType(two.effects, 'soloKeyboard')[0]).toMatchObject({ device: null, actions: true });
    const mixed = quick(makeConfig(), ['kb2', 'pad0', null, null]);
    expect(ofType(mixed.effects, 'soloKeyboard')[0]).toMatchObject({ device: 'kb2', actions: true });
    const pad = quick(makeConfig(), ['pad0', null, null, null]);
    expect(ofType(pad.effects, 'soloKeyboard')[0]).toMatchObject({ device: null, actions: true });
  });
});

describe('ひとり旅', () => {
  const startJourney = (save = DEFAULT_SAVE, device: DeviceId = 'kb1'): Run => {
    const map = chooseMode(toModeSelect(start(save)), 1);
    return pressAll(map, [[device, 'dash']]);
  };

  it('地図で決定したデバイスが 1P。JourneyRun は lives 3。第1夜の設定は A-4 の表どおり', () => {
    const r = startJourney(DEFAULT_SAVE, 'pad1');
    expect(r.state.screen).toBe('roundIntro');
    expect(r.state.mode).toBe('journey');
    expect(r.state.bindings).toEqual(['pad1', null, null, null]);
    expect(r.state.journey).toEqual({ night: 1, lives: 3, lastStars: null, cleared: false });
    expect(r.state.roundConfig).toMatchObject({ islandKind: 'twin', whim: 'none', tideInterval: 16, botGustInterval: 4 });
    expect(r.state.roundConfig?.participants).toHaveLength(4);
    expect(r.state.match?.config.fixedRounds).toBe(1);
  });

  it('勝ち: scoreboard を出さずに result へ。星と journeyBestNight を保存。選択肢は 次の夜へ / 地図へ / タイトルへ', () => {
    const p = toPlaying(startJourney());
    const e = endRound(p, ONE_FIRST, { stats: { 0: { kos: 2, waterEntries: 0 } } });
    expect(e.state.screen).toBe('roundEnd');
    expect(ofType(e.effects, 'camera')[0]).toMatchObject({ mode: 'finish', duration: FLOW_TIMING.roundEnd });
    const res = advance(e, FLOW_TIMING.roundEnd + 0.05);
    expect(res.state.screen).toBe('result');
    expect(res.state.journey).toMatchObject({ lives: 3, lastStars: 3, cleared: true });
    expect(res.state.save.journeyBestNight).toBe(1);
    expect(res.state.save.journeyStars[0]).toBe(3);
    expect(ofType(res.effects, 'save').at(-1)?.data.journeyBestNight).toBe(1);
    expect(resultOptions(res.state)).toEqual(['nextNight', 'map', 'title']);
  });

  it('保存する星は夜ごとの最高値を超えたときだけ更新する', () => {
    const save = { ...DEFAULT_SAVE, journeyBestNight: 1, journeyStars: [3, 0, 0, 0, 0, 0] };
    const map = chooseMode(toModeSelect(start(save)), 1);
    const p = toPlaying(pressAll(map, [['kb1', 'left'], ['kb1', 'dash']]));
    expect(p.state.journey?.night).toBe(1);
    const e = endRound(p, ONE_FIRST, { stats: { 0: { kos: 0, waterEntries: 2 } } });
    const res = advance(e, FLOW_TIMING.roundEnd + 0.05);
    expect(res.state.journey?.lastStars).toBe(1);
    expect(res.state.save.journeyStars[0]).toBe(3);
  });

  it('第1〜2夜は2位でも勝ち。第3夜からは1位だけ', () => {
    const second: readonly (readonly (0 | 1 | 2 | 3)[])[] = [[1], [0], [2], [3]];
    const win = advance(endRound(toPlaying(startJourney()), second), 3);
    expect(win.state.journey?.cleared).toBe(true);
    const night3 = startJourney({ ...DEFAULT_SAVE, journeyBestNight: 2 });
    expect(night3.state.journey?.night).toBe(3);
    const lost = advance(endRound(toPlaying(night3), second), 3);
    expect(lost.state.journey?.cleared).toBe(false);
  });

  it('負け: roundEndLost 秒で result。残機が1減る。選択肢は もう一度 / 地図へ / タイトルへ。星と最高夜は変わらない', () => {
    const lostOrder: readonly (readonly (0 | 1 | 2 | 3)[])[] = [[1], [2], [3], [0]];
    const e = endRound(toPlaying(startJourney()), lostOrder);
    expect(ofType(e.effects, 'camera')[0]).toMatchObject({ mode: 'finish', duration: FLOW_TIMING.roundEndLost });
    expect(advance(e, FLOW_TIMING.roundEndLost - 0.1).state.screen).toBe('roundEnd');
    const entered = advance(e, FLOW_TIMING.roundEndLost + 0.1);
    const res = settle(entered);
    expect(res.state.screen).toBe('result');
    expect(res.state.journey).toMatchObject({ lives: 2, lastStars: 0, cleared: false });
    expect(res.state.save.journeyBestNight).toBe(0);
    expect(ofType(res.effects, 'sfx').some((x) => x.id === 'matchWin')).toBe(false);
    // ひとり旅の負けは、ラウンド決着もマッチ決着も roundLose (無音にしない)
    expect(ofType(e.effects, 'sfx').map((x) => x.id)).toContain('roundLose');
    expect(ofType(e.effects, 'sfx').map((x) => x.id)).not.toContain('roundWin');
    // 結果画面では roundLose をもう一度鳴らさず、専用の matchLose にする (roundLose は敗退の 1 回だけ)
    expect(ofType(entered.effects, 'sfx').map((x) => x.id)).toContain('matchLose');
    expect(ofType(entered.effects, 'sfx').map((x) => x.id)).not.toContain('roundLose');
    expect([...e.effects, ...entered.effects].filter((x) => x.type === 'sfx' && x.id === 'roundLose')).toHaveLength(1);
    expect(resultOptions(res.state)).toEqual(['again', 'map', 'title']);
    const again = press(res.state, 'kb1', 'dash');
    expect(again.state).toMatchObject({ screen: 'roundIntro' });
    expect(again.state.journey).toMatchObject({ night: 1, lives: 2 });
    expect(again.state.match?.config.baseSeed).toBe(res.state.match?.config.baseSeed);
  });

  it('残機0: もう一度は無く、地図へ戻れる (その夜のカーソルのまま)', () => {
    const lostOrder: readonly (readonly (0 | 1 | 2 | 3)[])[] = [[1], [2], [3], [0]];
    let state = startJourney().state;
    for (let i = 0; i < 3; i++) {
      state = advance(endRound(toPlaying({ state, effects: [] }), lostOrder), 3).state;
      expect(state.screen).toBe('result');
      if (i < 2) state = press(state, 'kb1', 'dash').state;
    }
    expect(state.journey?.lives).toBe(0);
    expect(resultOptions(state)).toEqual(['map', 'title']);
    const map = press(state, 'kb1', 'dash');
    expect(map.state).toMatchObject({ screen: 'journeyMap', cursor: 0, match: null, journey: null });
    expect(ofType(map.effects, 'stopSession')).toHaveLength(1);
    const again = chooseMode(toModeSelect(start()), 1);
    expect(pressAll(again, [['kb1', 'dash']]).state.journey?.lives).toBe(3);
  });

  it('次の夜へ: 夜 +1、残機 3。地図へ: 次の夜にカーソルが移る。第6夜の勝ちでは次の夜が無い', () => {
    const win = settle(advance(endRound(toPlaying(startJourney()), ONE_FIRST), 3));
    const next = press(win.state, 'kb1', 'dash');
    expect(next.state.journey).toEqual({ night: 2, lives: 3, lastStars: null, cleared: false });
    expect(next.state.roundConfig).toMatchObject({ islandKind: 'crescent', whim: 'fog' });
    const map = pressSpaced(win, [['kb1', 'down'], ['kb1', 'dash']]);
    expect(map.state).toMatchObject({ screen: 'journeyMap', cursor: 1 });
    const six = startJourney({ ...DEFAULT_SAVE, journeyBestNight: 5 });
    expect(six.state.journey?.night).toBe(6);
    const done = settle(advance(endRound(toPlaying(six), ONE_FIRST), 3));
    expect(resultOptions(done.state)).toEqual(['map', 'title']);
    expect(done.state.save.journeyBestNight).toBe(6);
    const back = press(done.state, 'kb1', 'dash');
    expect(back.state).toMatchObject({ screen: 'journeyMap', cursor: 5 });
  });

  it('結果で戻る (Escape / burst) は地図へ', () => {
    const win = settle(advance(endRound(toPlaying(startJourney()), ONE_FIRST), 3));
    expect(press(win.state, 'kb1', 'pause').state.screen).toBe('journeyMap');
  });
});

describe('scoreboard / result の入力ロック', () => {
  const toScoreboard = (): Run => advanceUntilRaw(endRound(playingOf(makeConfig({ goal: 10 })), ONE_FIRST), 'scoreboard');
  const toResult = (): Run => advanceUntilRaw(press(advanceUntil(endRound(playingOf(makeConfig({ goal: 3 })), ONE_FIRST), 'scoreboard'), 'kb1', 'dash'), 'result');

  it('scoreboard に入って 0.5 秒の select は無視、0.8 秒以降は進む', () => {
    const sb = toScoreboard();
    expect(sb.state.screenT).toBeLessThan(FLOW_TIMING.scoreboardInputLock);
    const early = advance(sb, 0.5);
    expect(early.state.screen).toBe('scoreboard');
    expect(press(early.state, 'kb1', 'dash').state.screen).toBe('scoreboard');
    const late = advance(sb, FLOW_TIMING.scoreboardInputLock + 0.05);
    expect(press(late.state, 'kb1', 'dash').state.screen).toBe('roundIntro');
  });

  it('result に入って 1.0 秒の select / back / 上下は無視、1.2 秒以降は効く', () => {
    const res = toResult();
    expect(res.state.screen).toBe('result');
    const early = advance(res, 1.0);
    for (const button of ['dash', 'burst', 'pause', 'up', 'down'] as const) expect(press(early.state, 'kb1', button).state).toMatchObject({ screen: 'result', cursor: early.state.cursor });
    const late = advance(res, FLOW_TIMING.resultInputLock + 0.05);
    expect(press(late.state, 'kb1', 'down').state.cursor).toBe(1);
    expect(press(late.state, 'kb1', 'dash').state.screen).toBe('roundIntro');
  });
});

describe('scoreboard / result: 連打の続きを拾わない', () => {
  const toScoreboard = (): Run => advanceUntilRaw(endRound(playingOf(makeConfig({ goal: 10 })), ONE_FIRST), 'scoreboard');
  const toResult = (): Run => advanceUntilRaw(press(advanceUntil(endRound(playingOf(makeConfig({ goal: 3 })), ONE_FIRST), 'scoreboard'), 'kb1', 'dash'), 'result');

  /** 0.1 秒おきに dash を押し続ける。 */
  function mash(run: Run, seconds: number): FlowState {
    let state = run.state;
    for (let t = 0; t < seconds; t += 0.1) state = advance(press(state, 'kb1', 'dash').state, 0.1).state;
    return state;
  }

  it('scoreboard: 0.1 秒おきの連打を続けている間は進まない', () => {
    const state = mash(toScoreboard(), FLOW_TIMING.scoreboardInputLock + 2);
    expect(state.screenT).toBeGreaterThan(FLOW_TIMING.scoreboardInputLock + 1);
    expect(state.screen).toBe('scoreboard');
  });

  it('scoreboard: 0.4 秒あけた押下で進む。一度も押していなければ受付待ちの直後に進む', () => {
    const mashed = mash(toScoreboard(), FLOW_TIMING.scoreboardInputLock + 0.5);
    expect(press(advance(mashed, 0.45).state, 'kb1', 'dash').state.screen).toBe('roundIntro');
    expect(press(advance(toScoreboard(), FLOW_TIMING.scoreboardInputLock + 0.05).state, 'kb1', 'dash').state.screen).toBe('roundIntro');
  });

  it('result: 連打を続けている間は進まず、カーソルも動かない。やめて 0.4 秒あければ効く', () => {
    const state = mash(toResult(), FLOW_TIMING.resultInputLock + 1.5);
    expect(state.screen).toBe('result');
    const downed = press(state, 'kb1', 'down').state;
    expect(downed.cursor).toBe(state.cursor);
    const rested = advance(downed, 0.45).state;
    expect(press(rested, 'kb1', 'down').state.cursor).toBe(1);
    expect(press(advance(toResult(), FLOW_TIMING.resultInputLock + 0.05).state, 'kb1', 'dash').state.screen).toBe('roundIntro');
  });
});

describe('結果の入力: デバイスごとの連打判定', () => {
  const toResult = (): Run => advanceUntilRaw(press(advanceUntil(endRound(playingOf(makeConfig({ goal: 3 }), DEFAULT_SAVE), ONE_FIRST), 'scoreboard'), 'kb1', 'dash'), 'result');

  it('別のデバイスが連打していても、連打していないデバイスの押下は通る', () => {
    let state = advance(toResult(), FLOW_TIMING.resultInputLock + 0.5).state;
    for (let i = 0; i < 4; i++) state = advance(press(state, 'kb2', 'down').state, 0.1).state;   // kb2 が 0.1 秒おきに連打
    const before = state.cursor;
    expect(press(state, 'kb2', 'down').state.cursor).toBe(before);   // 連打している kb2 は通らない
    expect(press(state, 'kb1', 'down').state.cursor).toBe((before + 1) % 3);   // 押していない kb1 は通る
  });
});

describe('ひとり旅: キーボードは常に kb1 に結ぶ', () => {
  const startFrom = (device: DeviceId): FlowState => pressAll(chooseMode(toModeSelect(start()), 1), [[device, 'dash']]).state;

  it('kb2 / kb3 / kb4 の決定でも bindings[0] は kb1、パッドは押したパッド', () => {
    for (const d of ['kb1', 'kb2', 'kb3', 'kb4'] as const) expect(startFrom(d).bindings[0]).toBe('kb1');
    expect(startFrom('pad0').bindings[0]).toBe('pad0');
  });
});

describe('試合の種', () => {
  it('ポーズからロビーへ戻って始め直すと baseSeed が変わる', () => {
    const first = toPlaying(toRoundIntro(['kb1']));
    const lobby = pressAll(first, [['kb1', 'pause'], ['kb1', 'down'], ['kb1', 'down'], ['kb1', 'down'], ['kb1', 'dash'], ['kb1', 'dash']]);
    expect(lobby.state.screen).toBe('lobby');
    const second = advanceUntil(pressAll(lobby, [['kb1', 'dash']]), 'roundIntro', 10);
    expect(second.state.match?.config.baseSeed).not.toBe(first.state.match?.config.baseSeed);
  });
});

describe('勝ったときの音', () => {
  it('チーム戦でない対戦の勝ちは roundWin / matchWin のまま (roundLose は出ない)', () => {
    const e = endRound(playingOf(makeConfig({ goal: 3 })), ONE_FIRST);
    expect(ofType(e.effects, 'sfx').map((x) => x.id)).toContain('roundWin');
    const res = press(advanceUntil(e, 'scoreboard').state, 'kb1', 'dash');
    const ids = ofType(res.effects, 'sfx').map((x) => x.id);
    expect(ids).toContain('matchWin');
    expect(ids).not.toContain('roundLose');
  });
});

describe('今日の島', () => {
  const playRounds = (run: Run, n: number, stats?: Parameters<typeof endRound>[2]): Run => {
    let cur = run;
    for (let i = 0; i < n; i++) {
      const sb = advanceUntil(endRound(toPlaying(cur), ONE_FIRST, stats), 'scoreboard');
      cur = press(sb.state, 'kb1', 'dash');
    }
    return cur;
  };

  it('3ラウンド固定で result。ソロなら今日のベストを更新して保存する', () => {
    const run = playRounds(toRoundIntro(['kb1'], 'daily'), 3);
    expect(run.state.screen).toBe('result');
    expect(run.state.save.dailyBest).toEqual({ dateKey: DATE_KEY, score: 9 });
    expect(run.state.newDailyBest).toBe(true);
    expect(ofType(run.effects, 'sfx').map((x) => x.id)).toContain('record');
    expect(ofType(run.effects, 'save').at(-1)?.data.dailyBest?.score).toBe(9);
  });

  it('2ラウンド目までは続く。ベストより低いと更新しない。日付が違えば置き換える', () => {
    const mid = playRounds(toRoundIntro(['kb1'], 'daily'), 2);
    expect(mid.state.screen).toBe('roundIntro');
    const better = { ...DEFAULT_SAVE, dailyBest: { dateKey: DATE_KEY, score: 99 } };
    const low = playRounds(toRoundIntro(['kb1'], 'daily', better), 3);
    expect(low.state.save.dailyBest?.score).toBe(99);
    expect(low.state.newDailyBest).toBe(false);
    const old = { ...DEFAULT_SAVE, dailyBest: { dateKey: '2026-01-01', score: 99 } };
    const fresh = playRounds(toRoundIntro(['kb1'], 'daily', old), 3);
    expect(fresh.state.save.dailyBest).toEqual({ dateKey: DATE_KEY, score: 9 });
  });

  it('人間が2人以上なら今日のベストは更新しない', () => {
    const run = playRounds(toRoundIntro(['kb1', 'pad0'], 'daily'), 3);
    expect(run.state.screen).toBe('result');
    expect(run.state.save.dailyBest).toBeNull();
    expect(run.state.newDailyBest).toBe(false);
  });
});

describe('ヒント (A-11)', () => {
  const progress = (over: Partial<Extract<Parameters<typeof flowReduce>[1], { type: 'simProgress' }>> = {}) => ({
    type: 'simProgress' as const, movedDist: 0, dashed: false, bursted: false, inWater: false, lowFlame: false, tideWarned: false, eliminated: false, gusted: false, ...over,
  });

  it('移動3u → ダッシュ → 爆ぜ → 満ち潮の警告から4秒、の順に進み、4つ目で tutorialDone を保存', () => {
    let s = playingOf(makeConfig()).state;
    expect(s.hints.step).toBe(0);
    s = send(s, progress({ dashed: true, bursted: true })).state;
    expect(s.hints.step).toBe(0);
    s = send(s, progress({ movedDist: 1.5 })).state;
    expect(s.hints.step).toBe(0);
    s = send(s, progress({ movedDist: 1.5 })).state;
    expect(s.hints.step).toBe(1);
    s = send(s, progress({ bursted: true })).state;
    expect(s.hints.step).toBe(1);
    s = send(s, progress({ dashed: true })).state;
    expect(s.hints.step).toBe(2);
    s = send(s, progress({ bursted: true })).state;
    expect(s.hints.step).toBe(3);
    expect(s.hints.movedDist).toBe(0);
    expect(s.hints.warnT).toBe(0);
    s = advance(s, 6).state;
    expect(s.hints.step).toBe(3);
    expect(s.hints.warnT).toBe(0);
    s = send(s, progress({ tideWarned: true })).state;
    expect(s.hints.warnT).toBeGreaterThan(0);
    const early = advance(s, 3.5);
    expect(early.state.hints.step).toBe(3);
    const done = advance(early, 0.7);
    expect(done.state.hints.step).toBe(4);
    expect(done.state.hints.warnT).toBe(0);
    expect(ofType(done.effects, 'save')[0]?.data.tutorialDone).toBe(true);
    expect(done.state.save.tutorialDone).toBe(true);
  });

  it('状況ヒント: 水 / 火力 / 消灯 / 突風', () => {
    let s = playingOf(makeConfig()).state;
    s = send(s, progress({ inWater: true })).state;
    expect(s.hints).toMatchObject({ shownWater: true, shownBonfire: false, shownGhost: false, gustDone: false });
    s = send(s, progress({ lowFlame: true })).state;
    s = send(s, progress({ eliminated: true })).state;
    s = send(s, progress({ gusted: true })).state;
    expect(s.hints).toMatchObject({ shownWater: true, shownBonfire: true, shownGhost: true, gustDone: true });
  });

  it('tutorialDone の保存データでは最初から4段 (何も出さない)', () => {
    const s = playingOf(makeConfig(), { ...DEFAULT_SAVE, tutorialDone: true }).state;
    expect(send(s, progress({ movedDist: 10, dashed: true })).state.hints.step).toBe(4);
    expect(s.hints).toMatchObject({ shownWater: true, shownBonfire: true, shownGhost: true, gustDone: true });
  });

  it('playing 以外の simProgress は無視する', () => {
    const r = toRoundIntro(['kb1']);
    expect(send(r.state, progress({ movedDist: 5 })).state).toBe(r.state);
  });
});
