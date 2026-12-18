// window.__GAME__ (H-3。常に有効)。引数を検証して、範囲外は無視し console.warn する。flow を迂回しない。
import type { Screen } from './flowTypes';
import type { QualityTier } from '../contracts/render';
import { normalizeQuickStart, buildQuickStart } from '../scenes/quickStart';
import type { GameMode, MatchConfig, WhimKind } from '../sim/types';
import type { DeviceId } from './flowTypes';

export interface RoundView {
  time: number; tick: number; phase: 'fight' | 'ended';
  tide: { stage: number; level: number; warning: boolean; suddenDeath: boolean };
  players: { id: number; alive: boolean; isBot: boolean; x: number; y: number; z: number; flame: number; charge: number; chargeLevel: number; action: string; inWater: boolean }[];
  items: number; embers: number; bigEmbers: number; emberWarns: number; meteors: number; bonfiresLit: number;
  eventCounts: Record<string, number>;
}
export interface PerfView {
  fps: number; frameMs: number; drawCalls: number; lightsDrawn: number; lightsDropped: number; tiledLights: boolean; quality: string;
  meshes: number; lights: number; emitters: number;
}
export interface GameDebugApi {
  readonly ready: boolean;
  readonly version: string;
  getFlow(): { screen: Screen; paused: boolean; mode: GameMode | null; cursor: number; introCountdown: number | null };
  getRound(): RoundView | null;
  getMatch(): { roundIndex: number; scores: number[]; finished: boolean; winners: number[] } | null;
  getPerf(): PerfView;
  getErrors(): string[];
  worldToScreen(x: number, y: number, z: number): { x: number; y: number; onScreen: boolean };
  quickStart(opts?: unknown): void;
  setAutopilot(on: boolean): void;
  setTimeScale(scale: number): void;
  advance(seconds: number): void;
  setWhim(whim: WhimKind): void;
  setQuality(tier: 'auto' | 'high' | 'mid' | 'low'): void;
  toggleDebugOverlay(): void;
}

/** GameScene が実装する、検証済みの引数を受ける口。 */
export interface DebugDeps {
  readonly version: string;
  isReady(): boolean;
  getFlow: GameDebugApi['getFlow'];
  getRound: GameDebugApi['getRound'];
  getMatch: GameDebugApi['getMatch'];
  getPerf: GameDebugApi['getPerf'];
  getErrors: GameDebugApi['getErrors'];
  worldToScreen: GameDebugApi['worldToScreen'];
  quickStartDefaults(): { readonly dateKey: string; readonly seed: number };
  quickStart(config: MatchConfig, bindings: readonly (DeviceId | null)[]): void;
  setAutopilot(on: boolean): void;
  setTimeScale(scale: number): void;
  advance(seconds: number): void;
  setWhim(whim: WhimKind): void;
  setQuality(tier: 'auto' | QualityTier): void;
  toggleDebugOverlay(): void;
}

declare global {
  interface Window { __GAME__?: GameDebugApi }
}

const WHIMS: readonly WhimKind[] = ['none', 'fog', 'meteor'];
const QUALITIES: readonly ('auto' | QualityTier)[] = ['auto', 'high', 'mid', 'low'];
const MAX_ADVANCE_SEC = 600;
const MIN_SPEED = 1;
const MAX_SPEED = 8;

function warn(message: string): void {
  console.warn(`__GAME__: ${message}`);
}

export function installDebugApi(deps: DebugDeps): void {
  const api: GameDebugApi = {
    get ready() { return deps.isReady(); },
    version: deps.version,
    getFlow: () => deps.getFlow(),
    getRound: () => deps.getRound(),
    getMatch: () => deps.getMatch(),
    getPerf: () => deps.getPerf(),
    getErrors: () => deps.getErrors(),
    worldToScreen: (x, y, z) => deps.worldToScreen(x, y, z),
    quickStart(raw?: unknown): void {
      const { opts, warnings } = normalizeQuickStart(raw);
      warnings.forEach(warn);
      const { config, bindings } = buildQuickStart(opts, deps.quickStartDefaults());
      deps.quickStart(config, bindings);
    },
    setAutopilot(on: boolean): void {
      if (typeof on !== 'boolean') { warn('setAutopilot は true / false を渡してください'); return; }
      deps.setAutopilot(on);
    },
    setTimeScale(scale: number): void {
      if (typeof scale !== 'number' || !(scale >= MIN_SPEED && scale <= MAX_SPEED)) { warn(`setTimeScale は ${MIN_SPEED}〜${MAX_SPEED} です (${String(scale)})`); return; }
      deps.setTimeScale(scale);
    },
    advance(seconds: number): void {
      if (typeof seconds !== 'number' || !(seconds > 0 && seconds <= MAX_ADVANCE_SEC)) { warn(`advance は 0 より大きく ${MAX_ADVANCE_SEC} 以下の秒数です (${String(seconds)})`); return; }
      deps.advance(seconds);
    },
    setWhim(whim: WhimKind): void {
      if (!WHIMS.includes(whim)) { warn(`setWhim の値が不正です (${String(whim)})`); return; }
      deps.setWhim(whim);
    },
    setQuality(tier): void {
      if (!QUALITIES.includes(tier)) { warn(`setQuality の値が不正です (${String(tier)})`); return; }
      deps.setQuality(tier);
    },
    toggleDebugOverlay: () => deps.toggleDebugOverlay(),
  };
  window.__GAME__ = api;
}

