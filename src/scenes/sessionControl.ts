// セッション側の操作 (島の生成、ラウンドの開始、黒フェード、タイトル背景の試合、早送り、花火)。
// 島の生成は同期で数秒かかることがあるので、黒フェードが閉じ切ってから呼ぶ (F-15)。
import { createSession, fastForwardSession } from '../app/session';
import { EMPTY_COMBO } from '../app/feelRouter';
import { createHudFeed } from '../app/hudModel';
import { EMPTY_HOLD_MASK, EMPTY_LATCHES } from '../app/inputLatch';
import { stepLanternFeed } from '../app/lanternFeed';
import { createQuality } from '../app/quality';
import { EMPTY_SKIP_VOTE } from '../app/skipVote';
import { planFireworks } from '../app/effects';
import type { Settings } from '../app/saveTypes';
import { serializeSave } from '../app/save';
import { saveRaw } from '../app/storage';
import type { SaveData } from '../app/saveTypes';
import type { BotContext } from '../contracts/bots';
import type { QualityTier } from '../contracts/render';
import { FLOW_TIMING } from '../config/flow';
import { ATTRACT, LOOP } from '../config/integration';
import { DEFAULT_MODS } from '../config/tuning';
import { hash2 } from '../shared/rng';
import { clamp } from '../shared/math';
import { botContextOf, createMatch, nextRoundConfig, scoreRound } from '../sim/match';
import { createIslandStore, type BuiltIsland } from './islandStore';
import { createWorkerBuilder } from './islandWorkerClient';
import { generateIsland } from '../sim/terrain';
import type { IslandKind, MatchConfig, PlayerId, RoundConfig, RoundState } from '../sim/types';
import { BOT_DEPS, SAVE_KEY, isAttract, type Runtime } from './runtime';

/** 島の先読みを黒のまま待つ上限 (秒)。 */
const PREFETCH_WAIT_SEC = 3;

const NO_CONTEXT: BotContext = { matchScores: [0, 0, 0, 0], rubberBand: false, humanTargetMul: 1, singleHunter: false };

// ---- 島 (同じ島を何度も作らない。生成は 70〜1200ms、地面の塗りは 80〜100ms かかるので Worker で先に作る) ----

const islandStore = createIslandStore(createWorkerBuilder(), LOOP.islandCacheMax, ATTRACT_KEYS());

function ATTRACT_KEYS(): readonly string[] {
  return (Object.keys(ATTRACT.islandSeeds) as IslandKind[]).map((k) => `${k}:${ATTRACT.islandSeeds[k]}`);
}

/** 置いてあればそれ、無ければ同期で生成する (Worker が無い環境、先読みが間に合わなかったとき)。terrain は null = stage が塗る。 */
function builtIslandFor(kind: IslandKind, seed: number): BuiltIsland {
  const hit = islandStore.get(kind, seed);
  if (hit !== null) return hit;
  const built: BuiltIsland = { island: generateIsland(kind, seed), terrain: null };
  islandStore.put(kind, seed, built);
  return built;
}

/** タイトル背景の島 (種類ごとに固定の種で 3 つ。捨てない)。起動の直後に Worker で作り始める。 */
export function prefetchAttractIslands(): void {
  for (const kind of Object.keys(ATTRACT.islandSeeds) as IslandKind[]) islandStore.prefetch(kind, ATTRACT.islandSeeds[kind]);
}

/** この試合の次のラウンドの島を先に作り始める (roundIndex + 1。島の種と種類は得点に依らない)。 */
function prefetchNextRound(rt: Runtime, config: RoundConfig): void {
  const match = rt.flow.match;
  if (match === null) return;
  const next = nextRoundConfig({ ...match, roundIndex: config.roundIndex + 1 });
  islandStore.prefetch(next.islandKind, next.seed);
}

const configIsland = (config: RoundConfig, attract: boolean): { readonly kind: IslandKind; readonly seed: number } =>
  ({ kind: config.islandKind, seed: attract ? ATTRACT.islandSeeds[config.islandKind] : config.seed });

// ---- ラウンドの開始 ----

/** 黒フェードの裏で行う実際の組み立て。 */
export function executeStart(rt: Runtime, config: RoundConfig, attract: boolean): void {
  if (!attract) rt.audio.setMusicIntensity({ tideStage: 0, suddenDeath: false, fog: false, humansInWater01: 0, roundOver: false, preFight: true });   // タイトル背景の強度のまま戦闘の太鼓を予約しない
  if (!attract && config.roundIndex === 0) rt.padLostHandled.clear();   // 前の試合の切断済みの記録を持ち越さない
  rt.audio.primeMusic(2);   // 島の生成で止まる間も BGM が途切れないよう、先に予約しておく
  rt.dawn.value = rt.dawn.target;   // 黒フェードの裏で夜明けの光を目標へ (「もう一度」で夜明けのまま始まらない)
  const at = configIsland(config, attract);
  const { island, terrain } = builtIslandFor(at.kind, at.seed);
  rt.stage.buildIsland(island, config.whim, terrain ?? undefined);
  if (!attract) prefetchNextRound(rt, config);
  const session = createSession(BOT_DEPS, config, island, attract, Math.floor(hash2(config.seed, config.roundIndex, 0x5e) * 0x7fffffff));
  rt.session = session;
  rt.actors.buildRound(session.curr);
  rt.latches = EMPTY_LATCHES;
  rt.holdMask = EMPTY_HOLD_MASK;
  rt.lastAlpha = 1;
  rt.fireworks = [];
  rt.combo = EMPTY_COMBO;
  rt.skipVote = EMPTY_SKIP_VOTE;
  rt.skipProgress = null;
  rt.fighting = attract;
  rt.humansOutSent = false;
  rt.endedSent = false;
  rt.eventCounts = {};
  rt.frameEvents = [];
  rt.progress = { t: 0, dist: 0, x: null, z: null, dashed: false, bursted: false, gusted: false };
  if (!attract && (config.roundIndex === 0 || rt.flow.match?.roundIndex === 0)) rt.feed = createHudFeed(!rt.flow.save.tutorialDone);
  const ledger = (attract ? rt.attractMatch : rt.flow.match)?.lanternLedger.length ?? 0;
  rt.lanternFeed = stepLanternFeed(rt.lanternFeed, ledger, false, true, 0, FLOW_TIMING.lanternStagger).feed;
  rt.lanternPitch = 0;
}

/** 黒フェードを閉じてから executeStart を呼ぶよう予約する。 */
export function requestRound(rt: Runtime, config: RoundConfig, attract: boolean): void {
  const at = configIsland(config, attract);
  islandStore.prefetch(at.kind, at.seed);
  rt.pending = { config, attract };
  rt.fade = { phase: 'closing', t: rt.fade.phase === 'closing' ? rt.fade.t : 0 };
}

/** 予約済みの開始をフェードを待たずにすぐ実行する (beginFight の前、advance)。 */
export function flushPending(rt: Runtime): void {
  const p = rt.pending;
  if (p === null) return;
  rt.pending = null;
  executeStart(rt, p.config, p.attract);
  rt.fade = { phase: 'idle', t: 0 };
  rt.fadeRect.setAlpha(0);
}

/** 島を作っている最中なら、黒フェードを閉じたまま待つ。最大 PREFETCH_WAIT_SEC (Worker が応答しないとき同期の生成へ戻る)。 */
function waitingForIsland(rt: Runtime): boolean {
  const p = rt.pending;
  if (p === null || rt.fade.t >= FLOW_TIMING.fade + PREFETCH_WAIT_SEC) return false;
  const at = configIsland(p.config, p.attract);
  return islandStore.isPending(at.kind, at.seed);
}

export function stepFade(rt: Runtime, realDt: number): void {
  const fadeSec = FLOW_TIMING.fade;
  if (rt.fade.phase === 'idle') return;
  rt.fade.t += realDt;
  if (rt.fade.phase === 'closing') {
    rt.fadeRect.setAlpha(clamp(rt.fade.t / fadeSec, 0, 1));
    if (rt.fade.t < fadeSec) return;
    if (waitingForIsland(rt)) return;   // 先読みの完了を黒のまま待つ (描画は止めない)
    const p = rt.pending;
    rt.pending = null;
    if (p !== null) executeStart(rt, p.config, p.attract);
    rt.fade = { phase: 'opening', t: 0 };
    return;
  }
  rt.fadeRect.setAlpha(clamp(1 - rt.fade.t / fadeSec, 0, 1));
  if (rt.fade.t >= fadeSec) rt.fade = { phase: 'idle', t: 0 };
}

// ---- タイトル背景の試合 (CPU 4体、ふつう、個人戦、先取3点) ----

function attractConfig(baseSeed: number): MatchConfig {
  return {
    mode: 'versus', teamMode: 'ffa', goal: ATTRACT.goal, fixedRounds: null, islandChoice: 'random', baseSeed, presets: null, whimOverride: null, rubberBand: false,
    participants: ATTRACT.styles.map((botStyle, i) => ({ id: i as PlayerId, team: i as PlayerId, isBot: true, botLevel: 'normal', botStyle, mods: DEFAULT_MODS })),
  };
}

export function startAttract(rt: Runtime): void {
  if (isAttract(rt) || (rt.pending?.attract === true)) return;
  prefetchAttractIslands();
  const seed = rt.params.seed ?? ATTRACT.fallbackSeed;
  rt.attractMatch = createMatch(attractConfig(seed));
  rt.attractWait = 0;
  requestRound(rt, nextRoundConfig(rt.attractMatch), true);
}

/** 決着した背景の試合を一定時間見せてから、次のラウンドへ。 */
export function stepAttract(rt: Runtime, realDt: number): void {
  const s = rt.session;
  const match = rt.attractMatch;
  if (s === null || !s.attract || match === null || s.curr.phase !== 'ended' || rt.pending !== null) return;
  rt.attractWait += realDt;
  if (rt.attractWait < ATTRACT.pauseSec) return;
  rt.attractWait = 0;
  const scored = scoreRound(match, s.curr).match;
  const next = scored.finished ? createMatch(attractConfig(scored.config.baseSeed + 1)) : scored;
  rt.attractMatch = next;
  requestRound(rt, nextRoundConfig(next), true);
}

// ---- 試合の操作 ----

export function beginFight(rt: Runtime): void {
  flushPending(rt);
  rt.fighting = true;
  rt.latches = EMPTY_LATCHES;
}

export function stopSession(rt: Runtime): void {
  rt.session = null;
  rt.pending = null;
  rt.fighting = false;
  rt.attractMatch = null;
  rt.fade = { phase: 'idle', t: 0 };
  rt.fadeRect.setAlpha(0);
  rt.dawn.target = 0;
  rt.fireworks = [];
}

export function botContextFor(rt: Runtime): BotContext {
  const match = isAttract(rt) ? rt.attractMatch : rt.flow.match;
  return match === null ? NO_CONTEXT : botContextOf(match);
}

/** 決着まで描画なしで進める。終わったら onEnded(最後の状態) (途中の演出イベントは捨てる)。 */
export function fastForward(rt: Runtime, onEnded: (final: RoundState) => void): void {
  flushPending(rt);
  if (rt.session === null) return;
  const r = fastForwardSession(BOT_DEPS, rt.session, botContextFor(rt), LOOP.fastForwardMaxSec);
  rt.session = r.session;
  for (const [type, n] of Object.entries(r.eventCounts)) rt.eventCounts[type] = (rt.eventCounts[type] ?? 0) + n;
  rt.frameEvents = [];
  if (r.ended && !rt.endedSent) {
    rt.endedSent = true;
    onEnded(r.session.curr);
  }
}

// ---- 花火、夜明け、画質、保存 ----

export function launchFireworks(rt: Runtime, ids: readonly PlayerId[]): void {
  const seed = rt.session?.curr.config.seed ?? 0;
  for (const shot of planFireworks(ids, seed)) rt.fireworks.push({ at: rt.realTime + shot.delaySec, x: shot.x, y: shot.y, z: shot.z, color: shot.color });
}

export function stepFireworks(rt: Runtime): void {
  if (rt.fireworks.length === 0) return;
  const due = rt.fireworks.filter((f) => f.at <= rt.realTime);
  if (due.length === 0) return;
  rt.fireworks = rt.fireworks.filter((f) => f.at > rt.realTime);
  for (const f of due) {
    rt.actors.launchFirework(f.x, f.y, f.z, f.color);
    rt.audio.playSfx('firework');
  }
}

export function stepDawn(rt: Runtime, realDt: number): void {
  const d = rt.dawn;
  const step = realDt / LOOP.dawnSec;
  d.value = d.target > d.value ? Math.min(d.target, d.value + step) : Math.max(d.target, d.value - step);
}

/** 設定の画質と URL の指定から、画質の状態を決める。?quality= は設定に勝ち、?e2e=1 は指定が無ければ低に固定。 */
export function applyQualitySetting(rt: Runtime, setting: Settings['quality'], ignoreUrl = false): void {
  const forced = ignoreUrl ? null : rt.params.quality ?? (rt.params.e2e ? 'low' : null);
  const tier: QualityTier = forced ?? (setting === 'auto' ? rt.quality.tier : setting);
  const locked = forced !== null || setting !== 'auto';
  rt.quality = createQuality(tier, locked);
  rt.stage.setQuality(tier);
  rt.actors.setQuality(tier);
}

export function persistSave(rt: Runtime, data: SaveData): void {
  saveRaw(rt.storage, SAVE_KEY, serializeSave(data));
}
