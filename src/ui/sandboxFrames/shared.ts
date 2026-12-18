// ?sandbox=ui の場面で共有する固定のサンプル (UiModel の部品)。本番のファイルからは import されない。
import type Phaser from 'phaser';
import type { DeviceId, FlowState, LobbySlot, Screen } from '../../app/flowTypes';
import type { HeadTag, HudModel, HudPlayer, UiModel } from '../../contracts/ui';
import { PLAYER_COLORS } from '../../config/palette';
import { VIEW_H, VIEW_W } from '../../config/world';
import type { MatchConfig, MatchState, ParticipantSpec, PlayerId, RoundSummary } from '../../sim/types';

export const SAVE = {
  version: 1 as const,
  settings: { bgmVolume: 0.6, seVolume: 0.8, quality: 'auto' as const, shake: 'strong' as const, rumble: true },
  tutorialDone: false,
  journeyStars: [3, 2, 0, 0, 0, 0],
  journeyBestNight: 2,
  dailyBest: { dateKey: '2026-12-13', score: 14 },
  totals: { matches: 3, kos: 9 },
};
export const MODS = { dashCooldownMul: 1, knockbackTakenMul: 1, moveSpeedMul: 1, flameRegenMul: 1 };
export const ids: readonly PlayerId[] = [0, 1, 2, 3];
export const PARTS: readonly ParticipantSpec[] = ids.map((id) => ({ id, team: id, isBot: id >= 2, botLevel: 'normal', botStyle: 'rusher', mods: MODS }));
export const CONFIG: MatchConfig = {
  mode: 'versus', teamMode: 'ffa', goal: 10, fixedRounds: null, participants: PARTS, islandChoice: 'random', baseSeed: 1, presets: null, whimOverride: null, rubberBand: true,
};
export const SUMMARY: RoundSummary = {
  roundIndex: 1, islandKind: 'twin', whim: 'fog', duration: 62, ranking: [[1], [0], [2], [3]], winnerTeam: null,
  gains: [
    { id: 1, reason: 'first', points: 3 }, { id: 1, reason: 'ko', points: 1 }, { id: 1, reason: 'ko', points: 1 },
    { id: 0, reason: 'second', points: 1 }, { id: 0, reason: 'assist', points: 1 },
  ],
  stats: [null, null, null, null],
};
export const MATCH: MatchState = {
  config: CONFIG, roundIndex: 2, scores: [7, 10, 3, 1], teamScores: [7, 10, 3, 1], history: [SUMMARY], lastWhim: 'fog', nextWhimOverride: null,
  lanternLedger: [], finished: false, winners: [1], rng: 1,
};

export const slot = (over: Partial<LobbySlot>): LobbySlot => ({ kind: 'empty', device: null, ready: false, botLevel: 'normal', botStyle: 'rusher', team: 0, notice: null, ...over });
export const BASE_FLOW: FlowState = {
  screen: 'title', screenT: 1, lastPressT: -1, introCountdown: null, cursor: 0, mode: 'versus',
  lobby: { slots: [slot({}), slot({}), slot({}), slot({})], options: { teamMode: 'ffa', botCount: 1, botLevel: 'normal', goal: 10, island: 'random' }, cursor: 0, countdown: null },
  journey: null, match: MATCH, bindings: ['kb1', 'kb2', null, null], roundConfig: null, summary: SUMMARY, awards: [], pause: null, spectate: null,
  hints: { step: 0, movedDist: 0, warnT: 0, shownWater: false, shownBonfire: false, shownGhost: false, gustDone: false },
  save: SAVE, dateKey: '2026-12-13', returnTo: null, newDailyBest: false, fastIntro: false, seed: 1,
};
export const CONNECTED: Readonly<Record<DeviceId, boolean>> = { kb1: true, kb2: true, kb3: true, kb4: true, pad0: true, pad1: false, pad2: false, pad3: false };

export const hudPlayer = (id: PlayerId, over: Partial<HudPlayer> = {}): HudPlayer => ({
  id, label: id >= 2 ? 'CPU' : `${id + 1}P`, color: PLAYER_COLORS[id] ?? 0xffffff, team: id, isBot: id >= 2, score: [7, 10, 3, 1][id] ?? 0, flame01: [0.9, 0.35, 0.7, 0.5][id] ?? 1, alive: true,
  charge: [100, 50, 20, 0][id] ?? 0, chargeLevel: ([3, 1, 0, 0] as const)[id] ?? 0, lowFlame: false, superReady: id === 0, ...over,
});
export const tag = (id: PlayerId, over: Partial<HeadTag>): HeadTag => ({
  id, label: id >= 2 ? 'CPU' : `${id + 1}P`, color: PLAYER_COLORS[id] ?? 0xffffff, x: 640, y: 360, onScreen: true, edgeAngle: 0, ghost: false, drown01: 0, gustImmune: false, bubble: null, team: null, ...over,
});
export const angleTo = (x: number, y: number): number => Math.atan2(y - VIEW_H / 2, x - VIEW_W / 2);

export function hudBase(over: Partial<HudModel>): HudModel {
  return {
    roundIndex: 1, islandName: 'ふたご山', whim: 'fog', teamMode: 'ffa', goal: 10, gatherPhase: false,
    tide: { stage: 2, stageCount: 6, secondsToNext: 11.2, warning: false, suddenDeath: false },
    players: ids.map((id) => hudPlayer(id)), tags: [], banner: null, countdown: null, koFeed: [], hint: null, skip: null, ...over,
  };
}
export const TEAM_OF = [0, 1, 0, 1] as const;
export const JOURNEY = { night: 3, lives: 2, lastStars: 2, cleared: true };
export const TEAM_PARTS: readonly ParticipantSpec[] = ids.map((id) => ({ ...(PARTS[id] as ParticipantSpec), team: TEAM_OF[id] ?? 0, isBot: id >= 3 }));
export const TEAM_MATCH: MatchState = { ...MATCH, config: { ...CONFIG, teamMode: 'pairs', participants: TEAM_PARTS }, teamScores: [9, 6, 0, 0], scores: [5, 3, 4, 3], winners: [0, 2] };
export const TEAM_SUMMARY: RoundSummary = {
  ...SUMMARY, winnerTeam: 0, ranking: [[0, 2], [1, 3]],
  gains: [{ id: 0, reason: 'first', points: 3 }, { id: 2, reason: 'first', points: 3 }, { id: 0, reason: 'ko', points: 1 }, { id: 1, reason: 'assist', points: 1 }],
};

/** 部品の見本帳の 1 ページ。root の中に組み立てて、毎フレーム update する。 */
export interface GalleryFrame {
  readonly kind: 'gallery';
  readonly name: string;
  build(scene: Phaser.Scene, root: Phaser.GameObjects.Container): { update(realTime: number): void };
}
export type SandboxFrame = UiFrame | GalleryFrame;

export interface UiFrame { readonly kind: 'ui'; readonly name: string; readonly model: (realTime: number) => UiModel }
export function frame(name: string, screen: Screen, flow: Partial<FlowState>, hud: HudModel | null = null, extra: Partial<UiModel> = {}): UiFrame {
  return { kind: 'ui', name, model: (realTime) => ({ flow: { ...BASE_FLOW, screen, ...flow }, hud, debug: null, realTime, connected: CONNECTED, audioLocked: false, ...extra }) };
}

