import { describe, expect, it } from 'vitest';
import { FLOW_TIMING } from '../config/flow';
import { flowReduce } from './flow';
import { advance, chooseMode, ofType, press, pressAll, send, start, toLobby, toModeSelect, type Run } from './flowFixtures.test';
import { DEFAULT_SAVE } from './save';

describe('createFlow / title', () => {
  it('最初の画面は title で、startAttract・menu 音楽・attract カメラ・soloKeyboard を出す', () => {
    const r = start();
    expect(r.state.screen).toBe('title');
    expect(r.effects.map((e) => e.type)).toEqual(['startAttract', 'music', 'camera', 'soloKeyboard']);
    expect(ofType(r.effects, 'music')[0]?.mode).toBe('menu');
    expect(ofType(r.effects, 'camera')[0]).toMatchObject({ mode: 'attract', duration: 0 });
    expect(ofType(r.effects, 'soloKeyboard')[0]).toMatchObject({ device: 'kb1', actions: true });
  });

  it('保存データの tutorialDone でヒントの初期段が決まる', () => {
    expect(start().state.hints.step).toBe(0);
    expect(start({ ...DEFAULT_SAVE, tutorialDone: true }).state.hints.step).toBe(4);
  });

  it('どの押下でもモード選択へ進む (パッドの Start や Escape でも)', () => {
    for (const [device, button] of [['pad2', 'burst'], ['kb3', 'up'], ['kb1', 'pause'], ['pad0', 'pause']] as const) {
      expect(press(start().state, device, button).state.screen).toBe('modeSelect');
    }
  });

  it('モード選択で戻ると title に戻り、attract の effects をもう一度出す', () => {
    const r = press(toModeSelect().state, 'kb1', 'burst');
    expect(r.state.screen).toBe('title');
    expect(ofType(r.effects, 'startAttract')).toHaveLength(1);
    expect(ofType(r.effects, 'music')[0]?.mode).toBe('menu');
  });
});

describe('modeSelect', () => {
  it('上下でカーソルが回り、決定で各画面へ進む', () => {
    const ms = toModeSelect();
    expect(ms.state.cursor).toBe(0);
    expect(press(ms.state, 'kb1', 'up').state.cursor).toBe(4);
    expect(press(ms.state, 'kb1', 'down').state.cursor).toBe(1);
    expect(chooseMode(ms, 0).state.screen).toBe('lobby');
    expect(chooseMode(ms, 0).state.mode).toBe('versus');
    expect(chooseMode(ms, 1).state.screen).toBe('journeyMap');
    expect(chooseMode(ms, 2).state.screen).toBe('lobby');
    expect(chooseMode(ms, 2).state.mode).toBe('daily');
    expect(chooseMode(ms, 3).state.screen).toBe('howto');
    expect(chooseMode(ms, 4).state.screen).toBe('settings');
  });

  it('左右でもカーソルが動く (右 = 下、左 = 上。回る)', () => {
    const ms = toModeSelect();
    expect(press(ms.state, 'kb1', 'right').state.cursor).toBe(1);
    expect(press(ms.state, 'kb1', 'left').state.cursor).toBe(4);
    expect(press(ms.state, 'pad0', 'right').effects.map((e) => e.type)).toContain('sfx');
  });

  it('dash と confirm は同じ決定。パッドの burst / cancel は戻る', () => {
    const ms = toModeSelect();
    expect(press(ms.state, 'pad0', 'confirm').state.screen).toBe('lobby');
    expect(press(ms.state, 'pad0', 'cancel').state.screen).toBe('title');
  });

  it('howto と settings から戻ると、その項目にカーソルがある。Escape (kb の pause) も戻る', () => {
    const howto = chooseMode(toModeSelect(), 3);
    expect(howto.state.returnTo).toBe('modeSelect');
    const back = press(howto.state, 'kb1', 'burst');
    expect(back.state).toMatchObject({ screen: 'modeSelect', cursor: 3 });
    const settings = chooseMode(toModeSelect(), 4);
    expect(press(settings.state, 'kb1', 'pause').state).toMatchObject({ screen: 'modeSelect', cursor: 4 });
  });

  it('パッドの pause (Start) はメニューでは無視する', () => {
    const howto = chooseMode(toModeSelect(), 3);
    expect(press(howto.state, 'pad0', 'pause').state.screen).toBe('howto');
    const ms = toModeSelect();
    expect(press(ms.state, 'pad0', 'pause').state).toBe(ms.state);
  });
});

describe('settings', () => {
  const settings = (): Run => chooseMode(toModeSelect(), 4);

  it('左右で値が変わり、すぐ applySettings と save を出す', () => {
    const r = press(settings().state, 'kb1', 'left');
    expect(r.state.save.settings.bgmVolume).toBeCloseTo(0.5, 5);
    expect(ofType(r.effects, 'applySettings')[0]?.settings.bgmVolume).toBeCloseTo(0.5, 5);
    expect(ofType(r.effects, 'save')[0]?.data.settings.bgmVolume).toBeCloseTo(0.5, 5);
  });

  it('音量は 0〜1 の端で止まり、止まったときは effects を出さない', () => {
    let run = settings();
    for (let i = 0; i < 12; i++) run = { state: press(run.state, 'kb1', 'right').state, effects: [] };
    expect(run.state.save.settings.bgmVolume).toBe(1);
    expect(press(run.state, 'kb1', 'right').effects).toEqual([]);
    for (let i = 0; i < 12; i++) run = { state: press(run.state, 'kb1', 'left').state, effects: [] };
    expect(run.state.save.settings.bgmVolume).toBe(0);
  });

  it('上下で行が回り、画質・揺れ・振動の値が一覧の端で止まる', () => {
    const base = settings().state;
    const q = pressAll(base, [['kb1', 'down'], ['kb1', 'down'], ['kb1', 'right']]);
    expect(q.state.save.settings.quality).toBe('high');
    const qEnd = pressAll(q.state, [['kb1', 'right'], ['kb1', 'right'], ['kb1', 'right']]);
    expect(qEnd.state.save.settings.quality).toBe('low');
    const shake = pressAll(qEnd.state, [['kb1', 'down'], ['kb1', 'right'], ['kb1', 'right'], ['kb1', 'right']]);
    expect(shake.state.save.settings.shake).toBe('off');
    const rumble = pressAll(shake.state, [['kb1', 'down'], ['kb1', 'right']]);
    expect(rumble.state.save.settings.rumble).toBe(false);
    expect(pressAll(rumble.state, [['kb1', 'left']]).state.save.settings.rumble).toBe(true);
    expect(press(base, 'kb1', 'up').state.cursor).toBe(4);
  });
});

describe('journeyMap', () => {
  it('選べるのは 1 〜 min(6, journeyBestNight + 1) の夜。左右で動き、端で止まる', () => {
    const fresh = chooseMode(toModeSelect(), 1);
    expect(fresh.state.cursor).toBe(0);
    expect(press(fresh.state, 'kb1', 'right').state.cursor).toBe(0);
    const best2 = chooseMode(toModeSelect(start({ ...DEFAULT_SAVE, journeyBestNight: 2 })), 1);
    expect(best2.state.cursor).toBe(2);
    expect(press(best2.state, 'kb1', 'right').state.cursor).toBe(2);
    expect(press(best2.state, 'kb1', 'left').state.cursor).toBe(1);
    const cleared = chooseMode(toModeSelect(start({ ...DEFAULT_SAVE, journeyBestNight: 6 })), 1);
    expect(cleared.state.cursor).toBe(5);
    expect(press(cleared.state, 'kb1', 'right').state.cursor).toBe(5);
  });

  it('戻るとモード選択のひとり旅の項目へ', () => {
    const map = chooseMode(toModeSelect(), 1);
    expect(press(map.state, 'kb1', 'burst').state).toMatchObject({ screen: 'modeSelect', cursor: 1 });
  });
});

describe('flowReduce の頑健性', () => {
  it('未知のイベントや画面に合わないイベントでは例外を出さず状態をそのまま返す', () => {
    const s = start().state;
    const unknown = { type: 'nope' } as unknown as Parameters<typeof flowReduce>[1];
    expect(flowReduce(s, unknown).state).toBe(s);
    expect(send(s, { type: 'skipRound' }).state).toBe(s);
    expect(send(s, { type: 'humansOut' }).state).toBe(s);
    expect(send(s, { type: 'roundEnded', final: toLobby().state as never }).state).toBe(s);
    expect(send(s, { type: 'debugSetWhim', whim: 'fog' }).state).toBe(s);
    const weird = { type: 'press', press: { device: 'kb9', button: 'zz' } } as unknown as Parameters<typeof flowReduce>[1];
    expect(() => flowReduce(toLobby().state, weird)).not.toThrow();
    expect(() => flowReduce(s, null as never)).not.toThrow();
  });

  it('tick は画面に入ってからの実時間 screenT を進める。dt が 0 以下なら何もしない', () => {
    const s = start().state;
    expect(advance(s, 1).state.screenT).toBeCloseTo(1, 5);
    expect(send(s, { type: 'tick', dt: 0 }).state).toBe(s);
    expect(send(s, { type: 'tick', dt: -1 }).state).toBe(s);
    expect(send(s, { type: 'tick', dt: Number.NaN }).state).toBe(s);
  });

  it('FLOW_TIMING を使っている (数値の直書きがない) ことの目印', () => {
    expect(FLOW_TIMING.lobbyCountdown).toBe(3);
  });
});
