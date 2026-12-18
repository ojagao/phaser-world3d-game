// HUD のモデル (A-9-1、A-11)。純粋関数。イベントから帯・KO ログ・吹き出しを積み (stepHudFeed)、状態から HudModel を組む (buildHudModel)。
import { CONTROL_LABELS } from '../config/controls';
import { PLAYER_COLORS } from '../config/palette';
import { HUD_TEXT } from '../config/text/hud';
import { NAMES } from '../config/text/names';
import { CHARGE, FLAME, TIDE, WATER } from '../config/tuning';
import { VIEW_H, VIEW_W } from '../config/world';
import type { ScreenPoint } from '../contracts/render';
import type { HeadTag, HudModel, HudPlayer } from '../contracts/ui';
import { lerp } from '../shared/math';
import { chargeLevel, getPlayer } from '../sim/players';
import { nextTideLevel } from '../sim/tideMath';
import type { PlayerId, PlayerState, RoundState, SimEvent } from '../sim/types';
import type { DeviceId, FlowState } from './flowTypes';

type Banner = NonNullable<HudModel['banner']>;
type KoEntry = HudModel['koFeed'][number];

export type BubbleKind = 'water' | 'lowFlame' | 'ghost' | 'ember' | 'super';

/**
 * イベントから積む表示用の状態。bubbles (吹き出しの種類。文言はモデルを組むときに席の操作名で作る) と bubbleAge と seen の添字 = PlayerId (長さ4)。
 * bubblesEnabled = 状況ヒントの吹き出しを出すか (tutorialDone が false のあいだだけ true にする)。seen = 出した種類のビット。
 * 初期値は createHudFeed で作る (E-8 の3項目に、吹き出しの寿命と「初回のみ」の記録を足してある)。
 */
export interface HudFeedState {
  readonly banner: HudModel['banner'];
  readonly koFeed: HudModel['koFeed'];
  readonly bubbles: readonly (BubbleKind | null)[];
  readonly bubbleAge: readonly number[];
  readonly seen: readonly number[];
  readonly bubblesEnabled: boolean;
}

export const HUD_TIMING = {
  bannerSec: 1.4,
  koFeedSec: 2,
  koFeedMax: 4,
  bubbleSec: 4.5,
  /** 「火力が50を切った」の境目 (A-11)。 */
  lowFlame: 50,
  /** 火種のヒントを出す、ラウンドの経過秒。 */
  emberHintAt: 1,
  headAlive: 1.9,       // 足元から頭の少し上まで (全高1.5 + 0.4)
  headGhost: 1.2,       // 水面からヒトダマの上まで
} as const;

const KIND = { water: 1, lowFlame: 2, ghost: 4, ember: 8, super: 16 } as const;
const ZEROS: readonly number[] = [0, 0, 0, 0];

export function createHudFeed(bubblesEnabled = false): HudFeedState {
  return { banner: null, koFeed: [], bubbles: [null, null, null, null], bubbleAge: ZEROS, seen: ZEROS, bubblesEnabled };
}
export const EMPTY_HUD_FEED: HudFeedState = createHudFeed(false);

export function labelOf(state: RoundState | undefined, id: PlayerId): string {
  const p = state === undefined ? null : getPlayer(state, id);
  return p?.isBot === true ? NAMES.cpu : NAMES.player[id];
}

/** 消灯の帯に使うラベル。CPU は枠の番号を添える (ui のパネルと同じ。例: CPU3)。 */
function bannerLabelOf(state: RoundState | undefined, id: PlayerId): string {
  const p = state === undefined ? null : getPlayer(state, id);
  return p?.isBot === true ? `${NAMES.cpu}${id + 1}` : NAMES.player[id];
}

// ---- フィード ----

function ageFeed(feed: HudFeedState, dt: number): HudFeedState {
  const banner = feed.banner === null || feed.banner.age + dt > HUD_TIMING.bannerSec ? null : { ...feed.banner, age: feed.banner.age + dt };
  const koFeed = feed.koFeed.map((e) => ({ ...e, age: e.age + dt })).filter((e) => e.age <= HUD_TIMING.koFeedSec);
  const bubbleAge = feed.bubbleAge.map((a) => a + dt);
  const bubbles = feed.bubbles.map((b, i) => (b === null || (b !== 'ghost' && (bubbleAge[i] ?? 0) > HUD_TIMING.bubbleSec) ? null : b));
  return { ...feed, banner, koFeed, bubbles, bubbleAge };
}

function setBanner(feed: HudFeedState, text: string, tone: Banner['tone']): HudFeedState {
  return { ...feed, banner: { text, tone, age: 0 } };
}

function replaceAt<T>(list: readonly T[], id: PlayerId, value: T): T[] {
  return list.map((v, i) => (i === id ? value : v));
}

function clearBubble(feed: HudFeedState, id: PlayerId, kind: BubbleKind): HudFeedState {
  return feed.bubbles[id] === kind ? { ...feed, bubbles: replaceAt(feed.bubbles, id, null) } : feed;
}

/** 初めての種類だけ吹き出しを出す (CPU には出さない)。 */
function showBubble(feed: HudFeedState, id: PlayerId, kind: BubbleKind, curr: RoundState | undefined): HudFeedState {
  if (!feed.bubblesEnabled || ((feed.seen[id] ?? 0) & KIND[kind]) !== 0) return feed;
  if (curr !== undefined && (getPlayer(curr, id)?.isBot ?? true)) return feed;
  return {
    ...feed,
    bubbles: replaceAt(feed.bubbles, id, kind),
    bubbleAge: replaceAt(feed.bubbleAge, id, 0),
    seen: replaceAt(feed.seen, id, (feed.seen[id] ?? 0) | KIND[kind]),
  };
}

function applyEvent(feed: HudFeedState, e: SimEvent, curr: RoundState | undefined): HudFeedState {
  switch (e.type) {
    case 'tideWarning': return setBanner(feed, HUD_TEXT.banner.tideWarning, 'warn');
    case 'suddenDeath': return setBanner(feed, HUD_TEXT.banner.suddenDeath, 'danger');
    case 'splash': return showBubble(feed, e.id, 'water', curr);
    case 'recover': return clearBubble(feed, e.id, 'water');
    case 'gust': return clearBubble(feed, e.id, 'ghost');
    case 'chargeLevel': return e.up && e.level === 3 ? showBubble(clearBubble(feed, e.id, 'ember'), e.id, 'super', curr) : feed;
    case 'extinguish': {
      const entry: KoEntry = { by: e.by, victim: e.id, age: 0 };
      const koFeed = [...feed.koFeed, entry].slice(-HUD_TIMING.koFeedMax);
      const out = setBanner({ ...feed, koFeed }, HUD_TEXT.banner.out(bannerLabelOf(curr, e.id)), 'info');
      return showBubble(clearBubble(out, e.id, 'water'), e.id, 'ghost', curr);
    }
    default: return feed;
  }
}

function applyLowFlame(feed: HudFeedState, curr: RoundState | undefined): HudFeedState {
  if (curr === undefined || curr.phase !== 'fight') return feed;
  return curr.players.reduce((f, p) => (p.alive && p.flame < HUD_TIMING.lowFlame ? showBubble(f, p.id, 'lowFlame', curr) : f), feed);
}

/** 戦いが始まって 1 秒たったら、火種のヒントを (初めての人間にだけ) 出す。 */
function applyEmberHint(feed: HudFeedState, curr: RoundState | undefined): HudFeedState {
  if (curr === undefined || curr.phase !== 'fight' || curr.time < HUD_TIMING.emberHintAt || curr.embers.length === 0) return feed;
  return curr.players.reduce((f, p) => (p.alive ? showBubble(f, p.id, 'ember', curr) : f), feed);
}

/** 生きている席のヒトダマの吹き出しを消す (突風を出さずに次のラウンドへ進んだ人の分。seen は残す)。 */
function clearGhostBubblesOfAlive(feed: HudFeedState, curr: RoundState | undefined): HudFeedState {
  if (curr === undefined) return feed;
  const stale = feed.bubbles.map((b, id) => b === 'ghost' && getPlayer(curr, id as PlayerId)?.alive === true);
  return stale.some(Boolean) ? { ...feed, bubbles: feed.bubbles.map((b, id) => (stale[id] ? null : b)) } : feed;
}

/** events = このフレームの出来事。curr を渡すと「CPU」の判定と、火力が50を切ったときの吹き出しが働く。 */
export function stepHudFeed(feed: HudFeedState, events: readonly SimEvent[], realDt: number, curr?: RoundState): HudFeedState {
  const aged = clearGhostBubblesOfAlive(ageFeed(feed, Math.max(0, realDt)), curr);
  return applyEmberHint(applyLowFlame(events.reduce((f, e) => applyEvent(f, e, curr), aged), curr), curr);
}

// ---- モデル ----

function interpolated(prev: PlayerState | null, curr: PlayerState, alpha: number): { readonly x: number; readonly y: number; readonly z: number } {
  if (curr.ghost !== null) {
    const g0 = prev?.ghost ?? curr.ghost;
    return { x: lerp(g0.x, curr.ghost.x, alpha), y: 0, z: lerp(g0.z, curr.ghost.z, alpha) };
  }
  const p = prev ?? curr;
  return { x: lerp(p.x, curr.x, alpha), y: lerp(p.y, curr.y, alpha), z: lerp(p.z, curr.z, alpha) };
}

type Labels = (typeof CONTROL_LABELS)[keyof typeof CONTROL_LABELS];

const labelsOfDevice = (device: DeviceId): Labels => CONTROL_LABELS[device.startsWith('pad') ? 'pad' : (device as 'kb1' | 'kb2' | 'kb3' | 'kb4')];

/** 最初の人間の席のデバイス。人間がいなければ null。 */
const firstHumanDevice = (flow: FlowState): DeviceId | null => flow.bindings.find((d): d is DeviceId => d !== null) ?? null;

/** 席の操作名 (A-11)。その席のデバイス → 最初の人間のデバイス → パッド、の順に引く。 */
export function controlsOf(flow: FlowState, id: PlayerId): Labels {
  const device = flow.bindings[id] ?? firstHumanDevice(flow);
  return device === null ? CONTROL_LABELS.pad : labelsOfDevice(device);
}

/** 吹き出しの文言。ヒトダマ用はヒトダマのときだけ出す。 */
function bubbleText(flow: FlowState, id: PlayerId, kind: BubbleKind | null, ghost: boolean): string | null {
  if (kind === null || (kind === 'ghost' && !ghost)) return null;
  const dash = controlsOf(flow, id).dash;
  if (kind === 'water') return HUD_TEXT.bubbleWith.water(dash);
  if (kind === 'ghost') return HUD_TEXT.bubbleWith.ghost(dash);
  if (kind === 'super') return HUD_TEXT.bubbleWith.super(dash, controlsOf(flow, id).burst);
  return kind === 'ember' ? HUD_TEXT.bubble.ember : HUD_TEXT.bubble.lowFlame;
}

function tagFor(args: BuildArgs, p: PlayerState): HeadTag {
  const pos = interpolated(getPlayer(args.prev, p.id), p, args.alpha);
  const ghost = p.ghost !== null;
  const y = ghost ? args.curr.tide.level + HUD_TIMING.headGhost : pos.y + HUD_TIMING.headAlive;
  const sp: ScreenPoint = args.project(pos.x, y, pos.z, { x: 0, y: 0, depth: 0, onScreen: false });
  return {
    id: p.id, label: labelOf(args.curr, p.id), color: PLAYER_COLORS[p.id],
    x: sp.x, y: sp.y, onScreen: sp.onScreen, edgeAngle: Math.atan2(sp.y - VIEW_H / 2, sp.x - VIEW_W / 2),
    ghost, drown01: p.inWater && p.alive ? Math.min(1, p.drown / WATER.drownMax) : 0,
    gustImmune: p.gustImmune > 0,
    bubble: p.isBot ? null : bubbleText(args.flow, p.id, args.feed.bubbles[p.id] ?? null, ghost),
    team: (args.flow.match?.config.teamMode ?? 'ffa') === 'ffa' ? null : p.team,
  };
}

const teamScored = (match: FlowState['match']): boolean => match !== null && match.config.teamMode !== 'ffa';

function playerFor(flow: FlowState, p: PlayerState): HudPlayer {
  return {
    id: p.id, label: p.isBot ? NAMES.cpu : NAMES.player[p.id], color: PLAYER_COLORS[p.id], team: p.team, isBot: p.isBot,
    score: teamScored(flow.match) ? (flow.match?.teamScores[p.team] ?? 0) : (flow.match?.scores[p.id] ?? 0), flame01: Math.max(0, Math.min(1, p.flame / FLAME.max)), alive: p.alive,
    charge: p.charge, chargeLevel: chargeLevel(p.charge),
    lowFlame: p.alive && p.flame < FLAME.lowWarn, superReady: p.alive && p.charge >= CHARGE.max,
  };
}

export interface BuildArgs {
  readonly flow: FlowState;
  readonly prev: RoundState;
  readonly curr: RoundState;
  readonly alpha: number;
  readonly project: (x: number, y: number, z: number, out: ScreenPoint) => ScreenPoint;
  readonly feed: HudFeedState;
  readonly skipProgress01: readonly number[] | null;
}

function tideModel(curr: RoundState): HudModel['tide'] {
  const t = curr.tide;
  const rising = nextTideLevel(t) !== null && Number.isFinite(t.nextRiseAt);
  return {
    stage: t.stage, stageCount: TIDE.levels.length,
    secondsToNext: rising ? Math.max(0, t.nextRiseAt - curr.time) : null,
    warning: t.warning, suddenDeath: t.suddenDeath,
  };
}

const firstHumanId = (flow: FlowState): PlayerId => Math.max(0, flow.bindings.findIndex((d) => d !== null)) as PlayerId;

/** 人間が2人以上のとき「1P Q・2P R」の形に連結する。1人ならその人のキーだけ。 */
function joinKeys(flow: FlowState, ids: readonly PlayerId[], pick: (c: Labels) => string): string {
  if (ids.length === 1) return pick(controlsOf(flow, ids[0] ?? 0));
  return ids.map((id) => `${NAMES.player[id]} ${pick(controlsOf(flow, id))}`).join('・');
}

/** スキップ案内。人間が1人ならその人の操作名、2人以上は「1P Q・2P R」の連結。keys の添字 = PlayerId。 */
function skipModel(flow: FlowState, curr: RoundState, progress01: readonly number[]): NonNullable<HudModel['skip']> {
  const humans = curr.players.filter((p) => !p.isBot);
  const keys = [0, 1, 2, 3].map((id) => {
    if (!humans.some((p) => p.id === id)) return '';
    const c = controlsOf(flow, id as PlayerId);
    return `${c.dash}+${c.burst}`;
  });
  const ids = humans.map((p) => p.id);
  const title = ids.length === 0
    ? HUD_TEXT.skipWith('ダッシュ', '爆ぜ')
    : HUD_TEXT.skipWith(joinKeys(flow, ids, (c) => c.dash), joinKeys(flow, ids, (c) => c.burst));
  return { progress01, title, keys };
}

/** チュートリアルのヒント帯 (A-11)。段が4に達した (tutorialDone) か、スキップ表示中か、ポーズ中は null。人間が2人以上なら全員ぶんのキー名を出す。 */
const shortKey = (label: string): string => label.replace(/\s*[(（].*?[)）]/g, '');

function hintOf(flow: FlowState, skip: boolean): string | null {
  if (flow.screen !== 'playing' || skip || flow.pause !== null) return null;
  const ids = flow.bindings.flatMap((d, id) => (d === null ? [] : [id as PlayerId]));
  const first = controlsOf(flow, firstHumanId(flow));
  const multi = ids.length >= 2;
  // 3 人以上はキー名を帯に並べない (帯が画面幅を占め、足元のキャラを隠す)。キー名はスキップ案内の下の行に出る。
  const crowded = ids.length >= 3;
  const dash = crowded ? HUD_TEXT.hintEveryone : multi ? joinKeys(flow, ids, (c) => shortKey(c.dash)) : first.dash;
  const burst = crowded ? HUD_TEXT.hintEveryone : multi ? joinKeys(flow, ids, (c) => shortKey(c.burst)) : first.burst;
  const text = HUD_TEXT.tutorialWith(dash, burst)[flow.hints.step] ?? null;
  return text !== null && multi && !crowded && flow.hints.step === 0 ? `${text} (${joinKeys(flow, ids, (c) => shortKey(c.move))})` : text;
}

export function buildHudModel(args: BuildArgs): HudModel {
  const { flow, curr } = args;
  const match = flow.match;
  const paused = flow.pause !== null;
  const skip = args.skipProgress01 === null || paused ? null : skipModel(flow, curr, args.skipProgress01);
  const hideBubbles = paused || flow.screen === 'roundEnd';
  return {
    roundIndex: curr.config.roundIndex,
    islandName: NAMES.island[curr.config.islandKind],
    whim: curr.config.whim,
    teamMode: match?.config.teamMode ?? 'ffa',
    goal: match === null || match.config.fixedRounds !== null ? null : match.config.goal,
    gatherPhase: !curr.tide.suddenDeath && curr.tide.stage === 0 && curr.tide.riseT < 0,
    tide: tideModel(curr),
    players: curr.players.map((p) => playerFor(flow, p)),
    tags: curr.players.map((p) => (hideBubbles ? { ...tagFor(args, p), bubble: null } : tagFor(args, p))),
    banner: flow.screen === 'roundEnd' || paused ? null : args.feed.banner,
    countdown: flow.introCountdown,
    koFeed: args.feed.koFeed,
    hint: hintOf(flow, skip !== null),
    skip,
  };
}
