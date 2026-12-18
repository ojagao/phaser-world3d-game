import { describe, expect, it } from 'vitest';
import { FLOW_TIMING } from '../config/flow';
import { makeConfig } from '../sim/match/matchFixtures.test';
import { advance, chooseMode, endRound, ofType, press, pressAll, send, start, toModeSelect, toPlaying, toRoundIntro, type Run } from './flowFixtures.test';
import type { DeviceId, FlowState } from './flowTypes';
import { DEFAULT_SAVE } from './save';

function playing(bindings: readonly (DeviceId | null)[] = ['kb1', 'pad0', null, null]): Run {
  const s = start();
  const r = send(s.state, { type: 'quickStart', config: makeConfig({ goal: 99 }), bindings });
  return toPlaying({ state: r.state, effects: r.effects });
}

describe('ポーズ', () => {
  it('playing 中の pause で開く。開いた人 (owner) だけが操作できる', () => {
    const p = playing();
    const open = press(p.state, 'kb1', 'pause');
    expect(open.state.pause).toEqual({ owner: 'kb1', reason: 'user', cursor: 0, view: 'menu', lostDevice: null, confirm: null });
    expect(ofType(open.effects, 'sfx')[0]?.id).toBe('pause');
    expect(press(open.state, 'pad0', 'down').state).toBe(open.state);
    expect(press(open.state, 'kb1', 'down').state.pause?.cursor).toBe(1);
    // 端で止まる (回り込まない)
    expect(press(open.state, 'kb1', 'up').state).toBe(open.state);
  });

  it('参加者でないデバイスの pause は owner null で開き、参加者のパッドの決定で閉じられる', () => {
    const p = playing(['pad0', 'pad1', null, null]);
    const open = press(p.state, 'kb1', 'pause').state;
    expect(open.pause).toMatchObject({ owner: null, reason: 'user' });
    expect(press(open, 'pad1', 'dash').state.pause).toBeNull();
  });

  it('パッドの Start でも開く。roundIntro / scoreboard では開かない', () => {
    expect(press(playing().state, 'pad0', 'pause').state.pause?.owner).toBe('pad0');
    const intro = toRoundIntro(['kb1']);
    expect(press(intro.state, 'kb1', 'pause').state.pause).toBeNull();
  });

  it('ポーズ中の tick は screenT と spectate を進めない', () => {
    const p = playing();
    const spectating = send(p.state, { type: 'humansOut' }).state;
    const open = press(spectating, 'kb1', 'pause').state;
    const after = advance(open, 5).state;
    expect(after.screenT).toBe(open.screenT);
    expect(after.spectate).toEqual(open.spectate);
    const resumed = press(after, 'kb1', 'dash').state;
    expect(resumed.pause).toBeNull();
    expect(advance(resumed, 1).state.screenT).toBeGreaterThan(open.screenT);
  });

  it('つづける: dash、owner の pause、burst のどれでも閉じる', () => {
    const open = press(playing().state, 'kb1', 'pause').state;
    expect(press(open, 'kb1', 'dash').state.pause).toBeNull();
    expect(press(open, 'kb1', 'pause').state.pause).toBeNull();
    expect(press(open, 'kb1', 'burst').state.pause).toBeNull();
  });

  it('操作を見る / 設定: サブ画面を開き、B か Escape でメニューに戻る (カーソルはその項目)', () => {
    const open = press(playing().state, 'kb1', 'pause').state;
    const howto = pressAll(open, [['kb1', 'down'], ['kb1', 'dash']]).state;
    expect(howto.pause).toMatchObject({ view: 'howto' });
    expect(press(howto, 'kb1', 'burst').state.pause).toMatchObject({ view: 'menu', cursor: 1 });
    const settings = pressAll(open, [['kb1', 'down'], ['kb1', 'down'], ['kb1', 'dash']]);
    expect(settings.state.pause).toMatchObject({ view: 'settings', cursor: 0 });
    const changed = press(settings.state, 'kb1', 'left');
    expect(changed.state.save.settings.bgmVolume).toBeCloseTo(0.5, 5);
    expect(ofType(changed.effects, 'applySettings')).toHaveLength(1);
    expect(ofType(changed.effects, 'save')).toHaveLength(1);
    expect(press(changed.state, 'kb1', 'pause').state.pause).toMatchObject({ view: 'menu', cursor: 2 });
    expect(press(howto, 'pad0', 'burst').state).toBe(howto);
  });

  it('ロビーにもどる: 対戦はロビー、ひとり旅は地図。stopSession を出し、match を消す', () => {
    const open = press(playing().state, 'kb1', 'pause').state;
    const lobby = pressAll(open, [['kb1', 'down'], ['kb1', 'down'], ['kb1', 'down'], ['kb1', 'dash'], ['kb1', 'dash']]);
    expect(lobby.state).toMatchObject({ screen: 'lobby', match: null, pause: null, roundConfig: null });
    expect(ofType(lobby.effects, 'stopSession')).toHaveLength(1);
    expect(ofType(lobby.effects, 'startAttract')).toHaveLength(1);
    expect(lobby.state.lobby.countdown).toBeNull();
    const map = chooseMode(toModeSelect(start()), 1);
    const j = toPlaying(pressAll(map, [['kb1', 'dash']]));
    const jOpen = press(j.state, 'kb1', 'pause').state;
    const back = pressAll(jOpen, [['kb1', 'down'], ['kb1', 'down'], ['kb1', 'down'], ['kb1', 'dash'], ['kb1', 'dash']]);
    expect(back.state).toMatchObject({ screen: 'journeyMap', journey: null });
  });

  it('タイトルにもどる', () => {
    const open = press(playing().state, 'kb1', 'pause').state;
    const title = pressAll(open, [['kb1', 'down'], ['kb1', 'down'], ['kb1', 'down'], ['kb1', 'down'], ['kb1', 'dash'], ['kb1', 'dash']]);
    expect(title.state).toMatchObject({ screen: 'title', match: null, pause: null });
    expect(ofType(title.effects, 'stopSession')).toHaveLength(1);
    expect(ofType(title.effects, 'music')[0]?.mode).toBe('menu');
  });

  it('ロビーに戻ると、人間の ready は解ける', () => {
    const p = toRoundIntro(['kb1', 'pad0']);
    const open = press(toPlaying(p).state, 'kb1', 'pause').state;
    const lobby = pressAll(open, [['kb1', 'down'], ['kb1', 'down'], ['kb1', 'down'], ['kb1', 'dash'], ['kb1', 'dash']]).state;
    expect(lobby.lobby.slots.filter((s) => s.kind === 'human').map((s) => s.ready)).toEqual([false, false]);
    expect(lobby.lobby.slots.filter((s) => s.kind === 'human')).toHaveLength(2);
  });

  it('roundEnded が来たらポーズは閉じる', () => {
    const open = press(playing().state, 'kb1', 'pause').state;
    const e = endRound(open, [[0], [1], [2], [3]]);
    expect(e.state).toMatchObject({ screen: 'roundEnd', pause: null });
  });
});

describe('ポーズ: 「もどる」の確認', () => {
  const toLobbyItem = (): FlowState => pressAll(press(playing().state, 'kb1', 'pause').state, [['kb1', 'down'], ['kb1', 'down'], ['kb1', 'down']]).state;

  it('1 回の決定では screen が変わらず、confirm にその項目が入る (uiMove)', () => {
    const r = press(toLobbyItem(), 'kb1', 'dash');
    expect(r.state.screen).toBe('playing');
    expect(r.state.pause?.confirm).toBe('lobby');
    expect(ofType(r.effects, 'sfx')[0]?.id).toBe('uiMove');
    expect(ofType(r.effects, 'stopSession')).toHaveLength(0);
  });

  it('同じ項目で 2 回目の決定をすると遷移する', () => {
    const once = press(toLobbyItem(), 'kb1', 'dash').state;
    expect(press(once, 'kb1', 'dash').state.screen).toBe('lobby');
  });

  it('カーソルを動かす・戻る・ポーズを閉じると confirm が消える', () => {
    const once = press(toLobbyItem(), 'kb1', 'dash').state;
    const moved = press(once, 'kb1', 'down').state;
    expect(moved.pause).toMatchObject({ cursor: 4, confirm: null });
    expect(press(once, 'kb1', 'up').state.pause?.confirm).toBeNull();
    expect(press(once, 'kb1', 'pause').state.pause).toBeNull();
    // 別項目へ動いてから決定しても、まだ遷移しない
    expect(press(moved, 'kb1', 'dash').state.screen).toBe('playing');
  });
});

describe('パッドが切れたポーズ', () => {
  it('owner のパッドが切れたら owner が null、reason が padLost になる', () => {
    const open = press(playing().state, 'pad0', 'pause').state;
    expect(open.pause?.owner).toBe('pad0');
    const lost = send(open, { type: 'deviceLost', device: 'pad0' });
    expect(lost.state.pause).toMatchObject({ owner: null, reason: 'padLost', lostDevice: 'pad0', view: 'menu' });
    expect(press(lost.state, 'kb1', 'dash').state.pause).toBeNull();
  });

  it('別 index のパッドの決定で席が付け替わり、ポーズが閉じる', () => {
    const lost = send(press(playing().state, 'pad0', 'pause').state, { type: 'deviceLost', device: 'pad0' }).state;
    const back = press(lost, 'pad2', 'dash').state;
    expect(back.pause).toBeNull();
    expect(back.bindings).toEqual(['kb1', 'pad2', null, null]);
    expect(lost.bindings).toEqual(['kb1', 'pad0', null, null]);
  });

  it('bindings に居る別の人のパッドでは付け替えない', () => {
    const p = playing(['pad0', 'pad1', null, null]);
    const lost = send(p.state, { type: 'deviceLost', device: 'pad0' }).state;
    const r = press(lost, 'pad1', 'down').state;
    expect(r.bindings).toEqual(['pad0', 'pad1', null, null]);
    expect(press(lost, 'pad1', 'dash').state.bindings).toEqual(['pad0', 'pad1', null, null]);
  });
});

describe('自動ポーズ', () => {
  it('人間のパッドが切れると reason padLost で開く。誰でも操作でき、そのパッドの決定で復帰', () => {
    const p = playing();
    const lost = send(p.state, { type: 'deviceLost', device: 'pad0' });
    expect(lost.state.pause).toEqual({ owner: null, reason: 'padLost', cursor: 0, view: 'menu', lostDevice: 'pad0', confirm: null });
    expect(press(lost.state, 'kb1', 'down').state.pause?.cursor).toBe(1);
    expect(press(lost.state, 'pad0', 'dash').state.pause).toBeNull();
    expect(press(lost.state, 'pad0', 'confirm').state.pause).toBeNull();
    expect(press(lost.state, 'kb1', 'dash').state.pause).toBeNull();
  });

  it('参加していないデバイスの切断や、すでにポーズ中の切断は無視する', () => {
    const p = playing();
    expect(send(p.state, { type: 'deviceLost', device: 'pad3' }).state).toBe(p.state);
    const open = press(p.state, 'kb1', 'pause').state;
    expect(send(open, { type: 'deviceLost', device: 'pad0' }).state).toBe(open);
  });

  it('タブが非表示になると reason hidden で開く。表示に戻っても自動では閉じない', () => {
    const p = playing();
    const hidden = send(p.state, { type: 'visibility', hidden: true });
    expect(hidden.state.pause).toMatchObject({ owner: null, reason: 'hidden', view: 'menu' });
    expect(send(hidden.state, { type: 'visibility', hidden: false }).state).toBe(hidden.state);
    expect(send(p.state, { type: 'visibility', hidden: false }).state).toBe(p.state);
    expect(send(hidden.state, { type: 'visibility', hidden: true }).state).toBe(hidden.state);
  });

  it('playing 以外では自動ポーズしない', () => {
    const intro = toRoundIntro(['kb1', 'pad0']);
    expect(send(intro.state, { type: 'visibility', hidden: true }).state).toBe(intro.state);
    expect(send(intro.state, { type: 'deviceLost', device: 'pad0' }).state).toBe(intro.state);
    const title = start().state;
    expect(send(title, { type: 'visibility', hidden: true }).state).toBe(title);
  });
});

describe('設定 (メニューから) は保存される', () => {
  it('結果として FlowState の save.settings が変わる', () => {
    const s: FlowState = start(DEFAULT_SAVE).state;
    expect(s.save.settings.bgmVolume).toBe(0.6);
    expect(FLOW_TIMING.skipHold).toBe(0.8);
  });
});
