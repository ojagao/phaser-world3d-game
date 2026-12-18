import { describe, expect, it } from 'vitest';
import type { ScreenPoint } from '../contracts/render';
import { HUD_TEXT } from '../config/text/hud';
import { NAMES } from '../config/text/names';
import { makeTestPlayer, makeTestRound } from '../sim/testing';
import type { GhostState, RoundState, SimEvent, TideState } from '../sim/types';
import { start } from './flowFixtures.test';
import type { FlowState } from './flowTypes';
import { buildHudModel, createHudFeed, EMPTY_HUD_FEED, stepHudFeed, type HudFeedState } from './hudModel';
import { makeConfig } from '../sim/match/matchFixtures.test';
import { createMatch } from '../sim/match';

const flowBase = start().state;
const flow = (over: Partial<FlowState> = {}): FlowState => ({ ...flowBase, screen: 'playing', ...over });

/** x → 画面 x = 640 + x × 10、y → 画面 y = 360 − y × 10。z が 100 を超えたら画面外。 */
const project = (x: number, y: number, z: number, out: ScreenPoint): ScreenPoint =>
  ({ ...out, x: 640 + x * 10, y: 360 - y * 10, depth: z, onScreen: z < 100 });

const GHOST: GhostState = { x: 4, z: 5, vx: 0, vz: 0, gustCd: 0, assisted: false };

function build(round: RoundState, over: { flow?: FlowState; prev?: RoundState; alpha?: number; feed?: HudFeedState; skip?: readonly number[] | null } = {}) {
  return buildHudModel({ flow: over.flow ?? flow(), prev: over.prev ?? round, curr: round, alpha: over.alpha ?? 1, project, feed: over.feed ?? EMPTY_HUD_FEED, skipProgress01: over.skip ?? null });
}

describe('buildHudModel: 潮', () => {
  const tide = (over: Partial<TideState>): TideState => ({ ...makeTestRound().tide, ...over });
  it('潮の残り秒と段', () => {
    const round = makeTestRound({ time: 4, tide: tide({ stage: 2, nextRiseAt: 10 }) });
    expect(build(round).tide).toEqual({ stage: 2, stageCount: 6, secondsToNext: 6, warning: false, suddenDeath: false });
  });
  it('警告中', () => {
    const round = makeTestRound({ time: 7, tide: tide({ warning: true, nextRiseAt: 10 }) });
    expect(build(round).tide).toMatchObject({ warning: true, secondsToNext: 3 });
  });
  it('サドンデスと最後の段は残り秒なし', () => {
    expect(build(makeTestRound({ tide: tide({ suddenDeath: true, stage: 5, nextRiseAt: Infinity }) })).tide).toMatchObject({ suddenDeath: true, secondsToNext: null });
    expect(build(makeTestRound({ tide: tide({ stage: 5, nextRiseAt: Infinity }) })).tide.secondsToNext).toBeNull();
  });
  it('残りが負にならない', () => {
    expect(build(makeTestRound({ time: 12, tide: tide({ nextRiseAt: 10 }) })).tide.secondsToNext).toBe(0);
  });
});

describe('buildHudModel: タグとパネル', () => {
  it('頭上タグは補間した位置を投影する', () => {
    const prev = makeTestRound({ players: [makeTestPlayer({ id: 0, x: 0, y: 0, z: 0 })] });
    const curr = makeTestRound({ players: [makeTestPlayer({ id: 0, x: 10, y: 2, z: 0 })] });
    const tag = build(curr, { prev, alpha: 0.5 }).tags[0]!;
    expect(tag.x).toBeCloseTo(640 + 50, 6);
    expect(tag.y).toBeCloseTo(360 - (1 + 1.9) * 10, 6);
    expect(tag.onScreen).toBe(true);
  });
  it('画面外のタグは onScreen false と中心から見た角度を持つ (生存者も)', () => {
    const round = makeTestRound({ players: [makeTestPlayer({ id: 0, x: 30, y: 0, z: 200 })] });
    const tag = build(round).tags[0]!;
    expect(tag.onScreen).toBe(false);
    expect(tag.edgeAngle).toBeCloseTo(Math.atan2(tag.y - 360, tag.x - 640), 9);
  });
  it('ヒトダマは ghost の位置を指し、alive は false', () => {
    const round = makeTestRound({ players: [makeTestPlayer({ id: 1, alive: false, ghost: GHOST, x: 99, z: 99 })] });
    const m = build(round);
    expect(m.tags[0]).toMatchObject({ id: 1, ghost: true, x: 640 + 40 });
    expect(m.players[0]?.alive).toBe(false);
  });
  it('消灯タイマーの円弧と突風が効かない印', () => {
    const round = makeTestRound({ players: [
      makeTestPlayer({ id: 0, inWater: true, drown: 0.8, gustImmune: 1 }),
      makeTestPlayer({ id: 1, inWater: false, drown: 0.8 }),
    ] });
    const m = build(round);
    expect(m.tags[0]).toMatchObject({ drown01: 0.5, gustImmune: true });
    expect(m.tags[1]).toMatchObject({ drown01: 0, gustImmune: false });
  });
  it('参加者が id 0 と 2 だけのとき、パネルとタグが正しい人を指す', () => {
    const round = makeTestRound({}, { ids: [0, 2] });
    const match = createMatch(makeConfig({ participants: round.config.participants }));
    const scored = { ...match, scores: [3, 0, 7, 0] };
    const m = build(round, { flow: flow({ match: scored }) });
    expect(m.players.map((p) => p.id)).toEqual([0, 2]);
    expect(m.players.map((p) => p.score)).toEqual([3, 7]);
    expect(m.tags.map((t) => t.id)).toEqual([0, 2]);
    expect(m.tags.map((t) => t.label)).toEqual(['1P', 'CPU']);
    expect(m.players.map((p) => p.color)).toHaveLength(2);
    expect(m.players[1]).toMatchObject({ isBot: true, label: 'CPU', alive: true });
  });
  it('火力は 0〜1 に正規化する', () => {
    const round = makeTestRound({ players: [makeTestPlayer({ id: 0, flame: 50 }), makeTestPlayer({ id: 1, flame: 5 })] });
    expect(build(round).players.map((p) => p.flame01)).toEqual([0.5, 0.05]);
  });
});

describe('buildHudModel: 全体', () => {
  it('countdown は introCountdown をそのまま写す', () => {
    const round = makeTestRound();
    for (const c of [3, 2, 1, 0, null]) expect(build(round, { flow: flow({ screen: 'roundIntro', introCountdown: c }) }).countdown).toBe(c);
  });
  it('skip は進み具合を持ち、無ければ null。skip 中はヒント帯を出さない', () => {
    const round = makeTestRound();
    expect(build(round).skip).toBeNull();
    const m = build(round, { skip: [0.5, 0, 0, 0] });
    expect(m.skip).toMatchObject({ progress01: [0.5, 0, 0, 0] });
    expect(m.hint).toBeNull();
  });
  it('ヒント帯は段に応じる。段4 (済み) と playing 以外は null', () => {
    const round = makeTestRound();
    const hints = (step: number) => ({ ...flowBase.hints, step });
    expect(build(round, { flow: flow({ hints: hints(0) }) }).hint).toBe(HUD_TEXT.tutorialWith('A', 'B')[0]);
    expect(build(round, { flow: flow({ hints: hints(3) }) }).hint).toBe(HUD_TEXT.tutorialWith('A', 'B')[3]);
    expect(build(round, { flow: flow({ hints: hints(4) }) }).hint).toBeNull();
    expect(build(round, { flow: flow({ hints: hints(0), screen: 'roundIntro' }) }).hint).toBeNull();
  });
  it('島の名前、気まぐれ、ラウンド、目標点、チーム', () => {
    const round = makeTestRound({ config: { ...makeTestRound().config, roundIndex: 2, whim: 'fog', islandKind: 'atoll' } });
    const match = createMatch(makeConfig({ goal: 15, teamMode: 'pairs' }));
    const m = build(round, { flow: flow({ match }) });
    expect(m).toMatchObject({ roundIndex: 2, whim: 'fog', islandName: NAMES.island.atoll, goal: 15, teamMode: 'pairs' });
    const daily = createMatch(makeConfig({ fixedRounds: 3 }));
    expect(build(round, { flow: flow({ match: daily }) }).goal).toBeNull();
    expect(build(round, { flow: flow({ match: null }) })).toMatchObject({ goal: null, teamMode: 'ffa' });
  });
  it('引数を書き換えない', () => {
    const round = makeTestRound();
    const frozen = JSON.stringify(round);
    build(round);
    expect(JSON.stringify(round)).toBe(frozen);
  });
});

describe('stepHudFeed: 帯と KO ログ', () => {
  const out = (id: 0 | 1 | 2 | 3, by: 0 | 1 | 2 | 3 | null): SimEvent => ({ type: 'extinguish', id, x: 0, z: 0, waterY: 0, by, assistBy: null, landX: 0, landZ: 0, last: false, cause: 'water' });
  const round = makeTestRound({}, { ids: [0, 2] });
  const rounded = { ...round, players: round.players.map((p) => (p.id === 2 ? { ...p, isBot: true } : { ...p, isBot: false })) };

  it('満ち潮・サドンデスの帯', () => {
    const a = stepHudFeed(EMPTY_HUD_FEED, [{ type: 'tideWarning', stage: 1, toLevel: 3 }], 0.016);
    expect(a.banner).toMatchObject({ text: HUD_TEXT.banner.tideWarning, tone: 'warn' });
    const b = stepHudFeed(a, [{ type: 'suddenDeath' }], 0.016);
    expect(b.banner).toMatchObject({ text: HUD_TEXT.banner.suddenDeath, tone: 'danger', age: 0 });
  });
  it('消灯の帯は人間なら「1P」、CPU なら「CPU3」(枠の番号つき)。KO ログに積む', () => {
    const f1 = stepHudFeed(EMPTY_HUD_FEED, [out(0, 2)], 0, rounded);
    expect(f1.banner?.text).toBe(HUD_TEXT.banner.out('1P'));
    expect(f1.koFeed).toEqual([{ by: 2, victim: 0, age: 0 }]);
    expect(stepHudFeed(EMPTY_HUD_FEED, [out(2, 0)], 0, rounded).banner?.text).toBe(HUD_TEXT.banner.out('CPU3'));
    expect(stepHudFeed(EMPTY_HUD_FEED, [out(0, null)], 0, rounded).koFeed[0]?.by).toBeNull();
  });
  it('帯は実時間で古くなって消え、KO ログは寿命で消える', () => {
    const a = stepHudFeed(EMPTY_HUD_FEED, [out(0, 2), { type: 'suddenDeath' }], 0, rounded);
    const mid = stepHudFeed(a, [], 1, rounded);
    expect(mid.banner?.age).toBeCloseTo(1, 9);
    expect(mid.koFeed[0]?.age).toBeCloseTo(1, 9);
    const late = stepHudFeed(mid, [], 1.3, rounded);
    expect(late.banner).toBeNull();
    expect(late.koFeed).toEqual([]);
  });
  it('KO ログは新しい4件まで', () => {
    let f = EMPTY_HUD_FEED;
    for (let i = 0; i < 6; i++) f = stepHudFeed(f, [out(0, null)], 0, rounded);
    expect(f.koFeed).toHaveLength(4);
  });
  it('引数を書き換えない', () => {
    const before = JSON.stringify(EMPTY_HUD_FEED);
    stepHudFeed(EMPTY_HUD_FEED, [out(0, 2)], 1, rounded);
    expect(JSON.stringify(EMPTY_HUD_FEED)).toBe(before);
  });
});

describe('stepHudFeed: 状況ヒントの吹き出し (初回のみ)', () => {
  const round = makeTestRound({}, { ids: [0, 2] });
  const human = { ...round, players: round.players.map((p) => ({ ...p, isBot: p.id === 2 })) };
  const splash = (id: 0 | 2): SimEvent => ({ type: 'splash', id, x: 0, z: 0, waterY: 0 });
  const on = createHudFeed(true);

  it('初めて水に落ちたら吹き出し。復帰で消え、2回目は出ない', () => {
    const a = stepHudFeed(on, [splash(0)], 0, human);
    expect(a.bubbles[0]).toBe('water');
    const b = stepHudFeed(a, [{ type: 'recover', id: 0, x: 0, z: 0 }], 0.1, human);
    expect(b.bubbles[0]).toBeNull();
    expect(stepHudFeed(b, [splash(0)], 0, human).bubbles[0]).toBeNull();
  });
  it('寿命で消える', () => {
    const a = stepHudFeed(on, [splash(0)], 0, human);
    expect(stepHudFeed(a, [], 5, human).bubbles[0]).toBeNull();
  });
  it('CPU には出さない。無効のときも出さない', () => {
    expect(stepHudFeed(on, [splash(2)], 0, human).bubbles[2]).toBeNull();
    expect(stepHudFeed(createHudFeed(false), [splash(0)], 0, human).bubbles[0]).toBeNull();
  });
  it('火力が50を切ったら吹き出し', () => {
    const weak = { ...human, players: human.players.map((p) => (p.id === 0 ? { ...p, flame: 40 } : p)) };
    expect(stepHudFeed(on, [], 0.016, weak).bubbles[0]).toBe('lowFlame');
    const strong = { ...human, players: human.players.map((p) => ({ ...p, flame: 60 })) };
    expect(stepHudFeed(on, [], 0.016, strong).bubbles[0]).toBeNull();
  });
  it('消灯したらヒトダマの吹き出し。突風を出すまで消えず、出したら消える', () => {
    const ko: SimEvent = { type: 'extinguish', id: 0, x: 0, z: 0, waterY: 0, by: 2, assistBy: null, landX: 0, landZ: 0, last: false, cause: 'water' };
    const dead = { ...human, players: human.players.map((p) => (p.id === 0 ? { ...p, alive: false } : p)) };
    const a = stepHudFeed(on, [ko], 0, dead);
    expect(a.bubbles[0]).toBe('ghost');
    const later = stepHudFeed(a, [], 30, dead);
    expect(later.bubbles[0]).toBe('ghost');
    expect(stepHudFeed(later, [{ type: 'gust', id: 0, x: 0, z: 0, radius: 3, hits: 0 }], 0, dead).bubbles[0]).toBeNull();
  });
  it('突風を出さずに次のラウンドで生き返ったら、ヒトダマの吹き出しは消え、2回目は出ない', () => {
    const ko: SimEvent = { type: 'extinguish', id: 0, x: 0, z: 0, waterY: 0, by: 2, assistBy: null, landX: 0, landZ: 0, last: false, cause: 'water' };
    const dead = { ...human, players: human.players.map((p) => (p.id === 0 ? { ...p, alive: false } : p)) };
    const a = stepHudFeed(on, [ko], 0, dead);
    expect(a.bubbles[0]).toBe('ghost');
    const next = stepHudFeed(a, [], 0.016, human);
    expect(next.bubbles[0]).toBeNull();
    expect(next.seen[0]).toBe(a.seen[0]);
    expect((next.seen[0] ?? 0) & 4).toBe(4);
    expect(stepHudFeed(next, [ko], 0, human).bubbles[0]).toBeNull();
  });
  it('ヒトダマの吹き出しが feed に残っていても、生きているプレイヤーのタグには出さない', () => {
    const feed: HudFeedState = { ...on, bubbles: ['ghost', null, null, null] };
    expect(build(human, { feed }).tags.find((t) => t.id === 0)?.bubble).toBeNull();
    const ghostRound = { ...human, players: human.players.map((p) => (p.id === 0 ? { ...p, alive: false, ghost: GHOST } : p)) };
    expect(build(ghostRound, { feed }).tags.find((t) => t.id === 0)?.bubble).toBe(HUD_TEXT.bubbleWith.ghost('A'));
  });
  it('吹き出しはタグに載る (CPU のタグには載らない)', () => {
    const feed = stepHudFeed(on, [splash(0)], 0, human);
    const m = build(human, { feed });
    expect(m.tags.find((t) => t.id === 0)?.bubble).toBe(HUD_TEXT.bubbleWith.water('A'));
    expect(m.tags.find((t) => t.id === 2)?.bubble).toBeNull();
  });
});

describe('操作名 (キーボードの席には A / B と書かない)', () => {
  const round = makeTestRound({}, { ids: [0, 2] });
  const humanRound = { ...round, players: round.players.map((p) => ({ ...p, isBot: p.id === 2 })) };
  const splash: SimEvent = { type: 'splash', id: 0, x: 0, z: 0, waterY: 0 };
  const on = createHudFeed(true);
  const withBindings = (bindings: FlowState['bindings']): FlowState => flow({ bindings });

  it('kb1 の席の水の吹き出しは Q、pad0 の席は A', () => {
    const feed = stepHudFeed(on, [splash], 0, humanRound);
    expect(build(humanRound, { feed, flow: withBindings(['kb1', null, null, null]) }).tags[0]?.bubble).toBe('岸へ! Q で水切り');
    expect(build(humanRound, { feed, flow: withBindings(['pad0', null, null, null]) }).tags[0]?.bubble).toBe('岸へ! A で水切り');
  });
  it('kb4 の席は . で、席が無ければ最初の人間の操作名、人間が無ければパッド', () => {
    const feed = stepHudFeed(on, [splash], 0, humanRound);
    expect(build(humanRound, { feed, flow: withBindings(['kb4', null, null, null]) }).tags[0]?.bubble).toContain('. (ピリオド) で');
    expect(build(humanRound, { feed, flow: withBindings([null, 'kb2', null, null]) }).tags[0]?.bubble).toContain('R で');
    expect(build(humanRound, { feed, flow: withBindings([null, null, null, null]) }).tags[0]?.bubble).toContain('A で');
  });
  it('ヒント帯の 2 段目は最初の人間の操作名', () => {
    const f = flow({ bindings: ['kb1', null, null, null], hints: { ...flowBase.hints, step: 1 } });
    expect(build(humanRound, { flow: f }).hint).toContain('ダッシュ (Q)');
  });
  it('ヒント帯: 人間が2人以上のとき全員のキー名を連結し、移動のキーも添える', () => {
    const f = (step: number) => flow({ bindings: ['kb1', 'kb2', null, null], hints: { ...flowBase.hints, step } });
    expect(build(humanRound, { flow: f(1) }).hint).toContain('ダッシュ (1P Q・2P R)');
    expect(build(humanRound, { flow: f(2) }).hint).toContain('爆ぜ (1P E・2P Y)');
    expect(build(humanRound, { flow: f(0) }).hint).toContain('1P WASD・2P TFGH');
  });
  it('3 人以上のヒントはキー名を帯に並べず、2 人のヒントは括弧を入れ子にしない', () => {
    const f = (step: number, bindings: FlowState['bindings']) => flow({ bindings, hints: { ...flowBase.hints, step } });
    const four = ['kb1', 'kb2', 'kb3', 'kb4'] as const;
    expect(build(humanRound, { flow: f(0, [...four]) }).hint).toBe(HUD_TEXT.tutorialWith('各自のキー', '各自のキー')[0]);
    expect(build(humanRound, { flow: f(2, [...four]) }).hint).toBe(`爆ぜ (${HUD_TEXT.hintEveryone}) は押すと周りを吹き飛ばす`);
    expect(build(humanRound, { flow: f(2, ['kb1', 'kb4', null, null]) }).hint).toBe('爆ぜ (1P E・2P /) は押すと周りを吹き飛ばす');
  });
  it('ポーズ中は hint / skip / banner / 吹き出しを出さない', () => {
    const feed0 = stepHudFeed(on, [splash], 0, humanRound);
    const paused = flow({ bindings: ['kb1', null, null, null], pause: { owner: 'kb1', reason: 'user', cursor: 0, view: 'menu', lostDevice: null, confirm: null } });
    const m = build(humanRound, { flow: paused, feed: { ...feed0, banner: { text: '満ち潮!', tone: 'warn', age: 0 } }, skip: [0, 0, 0, 0] });
    expect(m.hint).toBeNull();
    expect(m.skip).toBeNull();
    expect(m.banner).toBeNull();
    expect(m.tags.every((t) => t.bubble === null)).toBe(true);
  });
  it('決着の画面では吹き出しを出さない', () => {
    const feed0 = stepHudFeed(on, [splash], 0, humanRound);
    const bound = flow({ bindings: ['pad0', null, null, null] });
    expect(build(humanRound, { feed: feed0, flow: bound }).tags[0]?.bubble).not.toBeNull();
    expect(build(humanRound, { feed: feed0, flow: { ...bound, screen: 'roundEnd' } }).tags[0]?.bubble).toBeNull();
  });
  it('スキップ案内: 人間 1 人はその人の操作名、2 人以上は一般名。席ごとの keys', () => {
    const one = build(humanRound, { flow: withBindings(['kb1', null, null, null]), skip: [0, 0, 0, 0] }).skip;
    expect(one?.title).toBe(HUD_TEXT.skipWith('Q', 'E'));
    expect(one?.keys[0]).toBe('Q+E');
    const two = { ...round, players: round.players.map((p) => ({ ...p, isBot: false })) };
    const m = build(two, { flow: withBindings(['kb1', null, 'pad0', null]), skip: [0, 0, 0, 0] }).skip;
    expect(m?.title).toBe(HUD_TEXT.skipWith('1P Q・3P A', '1P E・3P B'));
    expect(m?.keys[0]).toBe('Q+E');
    expect(m?.keys[2]).toBe('A+B');
  });
});

describe('帯とチーム', () => {
  it('決着 (roundEnd) の画面では帯を出さない。1.4 秒で消える', () => {
    const round = makeTestRound();
    const a = stepHudFeed(EMPTY_HUD_FEED, [{ type: 'suddenDeath' }], 0);
    expect(build(round, { feed: a }).banner).not.toBeNull();
    expect(build(round, { feed: a, flow: flow({ screen: 'roundEnd' }) }).banner).toBeNull();
    expect(stepHudFeed(a, [], 1.3).banner).not.toBeNull();
    expect(stepHudFeed(a, [], 1.5).banner).toBeNull();
  });
  it('チーム戦では HUD の点とタグがチーム合計・チームを持つ。個人戦は個人の点で team は null', () => {
    const round = makeTestRound({}, { ids: [0, 1] });
    const pairs = { ...createMatch(makeConfig({ teamMode: 'pairs', participants: round.config.participants })), scores: [3, 1, 0, 0], teamScores: [4, 0, 0, 0] };
    const parts = round.config.participants.map((p) => ({ ...p, team: 0 as const }));
    const m = build({ ...round, config: { ...round.config, participants: parts }, players: round.players.map((p) => ({ ...p, team: 0 as const })) }, { flow: flow({ match: pairs }) });
    expect(m.players.map((p) => p.score)).toEqual([4, 4]);
    expect(m.tags.map((t) => t.team)).toEqual([0, 0]);
    const ffa = { ...createMatch(makeConfig({ participants: round.config.participants })), scores: [3, 1, 0, 0] };
    const f = build(round, { flow: flow({ match: ffa }) });
    expect(f.players.map((p) => p.score)).toEqual([3, 1]);
    expect(f.tags.map((t) => t.team)).toEqual([null, null]);
  });
});

describe('改訂9: 灯気、風前の灯、火種あつめ', () => {
  it('HudPlayer に灯気、段、風前の灯、奥義の準備が入る (段の境目 33 / 34 / 66 / 67 / 99 / 100)', () => {
    const at = (charge: number, flame = 100) => build(makeTestRound({ players: [makeTestPlayer({ id: 0, charge, flame })] })).players[0]!;
    expect([33, 34, 66, 67, 99, 100].map((c) => at(c).chargeLevel)).toEqual([0, 1, 1, 2, 2, 3]);
    expect(at(40)).toMatchObject({ charge: 40, superReady: false });
    expect(at(100)).toMatchObject({ charge: 100, superReady: true });
    expect(at(0, 24.9).lowFlame).toBe(true);
    expect(at(0, 25).lowFlame).toBe(false);
  });

  it('消灯した人は風前の灯でも奥義の準備でもない', () => {
    const p = build(makeTestRound({ players: [makeTestPlayer({ id: 0, charge: 100, flame: 10, alive: false, ghost: GHOST })] })).players[0]!;
    expect(p).toMatchObject({ lowFlame: false, superReady: false, alive: false });
  });

  it('gatherPhase: 最初の満ち潮が始まるまで true、上がり始めたら false、サドンデス中も false', () => {
    const t = makeTestRound().tide;
    expect(build(makeTestRound()).gatherPhase).toBe(true);
    expect(build(makeTestRound({ tide: { ...t, warning: true } })).gatherPhase).toBe(true);
    expect(build(makeTestRound({ tide: { ...t, riseT: 0.5 } })).gatherPhase).toBe(false);
    expect(build(makeTestRound({ tide: { ...t, stage: 1 } })).gatherPhase).toBe(false);
    expect(build(makeTestRound({ tide: { ...t, suddenDeath: true } })).gatherPhase).toBe(false);
  });

  const round = makeTestRound({ time: 2, embers: [{ id: 1, x: 0, z: 0, groundY: 4, value: 12, big: false, age: 0, ttl: null }] }, { ids: [0, 2] });
  const human = { ...round, players: round.players.map((p) => ({ ...p, isBot: p.id === 2 })) };
  const on = createHudFeed(true);

  it('初回ヒント: 戦いが 1 秒たつと「火種を集めると灯気が溜まる」を人間にだけ、初回のみ出す', () => {
    const a = stepHudFeed(on, [], 0.016, human);
    expect(a.bubbles[0]).toBe('ember');
    expect(a.bubbles[2]).toBeNull();
    expect(stepHudFeed(a, [], 5, human).bubbles[0]).toBeNull();
    expect(stepHudFeed(stepHudFeed(a, [], 5, human), [], 0.016, human).bubbles[0]).toBeNull();
    expect(stepHudFeed(on, [], 0.016, { ...human, time: 0.5 }).bubbles[0]).toBeNull();
  });

  it('初回ヒント: 灯気が満ちたら「同時押しで奥義」。キー名は席の操作名', () => {
    const a = stepHudFeed(on, [{ type: 'chargeLevel', id: 0, level: 3, up: true }], 0, { ...human, time: 0.2 });
    expect(a.bubbles[0]).toBe('super');
    const down = stepHudFeed(on, [{ type: 'chargeLevel', id: 0, level: 2, up: false }], 0, { ...human, time: 0.2 });
    expect(down.bubbles[0]).toBeNull();
    const tag = build(human, { feed: a }).tags[0]!;
    expect(tag.bubble).toContain('同時押し');
    expect(HUD_TEXT.bubble.super).toBe('灯気が満ちたら ダッシュ + 爆ぜ の同時押しで奥義');
  });

  it('初回ヒント: 火力が尽きる前の案内は「火力が尽きると消える。かがり火で回復」', () => {
    expect(HUD_TEXT.bubble.lowFlame).toBe('火力が尽きると消える。かがり火で回復');
    expect(HUD_TEXT.bubble.ember).toBe('火種を集めると灯気が溜まり、攻撃が強くなる');
  });
});
