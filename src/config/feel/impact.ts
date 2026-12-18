// 出来事ごとのヒットストップ、揺れ、fov、振動 (B-6)。値の所有: app-logic (0-3)

export const HITSTOP = {
  /** 1回の上限 (ms)。 */
  maxMs: 150,
  /** 生存者がこの人数以上のとき長さを crowdMul 倍にする。 */
  crowdMinAlive: 3,
  crowdMul: 0.6,
  /** 直近1秒の合計の上限 (ms)。毎秒この量だけ回復する。 */
  budgetMs: 180,
  budgetRecoverPerSec: 180,
} as const;

export interface RumbleSpec { readonly strong: number; readonly weak: number; readonly ms: number }
export interface FeelSpec {
  readonly hitstopMs: number;
  readonly trauma: number;
  readonly fov: number;
  /** 振動。attacker / victim / self / all / near (爆発から半径7u以内)。 */
  readonly rumble: Readonly<Partial<Record<'attacker' | 'victim' | 'self' | 'both' | 'all' | 'near', RumbleSpec>>>;
}

const r = (strong: number, weak: number, ms: number): RumbleSpec => ({ strong, weak, ms });

export const FEEL = {
  dashHit: { hitstopMs: 70, trauma: 0.30, fov: 1.0, rumble: { attacker: r(0.5, 0.3, 90), victim: r(0.8, 0.5, 140) } },
  clash: { hitstopMs: 110, trauma: 0.50, fov: 1.5, rumble: { both: r(0.8, 0.8, 150) } },
  /** 爆ぜ: ヒットストップは命中時のみ (hitstopMs)。命中で trauma +hitTrauma。 */
  burst: { hitstopMs: 40, trauma: 0.15, hitTrauma: 0.10, fov: 0, rumble: { self: r(0.3, 0.3, 80) } },
  explosionFirework: { hitstopMs: 90, trauma: 0.60, fov: 2.0, rumble: { near: r(0.7, 0.6, 200) }, nearRadius: 7 },
  explosionMeteor: { hitstopMs: 80, trauma: 0.70, fov: 2.5, rumble: { all: r(0.6, 0.6, 200) } },
  splash: { hitstopMs: 0, trauma: 0.08, fov: 0, rumble: { self: r(0.2, 0.4, 100) } },
  extinguish: { hitstopMs: 60, trauma: 0.50, fov: 1.5, rumble: { self: r(1.0, 1.0, 300) } },
  /** 最後の KO: sim をスロー (scale) にして実時間 slowSec、その後 slowReturnSec で 1.0 へ戻す。fov は holdSec 保持。 */
  lastKo: { hitstopMs: 0, trauma: 0.60, fov: 3.0, fovHoldSec: 1.2, slowScale: 0.3, slowSec: 1.2, slowReturnSec: 0.4, rumble: { all: r(0.5, 0.5, 250) } },
  tideRise: { hitstopMs: 0, trauma: 0.10, fov: 0, rumble: { all: r(0.15, 0.25, 400) } },
  /** 奥義の発動 (改訂9): ヒットストップ 90ms、スローは実時間 0.25 秒 (scale 倍速)。 */
  superRelease: { hitstopMs: 90, trauma: 0.90, fov: 4.0, slowScale: 0.3, slowSec: 0.25, rumble: { all: r(0.8, 0.8, 300) } },
  superWindup: { hitstopMs: 0, trauma: 0.10, fov: 0, rumble: { self: r(0.3, 0.5, 450) } },
  superHit: { hitstopMs: 0, trauma: 0.10, fov: 0, rumble: { victim: r(1.0, 0.8, 220) } },
  chargeLevelUp: { hitstopMs: 0, trauma: 0.04, fov: 0, rumble: { self: r(0.3, 0.3, 90) } },
  /** 吹き消し: 消灯と同じ揺れに、ヒットストップを足さない (煙がひと吹き上がるだけ)。 */
  snuff: { hitstopMs: 40, trauma: 0.35, fov: 1.0, rumble: { self: r(0.8, 0.8, 260) } },
  /** 灯気が高いほど高い音にする段 (pitchStep = round(灯気 / pitchPerCharge))。 */
  emberPitchPerCharge: 20,
  itemPickup: { hitstopMs: 0, trauma: 0, fov: 0, rumble: { self: r(0.2, 0.2, 60) } },
} as const;

/** 同じ相手に連続で当てたときのヒット音の段上げ (B-6)。 */
export const COMBO_PITCH = { windowSec: 2.5, maxSteps: 5 } as const;
