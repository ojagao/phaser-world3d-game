// SimEvent → 演出の指示 (B-6、D-2)。純粋関数。ヒットストップの人数補正と上限は simClock の requestHitstop が掛ける。
import type { SfxId } from '../contracts/audio';
import { COMBO_PITCH, FEEL, type RumbleSpec } from '../config/feel/impact';
import type { PlayerId, RoundState, SimEvent } from '../sim/types';

export interface FeelRumble { readonly id: PlayerId; readonly strong: number; readonly weak: number; readonly ms: number }
export interface FeelSfx { readonly id: SfxId; readonly x: number; readonly y: number; readonly z: number; readonly intensity: number; readonly pitchStep: number; readonly gain?: number }
/** slow.sec = スローの実時間の合計 (保持 + 戻し)。simClock.requestSlow にそのまま渡す。 */
export interface FeelCommand {
  readonly hitstopMs: number;
  readonly trauma: number;
  readonly fov: number;
  /** fov を持ち上げて保持する秒数 (最後の KO のみ。Stage.kickFov の holdSec に渡す)。それ以外は 0。 */
  readonly fovHoldSec: number;
  readonly slow: { readonly scale: number; readonly sec: number } | null;
  readonly rumbles: readonly FeelRumble[];
  readonly sfx: readonly FeelSfx[];
}
/** lastHitAt / steps / victims の添字 = 攻撃側の PlayerId (長さ4)。victims = 直前に当てた相手 (「同じ相手」の判定用)。 */
export interface ComboState {
  readonly lastHitAt: readonly number[];
  readonly steps: readonly number[];
  readonly victims: readonly (PlayerId | null)[];
}

export const EMPTY_COMBO: ComboState = { lastHitAt: [-Infinity, -Infinity, -Infinity, -Infinity], steps: [0, 0, 0, 0], victims: [null, null, null, null] };
export const EMPTY_FEEL: FeelCommand = { hitstopMs: 0, trauma: 0, fov: 0, fovHoldSec: 0, slow: null, rumbles: [], sfx: [] };

const MAX_TRAUMA = 1;

function add(a: FeelCommand, b: Partial<FeelCommand>): FeelCommand {
  return {
    hitstopMs: Math.max(a.hitstopMs, b.hitstopMs ?? 0),
    trauma: Math.min(MAX_TRAUMA, a.trauma + (b.trauma ?? 0)),
    fov: Math.max(a.fov, b.fov ?? 0),
    fovHoldSec: Math.max(a.fovHoldSec, b.fovHoldSec ?? 0),
    slow: b.slow ?? a.slow,
    rumbles: b.rumbles === undefined ? a.rumbles : mergeRumbles([...a.rumbles, ...b.rumbles]),
    sfx: b.sfx === undefined ? a.sfx : [...a.sfx, ...b.sfx],
  };
}

function mergeRumbles(list: readonly FeelRumble[]): readonly FeelRumble[] {
  const byId = new Map<PlayerId, FeelRumble>();
  for (const r of list) {
    const cur = byId.get(r.id);
    byId.set(r.id, cur === undefined ? r : { id: r.id, strong: Math.max(cur.strong, r.strong), weak: Math.max(cur.weak, r.weak), ms: Math.max(cur.ms, r.ms) });
  }
  return [...byId.values()];
}

const rumble = (id: PlayerId, spec: RumbleSpec): FeelRumble => ({ id, strong: spec.strong, weak: spec.weak, ms: spec.ms });
const sfx = (id: SfxId, p: { readonly x: number; readonly y: number; readonly z: number }, intensity = 1, pitchStep = 0, gain?: number): FeelSfx =>
  ({ id, x: p.x, y: p.y, z: p.z, intensity, pitchStep, ...(gain === undefined ? {} : { gain }) });
const everyone = (state: RoundState, spec: RumbleSpec): FeelRumble[] => state.players.map((p) => rumble(p.id, spec));

// ---- 連続ヒット ----

/** attacker が victim に当てた。2.5秒以内に同じ相手なら段を上げる (最大 +5)。 */
function bumpCombo(combo: ComboState, attacker: PlayerId, victim: PlayerId, now: number): { readonly combo: ComboState; readonly step: number } {
  const chained = combo.victims[attacker] === victim && now - (combo.lastHitAt[attacker] ?? -Infinity) <= COMBO_PITCH.windowSec;
  const step = chained ? Math.min(COMBO_PITCH.maxSteps, (combo.steps[attacker] ?? 0) + 1) : 0;
  const put = <T,>(list: readonly T[], v: T): T[] => list.map((x, i) => (i === attacker ? v : x));
  return { combo: { lastHitAt: put(combo.lastHitAt, now), steps: put(combo.steps, step), victims: put(combo.victims, victim) }, step };
}

// ---- 出来事ごとの値 ----

function dashHitFeel(e: Extract<SimEvent, { type: 'dashHit' }>, step: number): FeelCommand {
  const f = FEEL.dashHit;
  return add(EMPTY_FEEL, {
    hitstopMs: f.hitstopMs, trauma: f.trauma, fov: f.fov,
    rumbles: [rumble(e.attacker, f.rumble.attacker), rumble(e.victim, f.rumble.victim)],
    sfx: [sfx('hit', e, 1 + e.power * 0.5, step)],
  });
}

function burstFeel(e: Extract<SimEvent, { type: 'burst' }>): FeelCommand {
  const f = FEEL.burst;
  return add(EMPTY_FEEL, {
    trauma: f.trauma, fov: f.fov,
    rumbles: [rumble(e.id, f.rumble.self)],
    sfx: [sfx('burst', e, 0)],
  });
}

function burstHitFeel(e: Extract<SimEvent, { type: 'burstHit' }>, step: number): FeelCommand {
  const f = FEEL.burst;
  return add(EMPTY_FEEL, {
    hitstopMs: f.hitstopMs, trauma: f.hitTrauma,
    sfx: [sfx('hit', e, 1 + e.power * 0.5, step)],
  });
}

function explosionFeel(e: Extract<SimEvent, { type: 'explosion' }>, state: RoundState): FeelCommand {
  if (e.source === 'meteor') {
    const f = FEEL.explosionMeteor;
    return add(EMPTY_FEEL, { hitstopMs: f.hitstopMs, trauma: f.trauma, fov: f.fov, rumbles: everyone(state, f.rumble.all), sfx: [sfx('explosion', e)] });
  }
  const f = FEEL.explosionFirework;
  const near = state.players.filter((p) => Math.hypot(p.x - e.x, p.z - e.z) <= f.nearRadius);
  return add(EMPTY_FEEL, { hitstopMs: f.hitstopMs, trauma: f.trauma, fov: f.fov, rumbles: near.map((p) => rumble(p.id, f.rumble.near)), sfx: [sfx('explosion', e)] });
}

function extinguishFeel(e: Extract<SimEvent, { type: 'extinguish' }>, state: RoundState): FeelCommand {
  const pos = { x: e.x, y: e.waterY, z: e.z };
  const sound = sfx(e.cause === 'snuffed' ? 'snuff' : 'extinguish', pos);
  if (!e.last) {
    const f = e.cause === 'snuffed' ? FEEL.snuff : FEEL.extinguish;
    return add(EMPTY_FEEL, { hitstopMs: botOnlyStop(state, [e.id, ...(e.by === null ? [] : [e.by])]) ? 0 : f.hitstopMs, trauma: f.trauma, fov: f.fov, rumbles: [rumble(e.id, f.rumble.self)], sfx: [sound] });
  }
  const f = FEEL.lastKo;
  return add(EMPTY_FEEL, {
    hitstopMs: f.hitstopMs, trauma: f.trauma, fov: f.fov, fovHoldSec: f.fovHoldSec,
    slow: { scale: f.slowScale, sec: f.slowSec + f.slowReturnSec },
    rumbles: everyone(state, f.rumble.all), sfx: [sound],
  });
}

const ORIGIN = { x: 0, y: 0, z: 0 };

const posOf = (state: RoundState, id: PlayerId): { readonly x: number; readonly y: number; readonly z: number } =>
  state.players.find((p) => p.id === id) ?? ORIGIN;

/** 灯気と火種と奥義の出来事 (改訂9)。 */
function emberFeel(e: SimEvent, state: RoundState): FeelCommand | null {
  switch (e.type) {
    case 'emberPickup': return add(EMPTY_FEEL, {
      rumbles: [rumble(e.by, FEEL.itemPickup.rumble.self)],
      sfx: [sfx(e.big ? 'emberBig' : 'emberPickup', e, 1, Math.round(e.charge / FEEL.emberPitchPerCharge))],
    });
    case 'emberWarn': return add(EMPTY_FEEL, { sfx: [sfx('emberWarn', e)] });
    case 'emberLost': return add(EMPTY_FEEL, { sfx: [sfx('splash', { x: e.x, y: 0, z: e.z }, 1, 0, ITEM_LOST_GAIN)] });
    case 'chargeLevel': {
      if (!e.up) return EMPTY_FEEL;
      const f = FEEL.chargeLevelUp;
      return add(EMPTY_FEEL, { trauma: f.trauma, rumbles: [rumble(e.id, f.rumble.self)], sfx: [sfx(e.level === 3 ? 'superReady' : 'chargeLevelUp', posOf(state, e.id), 1, e.level)] });
    }
    case 'lowFlame': return add(EMPTY_FEEL, { sfx: [sfx('lowFlame', posOf(state, e.id))] });
    case 'superWindup': return add(EMPTY_FEEL, { trauma: FEEL.superWindup.trauma, rumbles: [rumble(e.id, FEEL.superWindup.rumble.self)], sfx: [sfx('superWindup', e)] });
    case 'superCancel': return add(EMPTY_FEEL, { sfx: [sfx('superCancel', posOf(state, e.id))] });
    case 'superRelease': {
      const f = FEEL.superRelease;
      return add(EMPTY_FEEL, {
        hitstopMs: f.hitstopMs, trauma: f.trauma, fov: f.fov, slow: { scale: f.slowScale, sec: f.slowSec },
        rumbles: everyone(state, f.rumble.all), sfx: [sfx('superRelease', e)],
      });
    }
    case 'superHit': return add(EMPTY_FEEL, {
      trauma: FEEL.superHit.trauma, rumbles: [rumble(e.victim, FEEL.superHit.rumble.victim)], sfx: [sfx('hit', e, 1 + e.power * 0.5)],
    });
    default: return null;
  }
}

function otherFeel(e: SimEvent, state: RoundState): FeelCommand {
  switch (e.type) {
    case 'dashStart': return add(EMPTY_FEEL, { sfx: [sfx('dash', e)] });
    case 'waterSkip': return add(EMPTY_FEEL, { sfx: [sfx('waterSkip', { x: e.x, y: 0, z: e.z })] });
    case 'clash': return add(EMPTY_FEEL, {
      hitstopMs: FEEL.clash.hitstopMs, trauma: FEEL.clash.trauma, fov: FEEL.clash.fov,
      rumbles: [rumble(e.a, FEEL.clash.rumble.both), rumble(e.b, FEEL.clash.rumble.both)], sfx: [sfx('clash', e)],
    });
    case 'land': return add(EMPTY_FEEL, { sfx: [sfx('land', e, Math.min(1, e.speed / 12))] });
    case 'splash': return add(EMPTY_FEEL, {
      hitstopMs: botOnlyStop(state, [e.id]) ? 0 : FEEL.splash.hitstopMs, trauma: FEEL.splash.trauma, rumbles: [rumble(e.id, FEEL.splash.rumble.self)], sfx: [sfx('splash', { x: e.x, y: e.waterY, z: e.z })],
    });
    case 'recover': return add(EMPTY_FEEL, { sfx: [sfx('recover', { x: e.x, y: 0, z: e.z })] });
    case 'tideWarning': return add(EMPTY_FEEL, { sfx: [sfx('bell', ORIGIN)] });
    case 'tideRise': return add(EMPTY_FEEL, { trauma: FEEL.tideRise.trauma, rumbles: everyone(state, FEEL.tideRise.rumble.all), sfx: [sfx('tideRise', ORIGIN)] });
    case 'suddenDeath': return add(EMPTY_FEEL, { sfx: [sfx('suddenDeath', ORIGIN)] });
    case 'bonfireOut': return add(EMPTY_FEEL, { sfx: [sfx('bonfireOut', e)] });
    case 'itemSpawn': return add(EMPTY_FEEL, { sfx: [sfx('itemSpawn', e)] });
    case 'itemPickup': return add(EMPTY_FEEL, { rumbles: [rumble(e.by, FEEL.itemPickup.rumble.self)], sfx: [sfx('pickup', e)] });
    case 'meteorWarn': return add(EMPTY_FEEL, { sfx: [sfx('meteorWarn', e)] });
    case 'gust': return add(EMPTY_FEEL, { sfx: [sfx('gust', { x: e.x, y: 0, z: e.z })] });
    case 'itemLost': return add(EMPTY_FEEL, { sfx: [sfx('splash', { x: e.x, y: 0, z: e.z }, 1, 0, ITEM_LOST_GAIN)] });
    case 'explosionHit': {
      const victim = state.players.find((p) => p.id === e.victim);
      return victim === undefined ? EMPTY_FEEL : add(EMPTY_FEEL, { sfx: [sfx('hit', victim, 1 + e.power * 0.5)] });
    }
    default: return EMPTY_FEEL;
  }
}

/** 水没したアイテムの水音は、当事者のいない小さな音にする。 */
const ITEM_LOST_GAIN = 0.5;

/** 当事者が全員 CPU で、生存中の人間が 1 人以上いる。 */
function botOnlyStop(state: RoundState, ids: readonly PlayerId[]): boolean {
  return state.players.some((p) => !p.isBot && p.alive) && ids.every((id) => isBotId(state, id));
}

const isBotId = (state: RoundState, id: PlayerId): boolean => state.players.find((p) => p.id === id)?.isBot === true;

/**
 * 当たり (dashHit / burstHit / clash / counter) の当事者が両方 CPU で、生存中の人間が 1 人以上いるなら、
 * 全体のヒットストップは入れない (関係のない人間の操作が止まるため)。揺れ・音・振動はそのまま。
 * 生存中の人間がいない (観戦・デモ) ときは今のまま。
 */
function withoutBotOnlyHitstop(feel: FeelCommand, state: RoundState, a: PlayerId, b: PlayerId): FeelCommand {
  const humanAlive = state.players.some((p) => !p.isBot && p.alive);
  return humanAlive && isBotId(state, a) && isBotId(state, b) ? { ...feel, hitstopMs: 0 } : feel;
}

function eventFeel(e: SimEvent, state: RoundState, combo: ComboState): { readonly feel: FeelCommand; readonly combo: ComboState } {
  const ember = emberFeel(e, state);
  if (ember !== null) return { feel: ember, combo };
  if (e.type === 'dashHit') {
    const hit = bumpCombo(combo, e.attacker, e.victim, state.time);
    return { feel: withoutBotOnlyHitstop(dashHitFeel(e, hit.step), state, e.attacker, e.victim), combo: hit.combo };
  }
  if (e.type === 'burstHit') {
    const hit = bumpCombo(combo, e.attacker, e.victim, state.time);
    return { feel: withoutBotOnlyHitstop(burstHitFeel(e, hit.step), state, e.attacker, e.victim), combo: hit.combo };
  }
  if (e.type === 'clash') return { feel: withoutBotOnlyHitstop(otherFeel(e, state), state, e.a, e.b), combo };
  if (e.type === 'burst') return { feel: burstFeel(e), combo };
  if (e.type === 'explosion') return { feel: explosionFeel(e, state), combo };
  if (e.type === 'extinguish') return { feel: extinguishFeel(e, state), combo };
  return { feel: otherFeel(e, state), combo };
}

/** hitstopMs は表の値 (CPU 同士の当たりは 0。人数の 0.6 倍と上限は simClock の requestHitstop が掛ける)。state = イベントを出した直後の状態。 */
export function routeFeel(events: readonly SimEvent[], state: RoundState, combo: ComboState): { readonly command: FeelCommand; readonly combo: ComboState } {
  let command = EMPTY_FEEL;
  let nextCombo = combo;
  for (const e of events) {
    const r = eventFeel(e, state, nextCombo);
    nextCombo = r.combo;
    command = add(command, r.feel);
  }
  return { command, combo: nextCombo };
}
