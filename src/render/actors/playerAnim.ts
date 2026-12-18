// プレイヤーごとのアニメの状態 (イベント由来の時刻、平滑化した姿勢、足の位相)。phaser を import しない。
// 描画側の状態であり、sim の状態は書き換えない。
import { POSE } from '../../config/feel/pose';
import { MOVE, WATER } from '../../config/tuning';
import { clamp01, expSmooth, lerp } from '../../shared/math';
import type { PlayerId, PlayerState, SimEvent } from '../../sim/types';
import { computePose, smoothRate, type Pose, type PoseInput, type PoseTransient } from './poseMath';

interface AnimSlot {
  hitAt: number;
  hitDirX: number;
  hitDirZ: number;
  landAt: number;
  deadAt: number | null;
  snuffed: boolean;
  footPhase: number;
  smoothed: Pose | null;
}

export interface Evaluated {
  readonly pose: Pose;
  readonly footPhase: number;
  readonly transient: PoseTransient;
}

export interface Animator {
  reset(): void;
  /** このフレームで起きたイベントから、被弾・着地・消灯の時刻とヒットストップの当事者を記録する。 */
  noteEvents(events: readonly SimEvent[], realTime: number, posOf: (id: PlayerId) => { readonly x: number; readonly z: number } | null): void;
  setFrozen(frozen: boolean): void;
  evaluate(player: PlayerState, realTime: number, realDt: number): Evaluated;
}

const newSlot = (): AnimSlot => ({ hitAt: -Infinity, hitDirX: 0, hitDirZ: 0, landAt: -Infinity, deadAt: null, snuffed: false, footPhase: 0, smoothed: null });

export function poseInputOf(p: PlayerState): PoseInput {
  return {
    action: p.action,
    actionT: p.actionT,
    speed01: clamp01(Math.hypot(p.vx, p.vz) / MOVE.maxSpeed),
    grounded: p.grounded,
    vy: p.vy,
    inWater: p.inWater,
    drown01: clamp01(p.drown / WATER.drownMax),
    alive: p.alive,
    flame: p.flame,
  };
}

function blendPose(from: Pose, to: Pose, k: number): Pose {
  return {
    ...to,
    scaleX: lerp(from.scaleX, to.scaleX, k),
    scaleY: lerp(from.scaleY, to.scaleY, k),
    scaleZ: lerp(from.scaleZ, to.scaleZ, k),
    leanX: lerp(from.leanX, to.leanX, k),
  };
}

export function createAnimator(): Animator {
  const slots = new Map<PlayerId, AnimSlot>();
  let parties: readonly PlayerId[] = [];
  let frozen = false;
  const slotOf = (id: PlayerId): AnimSlot => {
    const s = slots.get(id) ?? newSlot();
    slots.set(id, s);
    return s;
  };
  const markHit = (id: PlayerId, realTime: number, dx: number, dz: number): void => {
    const s = slotOf(id);
    s.hitAt = realTime;
    s.hitDirX = dx;
    s.hitDirZ = dz;
  };

  return {
    reset: () => { slots.clear(); parties = []; frozen = false; },
    setFrozen: (f) => { frozen = f; },
    noteEvents(events, realTime, posOf) {
      for (const e of events) {
        switch (e.type) {
          case 'dashHit': markHit(e.victim, realTime, e.dirX, e.dirZ); parties = [e.attacker, e.victim]; break;
          case 'burstHit': {
            const a = posOf(e.attacker);
            const v = posOf(e.victim);
            markHit(e.victim, realTime, a && v ? v.x - a.x : 0, a && v ? v.z - a.z : 0);
            parties = [e.attacker, e.victim];
            break;
          }
          case 'explosionHit': markHit(e.victim, realTime, 0, 0); parties = [e.victim]; break;
          case 'clash': parties = [e.a, e.b]; break;
          case 'land': slotOf(e.id).landAt = realTime; break;
          case 'extinguish': { const s = slotOf(e.id); s.deadAt = realTime; s.snuffed = e.cause === 'snuffed'; break; }
          default: break;
        }
      }
    },
    evaluate(player, realTime, realDt) {
      const s = slotOf(player.id);
      if (player.alive) s.deadAt = null;
      const transient: PoseTransient = {
        sinceHit: realTime - s.hitAt,
        sinceLand: realTime - s.landAt,
        hitDirX: s.hitDirX,
        hitDirZ: s.hitDirZ,
        frozen: frozen && parties.includes(player.id),
        ...(s.deadAt === null ? {} : { sinceDeath: realTime - s.deadAt, snuffed: s.snuffed }),
      };
      const input = poseInputOf(player);
      const target = computePose(input, transient, realTime, player.id * 17 + 3);
      const rate = smoothRate(input, transient);
      const smoothed = rate === null || s.smoothed === null ? target : blendPose(s.smoothed, target, expSmooth(rate, realDt));
      s.smoothed = smoothed;
      s.footPhase += realDt * Math.PI * 2 * POSE.move.maxFootHz * input.speed01;
      return { pose: smoothed, footPhase: s.footPhase, transient };
    },
  };
}
