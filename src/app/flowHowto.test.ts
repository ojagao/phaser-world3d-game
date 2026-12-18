// あそびかたの手動めくり (画面とポーズの「操作を見る」)、マウスの押下の扱い。
import { describe, expect, it } from 'vitest';
import { FLOW_TIMING } from '../config/flow';
import { makeConfig } from '../sim/match/matchFixtures.test';
import { advance, advanceUntilRaw, chooseMode, endRound, press, pressAll, send, start, toModeSelect, toPlaying, type Run } from './flowFixtures.test';
import type { Button, DeviceId, FlowState } from './flowTypes';
import { HOWTO_PAGE_COUNT } from './flowTypes';

const ONE_FIRST: readonly (readonly (0 | 1 | 2 | 3)[])[] = [[0], [1], [2], [3]];
function playingOf(goal = 10): FlowState {
  const r = send(start().state, { type: 'quickStart', config: makeConfig({ goal }), bindings: ['kb1', null, null, null] });
  return toPlaying({ state: r.state, effects: r.effects }).state;
}
const toScoreboard = (): Run => advanceUntilRaw(endRound(playingOf(), ONE_FIRST), 'scoreboard');

const openHowto = (): FlowState => chooseMode(toModeSelect(), 3).state;

describe('あそびかた: 手動でめくる', () => {
  it('入ると 1 頁目。時間が経っても頁は変わらない (自動送りなし)', () => {
    const s = openHowto();
    expect(s.screen).toBe('howto');
    expect(s.howtoPage).toBe(0);
    expect(advance(s, 120).state.howtoPage).toBe(0);
  });

  it('右 / 下ではなく 左右で 1 頁ずつ、端で止まる', () => {
    let s = openHowto();
    expect(press(s, 'kb1', 'left').state).toBe(s);
    s = press(s, 'kb1', 'right').state;
    expect(s.howtoPage).toBe(1);
    s = press(s, 'pad0', 'left').state;
    expect(s.howtoPage).toBe(0);
    for (let i = 0; i < 10; i++) s = press(s, 'kb1', 'right').state;
    expect(s.howtoPage).toBe(HOWTO_PAGE_COUNT - 1);
    expect(s.screen).toBe('howto');
  });

  it('決定で次の頁、最後の頁の決定でモード選択へ戻る (カーソルは「あそびかた」)', () => {
    let s = openHowto();
    for (let i = 0; i < HOWTO_PAGE_COUNT - 1; i++) s = press(s, 'kb1', i % 2 === 0 ? 'dash' : 'confirm').state;
    expect(s).toMatchObject({ screen: 'howto', howtoPage: HOWTO_PAGE_COUNT - 1 });
    expect(press(s, 'kb1', 'dash').state).toMatchObject({ screen: 'modeSelect', cursor: 3 });
  });

  it('戻る (burst) は頁にかかわらず戻り、入り直すと 1 頁目', () => {
    const s = press(openHowto(), 'kb1', 'right').state;
    const back = press(s, 'kb1', 'burst').state;
    expect(back.screen).toBe('modeSelect');
    expect(chooseMode({ state: back, effects: [] }, 3).state.howtoPage).toBe(0);
  });
});

describe('ポーズの「操作を見る」', () => {
  const openPauseHowto = (): FlowState => {
    const open = press(playingOf(), 'kb1', 'pause').state;
    return pressAll(open, [['kb1', 'down'], ['kb1', 'dash']]).state;
  };

  it('左右でめくり、決定で次の頁。最後の頁の決定と Start でメニューに戻る', () => {
    let s = openPauseHowto();
    expect(s.pause).toMatchObject({ view: 'howto', howtoPage: 0 });
    s = press(s, 'kb1', 'right').state;
    expect(s.pause?.howtoPage).toBe(1);
    s = press(s, 'kb1', 'left').state;
    expect(s.pause?.howtoPage).toBe(0);
    for (let i = 0; i < HOWTO_PAGE_COUNT - 1; i++) s = press(s, 'kb1', 'dash').state;
    expect(s.pause?.howtoPage).toBe(HOWTO_PAGE_COUNT - 1);
    expect(press(s, 'kb1', 'dash').state.pause).toMatchObject({ view: 'menu', cursor: 1 });
    expect(press(s, 'kb1', 'pause').state.pause).toMatchObject({ view: 'menu', cursor: 1 });
  });

  it('開き直すと 1 頁目', () => {
    let s = press(openPauseHowto(), 'kb1', 'right').state;
    s = press(s, 'kb1', 'burst').state;
    expect(pressAll(s, [['kb1', 'dash']]).state.pause).toMatchObject({ view: 'howto', howtoPage: 0 });
  });
});

describe('マウスの押下 (pointer)', () => {
  const ptr = (state: FlowState, device: DeviceId, button: Button) => send(state, { type: 'press', press: { device, button, pointer: true } });

  it('モード選択: 下への押下を重ねて選択を動かし、決定で進む (キーと同じ経路)', () => {
    let s = toModeSelect().state;
    s = ptr(s, 'kb1', 'down').state;
    s = ptr(s, 'kb1', 'down').state;
    expect(s.cursor).toBe(2);
    expect(ptr(s, 'kb1', 'confirm').state.screen).toBe('lobby');
  });

  it('結果 / スコア: 同じ画面の中で何度押しても連打の間隔に引っかからない (入力ロックは守る)', () => {
    const sb = advance(toScoreboard(), FLOW_TIMING.scoreboardInputLock + 0.05).state;
    expect(sb.screen).toBe('scoreboard');
    const early = advance(toScoreboard(), 0.2).state;
    expect(ptr(early, 'kb1', 'confirm').state.screen).toBe('scoreboard');
    expect(ptr(sb, 'kb1', 'confirm').state.screen).toBe('roundIntro');
  });
});
