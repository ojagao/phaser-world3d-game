// ?sandbox=ui のメニュー系の場面 (タイトル、モード選択、ロビー、旅の地図、あそびかた、設定、スコア、結果)。
import type { FlowState, LobbySlot } from '../../app/flowTypes';
import type { MatchState } from '../../sim/types';
import type { UiFrame } from './shared';
import { BASE_FLOW, CONFIG, JOURNEY, MATCH, TEAM_MATCH, TEAM_SUMMARY, frame, slot } from './shared';


const TIE_MATCH: MatchState = { ...MATCH, config: { ...CONFIG, goal: 5 }, scores: [6, 6, 1, 0] };

const LOBBY_SLOTS: readonly LobbySlot[] = [
  slot({ kind: 'human', device: 'kb1', ready: true }),
  slot({ kind: 'human', device: 'kb2', notice: 'arrowsOff' }),
  slot({ kind: 'bot', botStyle: 'camper', botLevel: 'hard' }),
  slot({}),
];
const LOBBY_SLOTS_PADS: readonly LobbySlot[] = [
  slot({ kind: 'human', device: 'pad0', ready: true }),
  slot({ kind: 'human', device: 'pad1' }),
  slot({ kind: 'human', device: 'kb4', team: 1 }),
  slot({ kind: 'bot', botStyle: 'opportunist', team: 1 }),
];

const TEAM_FLOW: Partial<FlowState> = { match: TEAM_MATCH, summary: TEAM_SUMMARY, lobby: { slots: LOBBY_SLOTS_PADS, options: { teamMode: 'pairs', botCount: 1, botLevel: 'hard', goal: 15, island: 'atoll' }, cursor: 0, countdown: null } };


const OPTIONS = { teamMode: 'ffa', botCount: 1, botLevel: 'normal', goal: 10, island: 'random' } as const;
const lobby = (slots: readonly LobbySlot[], over: Partial<FlowState['lobby']> = {}, options: Partial<FlowState['lobby']['options']> = {}): Partial<FlowState> => ({
  lobby: { slots, options: { ...OPTIONS, ...options }, cursor: 0, countdown: null, ...over },
});
const BOT = (style: LobbySlot['botStyle'], level: LobbySlot['botLevel'], team: LobbySlot['team'] = 0): LobbySlot => slot({ kind: 'bot', botStyle: style, botLevel: level, team });
/** ロビーの全状態: 参加 1〜4 人、キーボードとパッドの混在、CPU 枠、チーム分け 3 種、準備 OK、カウントダウン、注意書き。 */
const LOBBY_FRAMES: readonly UiFrame[] = [
  frame('lobby-empty', 'lobby', lobby([slot({}), slot({}), slot({}), slot({})])),
  frame('lobby-solo', 'lobby', lobby([slot({ kind: 'human', device: 'kb1' }), BOT('rusher', 'normal'), slot({}), slot({})], { cursor: 1 })),
  frame('lobby-solo-ready', 'lobby', lobby([slot({ kind: 'human', device: 'kb1', ready: true }), BOT('rusher', 'normal'), BOT('camper', 'normal'), BOT('opportunist', 'normal')], { cursor: 1 }, { botCount: 3 })),
  frame('lobby-arrows', 'lobby', lobby([slot({ kind: 'human', device: 'kb1', ready: true }), slot({ kind: 'human', device: 'kb2', notice: 'arrowsOff' }), BOT('camper', 'normal'), slot({})], { cursor: 0 })),
  frame('lobby-three', 'lobby', lobby([slot({ kind: 'human', device: 'kb1' }), slot({ kind: 'human', device: 'kb2', ready: true }), slot({ kind: 'human', device: 'pad0' }), slot({})], { cursor: 0 }, { botCount: 0 })),
  frame('lobby-four', 'lobby', lobby([slot({ kind: 'human', device: 'kb1', ready: true }), slot({ kind: 'human', device: 'kb3' }), slot({ kind: 'human', device: 'pad0', ready: true }), slot({ kind: 'human', device: 'pad1' })], { cursor: 2 }, { botCount: 0, botLevel: 'hard' })),
  frame('lobby-coop', 'lobby', lobby([slot({ kind: 'human', device: 'kb1' }), slot({ kind: 'human', device: 'pad0', ready: true }), BOT('rusher', 'normal', 1), BOT('camper', 'normal', 1)], { cursor: 0 }, { teamMode: 'humansVsCpu' })),
  frame('lobby-pairs', 'lobby', lobby([slot({ kind: 'human', device: 'kb1', ready: true }), slot({ kind: 'human', device: 'kb2', team: 1 }), BOT('opportunist', 'hard'), BOT('rusher', 'hard', 1)], { cursor: 0 }, { teamMode: 'pairs', goal: 15, island: 'atoll' })),
  frame('lobby-countdown', 'lobby', lobby([slot({ kind: 'human', device: 'kb1', ready: true }), slot({ kind: 'human', device: 'pad0', ready: true }), BOT('rusher', 'normal'), BOT('camper', 'normal')], { cursor: 3, countdown: 2.4 }, { botCount: 2, goal: 5, island: 'twin' })),
  frame('lobby-daily', 'lobby', { ...lobby([slot({ kind: 'human', device: 'kb1' }), BOT('rusher', 'normal'), slot({}), slot({})], { cursor: 2 }), mode: 'daily' }, null, { audioLocked: true }),
];

export const MENU_FRAMES: readonly UiFrame[] = [
  frame('title', 'title', {}, null, { audioLocked: true }),
  frame('modeSelect', 'modeSelect', { cursor: 1 }),
  frame('lobby', 'lobby', { lobby: { ...BASE_FLOW.lobby, slots: LOBBY_SLOTS, cursor: 1 } }, null, { audioLocked: true }),
  frame('lobby-pads', 'lobby', { lobby: { slots: LOBBY_SLOTS_PADS, options: { teamMode: 'pairs', botCount: 1, botLevel: 'hard', goal: 15, island: 'atoll' }, cursor: 0, countdown: 2.4 } }),
  frame('journeyMap', 'journeyMap', { mode: 'journey', cursor: 2, journey: JOURNEY }),
  frame('howto', 'howto', { howtoPage: 0 }),
  ...[1, 2, 3, 4].map((i) => frame(`howto-${i + 1}`, 'howto', { howtoPage: i })),
  frame('settings', 'settings', { cursor: 2 }),
  frame('scoreboard', 'scoreboard', {}),
  frame('result', 'result', { cursor: 0, awards: [{ id: 'mostKo', playerId: 1, value: 4 }, { id: 'survivor', playerId: 0, value: 40 }, { id: 'ghost', playerId: 2, value: 2 }] }),
  frame('result-awards5', 'result', { cursor: 0, awards: [
    { id: 'mostKo', playerId: 1, value: 4 }, { id: 'survivor', playerId: 0, value: 40 }, { id: 'recoverer', playerId: 2, value: 3 },
    { id: 'clasher', playerId: 3, value: 2 }, { id: 'ghost', playerId: 1, value: 2 },
  ] }),
  frame('scoreboard-tie', 'scoreboard', { match: TIE_MATCH }),
  frame('result-journey', 'result', { mode: 'journey', journey: JOURNEY, cursor: 1 }),
  frame('scoreboard-team', 'scoreboard', TEAM_FLOW),
  frame('result-team', 'result', TEAM_FLOW),
  frame('lobby-team', 'lobby', TEAM_FLOW),
  ...LOBBY_FRAMES,
  frame('result-journey-lose', 'result', { mode: 'journey', journey: { night: 3, lives: 2, lastStars: null, cleared: false }, cursor: 0, screenT: 5 }),
  frame('result-journey-nolives', 'result', { mode: 'journey', journey: { night: 4, lives: 0, lastStars: null, cleared: false }, cursor: 0, screenT: 5 }),
];
