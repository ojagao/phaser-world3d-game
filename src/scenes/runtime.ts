// GameScene の実行時の状態 (配線の持ち物)。E-4 の例外: 層をつなぐ配線の状態で、毎フレーム書き換える。
// 計算は app-logic の純関数にあり、ここは状態の置き場と、flow へのイベントの流し込みだけ。
import type Phaser from 'phaser';
import { botDriver, type BotMemory } from '../bots';
import { runEffects, type EffectDeps } from '../app/effects';
import { EMPTY_COMBO, type ComboState } from '../app/feelRouter';
import { flowReduce } from '../app/flow';
import type { DeviceId, FlowEvent, FlowState } from '../app/flowTypes';
import { createHudFeed, type HudFeedState } from '../app/hudModel';
import { EMPTY_HOLD_MASK, EMPTY_LATCHES, type HoldMask, type LatchMap } from '../app/inputLatch';
import { EMPTY_LANTERN_FEED, type LanternFeed } from '../app/lanternFeed';
import { createQuality, type QualityState } from '../app/quality';
import type { StorageLike } from '../app/storage';
import { createClock, type SimClock } from '../app/simClock';
import { EMPTY_SKIP_VOTE, type SkipVote } from '../app/skipVote';
import type { Session, SessionDeps } from '../app/session';
import type { AudioEngine } from '../contracts/audio';
import type { InputHub } from '../contracts/input';
import type { Actors, CameraMode, Stage } from '../contracts/render';
import type { UiLayer } from '../contracts/ui';
import type { UrlParams } from '../shared/urlParams';
import type { MatchState, PlayerId, RoundConfig, SimEvent } from '../sim/types';

export const SAVE_KEY = 'michishio.save.v1';
export const BOT_DEPS: SessionDeps<BotMemory> = { bots: botDriver };
export const ALL_DEVICES: readonly DeviceId[] = ['kb1', 'kb2', 'kb3', 'kb4', 'pad0', 'pad1', 'pad2', 'pad3'];

export interface PendingStart { readonly config: RoundConfig; readonly attract: boolean }
export interface FadeState { phase: 'idle' | 'closing' | 'opening'; t: number }
export interface CameraState { mode: CameraMode; focusIds: readonly PlayerId[]; duration: number; t: number }
export interface FireworkJob { at: number; readonly x: number; readonly y: number; readonly z: number; readonly color: number }
export interface ProgressAcc { t: number; dist: number; x: number | null; z: number | null; dashed: boolean; bursted: boolean; gusted: boolean }

export interface Runtime {
  readonly params: UrlParams;
  readonly scene: Phaser.Scene;
  readonly stage: Stage;
  readonly actors: Actors;
  readonly ui: UiLayer;
  readonly audio: AudioEngine;
  readonly input: InputHub;
  readonly fadeRect: Phaser.GameObjects.Rectangle;
  readonly storage: StorageLike | null;
  readonly effectDeps: EffectDeps;
  flow: FlowState;
  /** 切断を検出して自動ポーズを開いたパッド。つなぎ直すまで開き直さない。 */
  readonly padLostHandled: Set<DeviceId>;
  session: Session<BotMemory> | null;
  attractMatch: MatchState | null;
  attractWait: number;
  /** beginFight 済みか (false の間は sim を進めない)。タイトル背景は常に true。 */
  fighting: boolean;
  pending: PendingStart | null;
  fade: FadeState;
  clock: SimClock;
  latches: LatchMap;
  /** ポーズを閉じた押下の印。離すまでそのボタンは試合の入力にしない (E-3)。 */
  holdMask: HoldMask;
  /** 直近に sim を進めたフレームの補間 alpha (ポーズ中はこれを使って体を動かさない)。 */
  lastAlpha: number;
  combo: ComboState;
  feed: HudFeedState;
  lanternFeed: LanternFeed;
  lanternPitch: number;
  skipVote: SkipVote;
  skipProgress: readonly number[] | null;
  quality: QualityState;
  camera: CameraState;
  dawn: { value: number; target: number };
  fireworks: FireworkJob[];
  progress: ProgressAcc;
  frameEvents: SimEvent[];
  eventCounts: Record<string, number>;
  autopilot: boolean;
  debugOverlay: boolean;
  humansOutSent: boolean;
  endedSent: boolean;
  lastPaused: boolean;
  realTime: number;
  lastNowMs: number | null;
  frameMs: number;
  fps: number;
  ready: boolean;
}

export function initialState(): Pick<Runtime,
  'session' | 'attractMatch' | 'attractWait' | 'fighting' | 'pending' | 'fade' | 'clock' | 'latches' | 'holdMask' | 'lastAlpha' | 'combo' | 'feed' | 'lanternFeed' | 'lanternPitch'
  | 'skipVote' | 'skipProgress' | 'quality' | 'camera' | 'dawn' | 'fireworks' | 'progress' | 'frameEvents' | 'eventCounts' | 'autopilot' | 'debugOverlay'
  | 'humansOutSent' | 'endedSent' | 'lastPaused' | 'realTime' | 'lastNowMs' | 'frameMs' | 'fps' | 'ready'> {
  return {
    session: null, attractMatch: null, attractWait: 0, fighting: false, pending: null, fade: { phase: 'idle', t: 0 }, clock: createClock(),
    latches: EMPTY_LATCHES, holdMask: EMPTY_HOLD_MASK, lastAlpha: 1, combo: EMPTY_COMBO, feed: createHudFeed(false), lanternFeed: EMPTY_LANTERN_FEED, lanternPitch: 0,
    skipVote: EMPTY_SKIP_VOTE, skipProgress: null, quality: createQuality('high', false),
    camera: { mode: 'attract', focusIds: [], duration: 0, t: 0 }, dawn: { value: 0, target: 0 }, fireworks: [],
    progress: { t: 0, dist: 0, x: null, z: null, dashed: false, bursted: false, gusted: false }, frameEvents: [], eventCounts: {},
    autopilot: false, debugOverlay: false, humansOutSent: false, endedSent: false, lastPaused: false, realTime: 0, lastNowMs: null,
    frameMs: 16.7, fps: 60, ready: false,
  };
}

/** flow にイベントを流し、返ってきた effects を実行する。 */
export function dispatch(rt: Runtime, event: FlowEvent): void {
  const result = flowReduce(rt.flow, event);
  rt.flow = result.state;
  runEffects(result.effects, rt.effectDeps);
}

/** 現在のマッチ (対戦中は flow、メニューの背景は attract)。 */
export function currentMatch(rt: Runtime): MatchState | null {
  return rt.flow.match ?? rt.attractMatch;
}

export const isAttract = (rt: Runtime): boolean => rt.session?.attract === true;
