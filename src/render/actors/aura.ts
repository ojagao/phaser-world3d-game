// 灯気の段の輪 (足元に 1〜3 本) と、奥義の構えの輪 (半径 SUPER.radius まで広がる)。
// どちらも地形に沿うリボン (ringRibbon) で、プレイヤーごとに最初の更新で全部作り、以後は使い回す (試合の途中でメッシュが増えない)。
import { AURA } from '../../config/feel/decals';
import { PLAYER_COLORS } from '../../config/palette';
import { SUPER } from '../../config/tuning';
import { chargeLevel } from '../../sim/players';
import type { PlayerId, PlayerState } from '../../sim/types';
import { auraRings, windupEdge, windupRing, windupRingFade } from './chargeView';
import { ribbonWidth } from './rings';
import { createRibbon, type GroundAt, type Ribbon } from './ringRibbon';
import { SUPER_EDGE } from './superFx';
import { mixColor, type World } from './worldTypes';

/** 段の輪の最大本数 (灯気の段 3)。 */
const MAX_RINGS = 3;
const WINDUP_MIX = 0.35;

interface Slot {
  rings: Ribbon[];
  shown: number;
  windup: Ribbon | null;
  edge: Ribbon | null;
  windupShown: boolean;
}

export interface AuraTarget { readonly x: number; readonly y: number; readonly z: number }

export interface AuraPool {
  /** 1 人分を置く。灯気の段の輪と、構え中なら構えの輪を出す。 */
  update(p: PlayerState, at: AuraTarget, ground: GroundAt, realTime: number): void;
  hide(id: PlayerId): void;
  hideAll(): void;
  /** いま出ている輪の本数 (段の輪、構えの輪の順)。確認用。 */
  readonly shownCount: (id: PlayerId) => { readonly rings: number; readonly windup: boolean };
}

export function createAuraPool(world: World): AuraPool {
  const slots = new Map<PlayerId, Slot>();
  const slotOf = (id: PlayerId): Slot => {
    const s = slots.get(id) ?? {
      rings: Array.from({ length: MAX_RINGS }, () => createRibbon(world, 1)),
      shown: 0, windup: createRibbon(world, 1), edge: createRibbon(world, 1), windupShown: false,
    };
    slots.set(id, s);
    return s;
  };
  const ringAt = (s: Slot, i: number): Ribbon => {
    const r = s.rings[i];
    if (r === undefined) throw new Error(`灯気の輪の番号が範囲外です: ${i}`);
    return r;
  };
  const setShown = (s: Slot, count: number): void => {
    for (let i = count; i < s.shown; i++) s.rings[i]?.setVisible(false);
    s.shown = count;
  };
  const setWindupShown = (s: Slot, shown: boolean): void => {
    if (s.windupShown === shown) return;
    s.windupShown = shown;
    s.windup?.setVisible(shown);
    s.edge?.setVisible(shown);
  };

  const placeAura = (s: Slot, p: PlayerState, at: AuraTarget, ground: GroundAt, realTime: number): void => {
    const color = mixColor(PLAYER_COLORS[p.id] ?? 0xffffff, AURA.mixColor, AURA.mixAmount);
    const rings = auraRings(chargeLevel(p.charge), realTime);
    setShown(s, rings.length);
    rings.forEach((r, i) => {
      const ribbon = ringAt(s, i);
      ribbon.place(at.x, at.z, r.radius, AURA.width, ground, AURA.lift);
      ribbon.setTint(color);
      ribbon.setAlpha(r.alpha);
      ribbon.setVisible(true);
    });
  };

  const placeWindup = (s: Slot, p: PlayerState, at: AuraTarget, ground: GroundAt, realTime: number): void => {
    const color = mixColor(PLAYER_COLORS[p.id] ?? 0xffffff, 0xffffff, WINDUP_MIX);
    const ring = windupRing(p.actionT);
    s.windup?.place(at.x, at.z, ring.radius, ribbonWidth(ring.radius), ground, AURA.lift + 0.02);
    s.windup?.setTint(color);
    s.windup?.setAlpha(ring.alpha * windupRingFade(p.actionT));
    // 巻き込まれる範囲の縁は、持ち主の色ではなく朱 (逃げろ)。内側の広がる輪が持ち主の色
    const edge = windupEdge(p.actionT, realTime);
    s.edge?.place(at.x, at.z, SUPER.radius, edge.width, ground, AURA.lift);
    s.edge?.setTint(SUPER_EDGE.color);
    s.edge?.setAlpha(edge.alpha);
    setWindupShown(s, true);
  };

  const hide = (id: PlayerId): void => {
    const s = slots.get(id);
    if (s === undefined) return;
    setShown(s, 0);
    setWindupShown(s, false);
  };

  return {
    update(p, at, ground, realTime) {
      const s = slotOf(p.id);
      const visible = p.alive && !p.inWater;
      if (!visible) { hide(p.id); return; }
      placeAura(s, p, at, ground, realTime);
      if (p.action === 'superWindup') placeWindup(s, p, at, ground, realTime);
      else setWindupShown(s, false);
    },
    hide,
    hideAll() { for (const id of slots.keys()) hide(id); },
    shownCount: (id) => {
      const s = slots.get(id);
      return { rings: s?.shown ?? 0, windup: s?.windupShown ?? false };
    },
  };
}
