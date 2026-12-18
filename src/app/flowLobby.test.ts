import { describe, expect, it } from 'vitest';
import { FLOW_TIMING } from '../config/flow';
import { dailySeed } from './daily';
import { buildMatchConfig, flowReduce } from './flow';
import { advance, joinReady, ofType, press, pressAll, start, toLobby, toRoundIntro, DATE_KEY, SEED } from './flowFixtures.test';
import { lobbyRowEnabled } from './flowLobby';
import type { LobbyState } from './flowTypes';

const bots = (lobby: LobbyState) => lobby.slots.filter((s) => s.kind === 'bot');
const humans = (lobby: LobbyState) => lobby.slots.filter((s) => s.kind === 'human');

describe('lobby: 参加と準備', () => {
  it('モード選択から入った直後は誰もいない。dash で参加、もう一度で準備OK', () => {
    const lobby = toLobby();
    expect(lobby.state.lobby.slots.every((s) => s.kind === 'empty')).toBe(true);
    const joined = press(lobby.state, 'kb1', 'dash');
    expect(joined.state.lobby.slots[0]).toMatchObject({ kind: 'human', device: 'kb1', ready: false });
    expect(ofType(joined.effects, 'sfx')[0]?.id).toBe('join');
    const ready = press(joined.state, 'kb1', 'dash');
    expect(ready.state.lobby.slots[0]?.ready).toBe(true);
    expect(ofType(ready.effects, 'sfx')[0]?.id).toBe('ready');
  });

  it('参加すると CPU の枠 (既定は3体) が自動で埋まる。強さと性格は枠ごと', () => {
    const lobby = press(toLobby().state, 'kb1', 'dash').state.lobby;
    expect(bots(lobby)).toHaveLength(3);
    expect(bots(lobby).map((b) => b.botStyle)).toEqual(['rusher', 'camper', 'opportunist']);
    expect(bots(lobby).every((b) => b.botLevel === lobby.options.botLevel && b.device === null)).toBe(true);
    expect(lobby.slots.map((s) => s.kind)).toEqual(['human', 'bot', 'bot', 'bot']);
  });

  it('取り消し: 準備OK → 参加 → 退出。誰もいなければモード選択へ', () => {
    const readied = joinReady(toLobby(), ['kb1']);
    expect(readied.state.lobby.slots[0]?.ready).toBe(true);
    const step1 = press(readied.state, 'kb1', 'burst');
    expect(step1.state.lobby.slots[0]).toMatchObject({ kind: 'human', ready: false });
    const step2 = press(step1.state, 'kb1', 'burst');
    expect(step2.state.lobby.slots.every((s) => s.kind === 'empty')).toBe(true);
    expect(step2.state.screen).toBe('lobby');
    const step3 = press(step2.state, 'kb1', 'burst');
    expect(step3.state.screen).toBe('modeSelect');
  });

  it('誰かが参加しているとき、未参加のデバイスの burst は無視する。パッドの pause も無視する', () => {
    const joined = press(toLobby().state, 'kb1', 'dash').state;
    expect(press(joined, 'pad0', 'burst').state).toBe(joined);
    expect(press(joined, 'pad0', 'pause').state).toBe(joined);
  });

  it('pause (Esc / P): kb1 だけ参加なら 1 回目で退出、2 回目でモード選択。0 人なら 1 回でモード選択', () => {
    const joined = press(toLobby().state, 'kb1', 'dash').state;
    const out = press(joined, 'kb1', 'pause').state;
    expect(out.screen).toBe('lobby');
    expect(humans(out.lobby)).toHaveLength(0);
    expect(press(out, 'kb1', 'pause').state.screen).toBe('modeSelect');
    expect(press(toLobby().state, 'kb1', 'pause').state.screen).toBe('modeSelect');
  });

  it('pause: 3 人参加中は他の 2 人の枠と options が変わらない (kb1 が抜けるだけ)。kb1 不参加なら何もしない', () => {
    const three = pressAll(toLobby(), [['kb2', 'dash'], ['pad0', 'dash'], ['pad1', 'dash']]).state;
    expect(press(three, 'kb1', 'pause').state).toBe(three);
    const withKb1 = pressAll(toLobby(), [['kb1', 'dash'], ['kb2', 'dash'], ['pad0', 'dash']]).state;
    const after = press(withKb1, 'kb1', 'pause').state;
    expect(after.screen).toBe('lobby');
    expect(humans(after.lobby).map((s) => s.device)).toEqual(['kb2', 'pad0']);
    expect(after.lobby.options).toEqual(withKb1.lobby.options);
  });

  it('ロビーで準備OKの pad0 が切れると枠が空になりカウントダウンが止まる', () => {
    const ready = pressAll(toLobby(), [['kb1', 'dash'], ['kb1', 'dash'], ['pad0', 'dash'], ['pad0', 'dash']]).state;
    const running = advance(ready, 1).state;
    expect(running.lobby.countdown).toBeLessThan(FLOW_TIMING.lobbyCountdown);
    const lost = flowReduce(running, { type: 'deviceLost', device: 'pad0' }).state;
    expect(humans(lost.lobby).map((s) => s.device)).toEqual(['kb1']);
    expect(lost.lobby.countdown).toBe(FLOW_TIMING.lobbyCountdown);   // 枠が減ったのでやり直し
    const alone = flowReduce(pressAll(toLobby(), [['pad0', 'dash'], ['pad0', 'dash'], ['kb1', 'dash']]).state, { type: 'deviceLost', device: 'pad0' }).state;
    expect(alone.lobby.countdown).toBeNull();   // 準備OKの人がいなくなれば止まる
    expect(flowReduce(lost, { type: 'deviceLost', device: 'pad3' }).state).toBe(lost);
  });

  it('同じデバイスは二重に参加せず、5人目は入れない', () => {
    const four = pressAll(toLobby(), [['kb1', 'dash'], ['kb2', 'dash'], ['pad0', 'dash'], ['pad1', 'dash'], ['pad2', 'dash']]);
    expect(humans(four.state.lobby).map((s) => s.device)).toEqual(['kb1', 'kb2', 'pad0', 'pad1']);
    expect(bots(four.state.lobby)).toHaveLength(0);
  });

  it('人間が増えると CPU を押し出す。個人戦の希望数は人間と合わせて4体に切り詰める', () => {
    const two = pressAll(toLobby(), [['kb1', 'dash'], ['pad0', 'dash']]).state.lobby;
    expect(two.slots.map((s) => s.kind)).toEqual(['human', 'human', 'bot', 'bot']);
    expect(two.options.botCount).toBe(3);
  });
});

describe('lobby: 設定', () => {
  const settingsLobby = () => pressAll(toLobby(), [['kb1', 'dash']]).state;

  it('先頭の人間だけが上下左右で設定を変える (他のデバイスは無視)', () => {
    const base = pressAll(settingsLobby(), [['pad0', 'dash']]).state;
    expect(press(base, 'pad0', 'right').state).toBe(base);
    const changed = pressAll(base, [['kb1', 'down'], ['kb1', 'left']]).state;
    expect(changed.lobby.options.botCount).toBe(1);   // 人間2人 + 実際の CPU 2 体 → 1 体へ
  });

  it('CPU の数を変えると slots の bot 枠が増減し、端で止まる', () => {
    let s = pressAll(settingsLobby(), [['kb1', 'down']]).state;
    expect(bots(s.lobby)).toHaveLength(3);
    s = press(s, 'kb1', 'left').state;
    expect(bots(s.lobby)).toHaveLength(2);
    s = pressAll(s, [['kb1', 'left'], ['kb1', 'left'], ['kb1', 'left']]).state;
    expect(s.lobby.options.botCount).toBe(1);   // 人間1人のときの下限は 1
    expect(bots(s.lobby)).toHaveLength(1);   // 人間1人のときは合計2体になるよう CPU が1体残る
    s = pressAll(s, [['kb1', 'right'], ['kb1', 'right'], ['kb1', 'right'], ['kb1', 'right']]).state;
    expect(s.lobby.options.botCount).toBe(3);
    expect(bots(s.lobby)).toHaveLength(3);
  });

  it('チーム分け: 協力は人間1人 + CPU 3 (味方1、敵2)、botCount が自動で3になる。CPU の数の行は飛ばす', () => {
    const s = press(settingsLobby(), 'kb1', 'right').state;
    expect(s.lobby.options.teamMode).toBe('humansVsCpu');
    expect(s.lobby.slots.map((x) => x.team)).toEqual([0, 0, 1, 1]);
    expect(s.lobby.options.botCount).toBe(3);
    expect(press(s, 'kb1', 'down').state.lobby.cursor).toBe(2);
  });

  it('2対2: 人間1人なら (人間+CPU) 対 (CPU 2)、人間2人 (パッド) なら1人ずつ別チーム', () => {
    const pairs1 = pressAll(settingsLobby(), [['kb1', 'right'], ['kb1', 'right']]).state;
    expect(pairs1.lobby.options.teamMode).toBe('pairs');
    expect(pairs1.lobby.slots.map((x) => x.team)).toEqual([0, 0, 1, 1]);
    const pairs2 = pressAll(pairs1, [['pad0', 'dash']]).state;
    expect(pairs2.lobby.slots.map((x) => x.kind)).toEqual(['human', 'human', 'bot', 'bot']);
    expect(pairs2.lobby.slots.map((x) => x.team)).toEqual([0, 1, 0, 1]);
    expect(bots(pairs2.lobby)).toHaveLength(2);
    expect(pairs2.lobby.options.botCount).toBe(3);   // 希望数は書き換えない
  });

  it('チーム戦を経由しても botCount (希望数) は変わらない。人が抜ければ希望数に戻る', () => {
    const two = pressAll(settingsLobby(), [['kb1', 'down'], ['kb1', 'left']]).state;   // 希望 2
    expect(two.lobby.options.botCount).toBe(2);
    const viaTeams = pressAll(two, [['kb1', 'up'], ['kb1', 'right'], ['kb1', 'right'], ['kb1', 'left'], ['kb1', 'left']]).state;
    expect(viaTeams.lobby.options.teamMode).toBe('ffa');
    expect(viaTeams.lobby.options.botCount).toBe(2);
    expect(bots(viaTeams.lobby)).toHaveLength(2);
    const joined = pressAll(viaTeams, [['pad0', 'dash']]).state;
    expect(bots(joined.lobby)).toHaveLength(2);
    const left = flowReduce(joined, { type: 'deviceLost', device: 'pad0' }).state;
    expect(left.lobby.options.botCount).toBe(2);
    expect(bots(left.lobby)).toHaveLength(2);
  });

  it('CPU の数の増減は実際の数を起点にし、端では変化なし (音も出さない)', () => {
    const joined = pressAll(settingsLobby(), [['pad0', 'dash'], ['pad1', 'dash'], ['kb1', 'down']]).state;   // 人間3人、希望3だが実際は 1
    expect(bots(joined.lobby)).toHaveLength(1);
    const r = press(joined, 'kb1', 'right');
    expect(r.state).toBe(joined);
    expect(r.effects).toEqual([]);
    const down = press(joined, 'kb1', 'left');
    expect(down.state.lobby.options.botCount).toBe(0);   // 人間3人なら 0 まで下げられる
    expect(bots(down.state.lobby)).toHaveLength(0);
    expect(press(down.state, 'kb1', 'left').effects).toEqual([]);
  });

  it('個人戦に戻すと、チーム色は席ごとに分かれる', () => {
    const coop = press(settingsLobby(), 'kb1', 'right').state;
    const ffa = press(coop, 'kb1', 'left').state;
    expect(ffa.lobby.slots.map((x) => x.team)).toEqual([0, 1, 2, 3]);
  });

  it('協力 + 人間3人になると個人戦に戻り、協力へは選べなくなる', () => {
    let s = press(settingsLobby(), 'kb1', 'right').state;
    expect(s.lobby.options.teamMode).toBe('humansVsCpu');
    s = pressAll(s, [['pad0', 'dash'], ['pad1', 'dash']]).state;
    expect(s.lobby.options.teamMode).toBe('ffa');
    expect(press(s, 'kb1', 'right').state.lobby.options.teamMode).toBe('pairs');
  });

  it('CPU の強さ、目標点、島が一覧の端で止まる', () => {
    let s = pressAll(settingsLobby(), [['kb1', 'down'], ['kb1', 'down'], ['kb1', 'right'], ['kb1', 'right'], ['kb1', 'right']]).state;
    expect(s.lobby.options.botLevel).toBe('hard');
    expect(bots(s.lobby).every((b) => b.botLevel === 'hard')).toBe(true);
    s = pressAll(s, [['kb1', 'down'], ['kb1', 'right'], ['kb1', 'right'], ['kb1', 'right']]).state;
    expect(s.lobby.options.goal).toBe(15);
    s = pressAll(s, [['kb1', 'down'], ['kb1', 'right'], ['kb1', 'right'], ['kb1', 'right'], ['kb1', 'right'], ['kb1', 'right']]).state;
    expect(s.lobby.options.island).toBe('atoll');
    s = pressAll(s, Array.from({ length: 6 }, () => ['kb1', 'left'] as const)).state;
    expect(s.lobby.options.island).toBe('random');
    s = pressAll(s, [['kb1', 'down']]).state;
    expect(s.lobby.cursor).toBe(0);
  });

  it('今日の島では目標点と島の行を飛ばす', () => {
    const daily = pressAll(toLobby('daily'), [['kb1', 'dash']]).state;
    const s = pressAll(daily, [['kb1', 'down'], ['kb1', 'down'], ['kb1', 'down']]).state;
    expect(s.lobby.cursor).toBe(0);
  });
});

describe('lobby: 矢印キーと soloKeyboard', () => {
  it('矢印の kb4 が 2 人目として参加すると、1人目の ready が外れて arrowsOff が付く。準備OKを押し直すと消える', () => {
    const one = joinReady(toLobby(), ['kb1']).state;
    expect(one.lobby.slots[0]).toMatchObject({ ready: true, notice: null });
    const two = press(one, 'kb4', 'dash').state;
    expect(two.lobby.slots[0]).toMatchObject({ kind: 'human', device: 'kb1', ready: false, notice: 'arrowsOff' });
    expect(two.lobby.slots[1]).toMatchObject({ device: 'kb4', notice: null });
    const again = press(two, 'kb1', 'dash').state;
    expect(again.lobby.slots[0]).toMatchObject({ ready: true, notice: null });
  });

  it('矢印を使わない 2 人目のキーボード (kb2) では arrowsOff は付かない', () => {
    const one = joinReady(toLobby(), ['kb1']).state;
    const two = press(one, 'kb2', 'dash').state;
    expect(two.lobby.slots[0]).toMatchObject({ ready: true, notice: null });
  });

  it('矢印を取った kb4 が抜けると、arrowsOff も消える', () => {
    const one = joinReady(toLobby(), ['kb1']).state;
    const two = press(one, 'kb4', 'dash').state;
    expect(two.lobby.slots[0]?.notice).toBe('arrowsOff');
    const left = press(two, 'kb4', 'burst').state;
    expect(left.lobby.slots[1]?.kind).not.toBe('human');
    expect(left.lobby.slots[0]?.notice).toBeNull();
  });

  it('パッドが2人目なら arrowsOff は付かない', () => {
    const one = joinReady(toLobby(), ['kb1']).state;
    const two = press(one, 'pad0', 'dash').state;
    expect(two.lobby.slots[0]).toMatchObject({ ready: true, notice: null });
  });

  it('soloKeyboard: ロビーでは actions:false。キーボード0人=kb1、1人=その人、2人以上=null', () => {
    const lobby = toLobby();
    expect(ofType(lobby.effects, 'soloKeyboard').at(-1)).toMatchObject({ device: 'kb1', actions: false });
    const kb3 = press(lobby.state, 'kb3', 'dash');
    expect(ofType(kb3.effects, 'soloKeyboard')[0]).toMatchObject({ device: 'kb3', actions: false });
    const two = press(kb3.state, 'kb2', 'dash');
    expect(ofType(two.effects, 'soloKeyboard')[0]).toMatchObject({ device: null, actions: false });
    const padOnly = press(lobby.state, 'pad0', 'dash');
    expect(ofType(padOnly.effects, 'soloKeyboard')).toHaveLength(0);   // 値が変わらないので出さない
  });

  it('メニュー画面 (試合の外) では kb1 / actions:true。ロビーを出ると戻る', () => {
    const lobby = toLobby();
    const back = press(lobby.state, 'kb1', 'pause');
    expect(ofType(back.effects, 'soloKeyboard')[0]).toMatchObject({ device: 'kb1', actions: true });
  });
});

describe('lobby: カウントダウンと開始', () => {
  it('全員準備OKで lobbyCountdown 秒のカウントダウン、終わると startRound と roundIntro', () => {
    const ready = joinReady(toLobby(), ['kb1']);
    expect(ready.state.lobby.countdown).toBe(FLOW_TIMING.lobbyCountdown);
    const mid = advance(ready, 1.5);
    expect(mid.state.screen).toBe('lobby');
    expect(mid.state.lobby.countdown).toBeCloseTo(FLOW_TIMING.lobbyCountdown - 1.5, 5);
    const end = advance(mid, 1.6);
    expect(end.state.screen).toBe('roundIntro');
    expect(ofType(end.effects, 'startRound')).toHaveLength(1);
    expect(ofType(end.effects, 'camera').at(-1)).toMatchObject({ mode: 'intro', duration: FLOW_TIMING.introSweep });
    expect(ofType(end.effects, 'music').at(-1)?.mode).toBe('battle');
  });

  it('準備OKでない人がいるとき始まらない。人間1人で CPU 0 を選んでも CPU が1体残り、合計2体で始まる', () => {
    const alone = pressAll(toLobby(), [['kb1', 'dash'], ['kb1', 'down'], ['kb1', 'left'], ['kb1', 'left'], ['kb1', 'left'], ['kb1', 'dash']]);
    expect(alone.state.lobby.options.botCount).toBe(1);
    expect(bots(alone.state.lobby)).toHaveLength(1);
    expect(alone.state.lobby.countdown).toBe(FLOW_TIMING.lobbyCountdown);
    const notAll = pressAll(toLobby(), [['kb1', 'dash'], ['kb1', 'dash'], ['pad0', 'dash']]);
    expect(notAll.state.lobby.countdown).toBeNull();
    expect(advance(notAll, 10).state.screen).toBe('lobby');
  });

  it('カウントダウン中に取り消す、設定を変える、人が増えると、カウントダウンが止まる/やり直しになる', () => {
    const ready = joinReady(toLobby(), ['kb1']);
    expect(press(ready.state, 'kb1', 'burst').state.lobby.countdown).toBeNull();
    const mid = advance(ready, 2);
    const changed = pressAll(mid, [['kb1', 'right']]);
    expect(changed.state.lobby.countdown).toBe(FLOW_TIMING.lobbyCountdown);
    expect(press(mid.state, 'pad0', 'dash').state.lobby.countdown).toBeNull();
  });

});

describe('buildMatchConfig', () => {
  const lobbyOf = (keys: readonly ('kb1' | 'kb2' | 'pad0')[]) => joinReady(toLobby(), keys).state.lobby;

  it('個人戦: 参加者、目標点、島、ラバーバンド、bindings (添字 = PlayerId)', () => {
    const lobby = lobbyOf(['kb1', 'pad0']);
    const { config, bindings } = buildMatchConfig(lobby, 'versus', DATE_KEY, SEED);
    expect(config.mode).toBe('versus');
    expect(config.teamMode).toBe('ffa');
    expect(config.goal).toBe(lobby.options.goal);
    expect(config.islandChoice).toBe(lobby.options.island);
    expect(config.baseSeed).toBe(SEED);
    expect(config.rubberBand).toBe(true);
    expect(config.fixedRounds).toBeNull();
    expect(config.participants.map((p) => [p.id, p.isBot])).toEqual([[0, false], [1, false], [2, true], [3, true]]);
    expect(bindings).toEqual(['kb1', 'pad0', null, null]);
  });

  it('CPU の強さと性格が枠から引き継がれる', () => {
    const { config } = buildMatchConfig(lobbyOf(['kb1']), 'versus', DATE_KEY, SEED);
    expect(config.participants.filter((p) => p.isBot).map((p) => p.botStyle)).toEqual(['rusher', 'camper', 'opportunist']);
  });

  it('今日の島: 日付の種で 3 ラウンド固定。チームはロビーのとおり', () => {
    const lobby = lobbyOf(['kb1']);
    const { config } = buildMatchConfig(lobby, 'daily', DATE_KEY, SEED);
    expect(config.mode).toBe('daily');
    expect(config.fixedRounds).toBe(3);
    expect(config.baseSeed).toBe(dailySeed(DATE_KEY));
  });

  it('参加者のチームは slots.team と一致する', () => {
    const lobby = pressAll(joinReady(toLobby(), ['kb1']), [['kb1', 'right']]).state.lobby;
    const { config } = buildMatchConfig(lobby, 'versus', DATE_KEY, SEED);
    expect(config.teamMode).toBe('humansVsCpu');
    expect(config.participants.map((p) => p.team)).toEqual(lobby.slots.map((s) => s.team));
  });
});

describe('roundIntro への入り方', () => {
  it('bindings が保存され、roundConfig が参加者と一致する', () => {
    const r = toRoundIntro(['kb1', 'pad0']);
    expect(r.state.bindings).toEqual(['kb1', 'pad0', null, null]);
    expect(r.state.roundConfig?.participants).toHaveLength(4);
    expect(r.state.match?.config.mode).toBe('versus');
    expect(start().state.bindings).toEqual([null, null, null, null]);
  });
});

describe('lobbyRowEnabled (マウスで選べる行。ui の lobbyRows と同じ規則)', () => {
  it('CPU の数はチーム戦で、目標点と島は今日の島で変えられない', () => {
    expect(lobbyRowEnabled('bots', 'ffa', 'versus')).toBe(true);
    expect(lobbyRowEnabled('bots', 'pairs', 'versus')).toBe(false);
    expect(lobbyRowEnabled('goal', 'ffa', 'daily')).toBe(false);
    expect(lobbyRowEnabled('island', 'ffa', 'daily')).toBe(false);
    expect(lobbyRowEnabled('team', 'pairs', 'daily')).toBe(true);
    expect(lobbyRowEnabled('level', 'ffa', null)).toBe(true);
  });
});
