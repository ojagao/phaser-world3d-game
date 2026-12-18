// ?sandbox=ui の試合中の場面 (HUD、ラウンド開始、ポーズ)。
import { HUD_TEXT } from '../../config/text';
import type { UiFrame } from './shared';
import { JOURNEY, MATCH, SUMMARY, TEAM_MATCH, TEAM_OF, TEAM_SUMMARY, angleTo, frame, hudBase, hudPlayer, ids, tag } from './shared';
import type { MatchState, RoundSummary } from '../../sim/types';

const HUD_BUSY = hudBase({
  tide: { stage: 3, stageCount: 6, secondsToNext: 3.4, warning: true, suddenDeath: false },
  tags: [
    tag(0, { x: 420, y: 330, drown01: 0.6, bubble: HUD_TEXT.bubble.lowFlame }),
    tag(1, { x: 820, y: 400, gustImmune: true }),
    tag(2, { x: 1600, y: 120, onScreen: false, edgeAngle: angleTo(1600, 120) }),
    tag(3, { x: -300, y: 650, onScreen: false, edgeAngle: angleTo(-300, 650), ghost: true, drown01: 0.3 }),
  ],
  banner: { text: HUD_TEXT.banner.tideWarning, tone: 'warn', age: 2 },
  koFeed: [{ by: 1, victim: 2, age: 0.3 }, { by: null, victim: 3, age: 1.1 }, { by: 0, victim: 1, age: 1.7 }],
  hint: HUD_TEXT.tutorial[0] ?? null,
});
const HUD_END = hudBase({
  tide: { stage: 5, stageCount: 6, secondsToNext: null, warning: false, suddenDeath: true },
  players: ids.map((id) => hudPlayer(id, { alive: id === 1 })),
  tags: [tag(1, { x: 700, y: 360 })],
  banner: { text: HUD_TEXT.banner.out('CPU3'), tone: 'danger', age: 2 },
  skip: { progress01: [0.6, 0.1, 0, 0], title: HUD_TEXT.skipWith('ダッシュ', '爆ぜ'), keys: ['Q+E', 'R+Y', '', ''] },
});
// 画面端のタグの吹き出し (左端 x=80、右端、画面外のヒトダマ) が画面内に収まるかの確認用
const HUD_EDGE = hudBase({
  tags: [
    tag(0, { x: 80, y: 420, drown01: 0.5, bubble: HUD_TEXT.bubbleWith.water('Q') }),
    tag(1, { x: 1220, y: 300, bubble: HUD_TEXT.bubble.lowFlame }),
    tag(2, { x: -300, y: 200, onScreen: false, edgeAngle: angleTo(-300, 200), ghost: true, bubble: HUD_TEXT.bubbleWith.ghost('A') }),
    tag(3, { x: 100, y: 150, onScreen: false, edgeAngle: angleTo(100, 150) }),
  ],
  banner: { text: HUD_TEXT.banner.tideWarning, tone: 'warn', age: 0.5 },
  hint: HUD_TEXT.tutorialWith('Q', 'E')[1] ?? null,
});
const HUD_TEAM = hudBase({
  teamMode: 'pairs',
  players: ids.map((id) => hudPlayer(id, { team: TEAM_OF[id] ?? 0, isBot: false, label: `${id + 1}P`, score: id % 2 === 0 ? 7 : 4 })),
  tags: ids.map((id) => tag(id, { x: 300 + id * 220, y: 400, team: TEAM_OF[id] ?? 0, label: `${id + 1}P` })),
});
const HUD_COUNT = hudBase({ countdown: 3, roundIndex: 0, whim: 'meteor' });

// カウントダウン中に下中央へキャラがいる (ラウンド名を左下か右下へ逃がす確認用)
const HUD_COUNT_LOW = hudBase({ countdown: 3, roundIndex: 0, whim: 'meteor', tags: [tag(0, { x: 640, y: 600 }), tag(1, { x: 260, y: 640 }), tag(2, { x: 900, y: 300 })] });

const HUD_GATHER = hudBase({
  gatherPhase: true,
  tide: { stage: 0, stageCount: 6, secondsToNext: 9.4, warning: false, suddenDeath: false },
  players: ids.map((id) => hudPlayer(id, { charge: [60, 25, 0, 12][id] ?? 0, chargeLevel: ([2, 0, 0, 0] as const)[id] ?? 0, superReady: false })),
});
const HUD_LOWFLAME = hudBase({
  players: ids.map((id) => hudPlayer(id, { flame01: [0.18, 0.6, 0.05, 0.9][id] ?? 1, lowFlame: id === 0 || id === 2 })),
});

const WON_MATCH: MatchState = { ...MATCH, scores: [7, 10, 3, 1], finished: true, winners: [1] };
const WON_TEAM_MATCH: MatchState = { ...TEAM_MATCH, finished: true, teamScores: [15, 6, 0, 0], winners: [0, 2] };
const DRAW_SUMMARY: RoundSummary = { ...SUMMARY, ranking: [[0, 1], [2], [3]], gains: [] };
const NEW_AWARDS = [{ id: 'snuffer', playerId: 0, value: 2 }, { id: 'collector', playerId: 1, value: 9 }, { id: 'mostKo', playerId: 2, value: 4 }] as const;
const AWARDS_5 = [
  ...NEW_AWARDS, { id: 'survivor', playerId: 3, value: 40 }, { id: 'ghost', playerId: 0, value: 2 },
] as const;
/** 決着 / スコア発表 / 結果の表の場面 (勝ち・引き分け・チーム戦・ひとり旅・今日の島の新記録)。screenT = 3 は得点のカウントアップが終わった後。 */
export const TABLE_FRAMES: readonly UiFrame[] = [
  frame('roundEnd-ffa', 'roundEnd', { screenT: 3 }),
  frame('roundEnd-team', 'roundEnd', { screenT: 3, match: TEAM_MATCH, summary: TEAM_SUMMARY }),
  frame('roundEnd-draw', 'roundEnd', { screenT: 3, summary: DRAW_SUMMARY }),
  frame('scoreboard-count', 'scoreboard', { screenT: 1.1 }),
  frame('scoreboard-win', 'scoreboard', { screenT: 3, match: WON_MATCH }),
  frame('scoreboard-team-win', 'scoreboard', { screenT: 3, match: WON_TEAM_MATCH, summary: TEAM_SUMMARY }),
  frame('result-win', 'result', { screenT: 5, match: WON_MATCH, awards: AWARDS_5 }),
  frame('result-team-win', 'result', { screenT: 5, match: WON_TEAM_MATCH, summary: TEAM_SUMMARY, awards: AWARDS_5 }),
  frame('result-daily-new', 'result', { screenT: 5, mode: 'daily', match: WON_MATCH, newDailyBest: true, awards: NEW_AWARDS, cursor: 0 }),
  frame('result-daily', 'result', { screenT: 5, mode: 'daily', match: WON_MATCH, awards: [], cursor: 1 }),
  frame('result-journey-win', 'result', { screenT: 5, mode: 'journey', match: WON_MATCH, journey: JOURNEY, awards: NEW_AWARDS, cursor: 1 }),
];

export const HUD_FRAMES: readonly UiFrame[] = [
  ...TABLE_FRAMES,
  frame('playing-gather', 'playing', {}, HUD_GATHER),
  frame('playing-lowflame', 'playing', {}, HUD_LOWFLAME),
  frame('roundIntro', 'roundIntro', { roundConfig: null }, HUD_COUNT),
  frame('playing', 'playing', {}, HUD_BUSY, { debug: { fps: 60, frameMs: 8.3, simTick: 1234, stage: { drawCalls: 98, lightsDrawn: 24, lightsDropped: 0, tiledLights: true, quality: 'high' } } }),
  frame('playing-end', 'playing', {}, HUD_END),
  frame('roundEnd', 'roundEnd', {}, HUD_BUSY),
  frame('roundIntro-count-low', 'roundIntro', { introCountdown: 3, roundConfig: null }, HUD_COUNT_LOW),
  frame('playing-edge', 'playing', {}, HUD_EDGE),
  frame('playing-team', 'playing', { match: TEAM_MATCH }, HUD_TEAM),
  frame('roundIntro-sweep', 'roundIntro', { introCountdown: null, roundConfig: null }, hudBase({ whim: 'fog' })),
  frame('pause', 'playing', { pause: { owner: 'kb1', reason: 'user', cursor: 1, view: 'menu', lostDevice: null, confirm: null } }, HUD_BUSY),
  frame('pause-confirm', 'playing', { pause: { owner: 'kb1', reason: 'user', cursor: 4, view: 'menu', lostDevice: null, confirm: 'title' } }, HUD_BUSY),
  frame('pause-padLost', 'playing', { bindings: ['kb1', 'pad1', null, null], pause: { owner: null, reason: 'padLost', cursor: 0, view: 'menu', lostDevice: 'pad1', confirm: null } }, HUD_BUSY),
  // 席に付いていないパッド: 名前を出さず、パッドの番号だけを出す (「パッド のパッド…」にならない)
  frame('pause-padLost-unseated', 'playing', { pause: { owner: null, reason: 'padLost', cursor: 0, view: 'menu', lostDevice: 'pad2', confirm: null } }, HUD_BUSY),
  frame('pause-howto', 'playing', { pause: { owner: 'kb1', reason: 'user', cursor: 1, view: 'howto', lostDevice: null, confirm: null, howtoPage: 2 } }, HUD_BUSY),
  frame('pause-settings', 'playing', { pause: { owner: 'kb1', reason: 'user', cursor: 0, view: 'settings', lostDevice: null, confirm: null } }, HUD_BUSY),
];
