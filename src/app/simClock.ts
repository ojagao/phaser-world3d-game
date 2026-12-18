// 固定タイムステップの時計 (E-3、B-6)。純粋関数。引数は書き換えない。
import { HITSTOP, FEEL } from '../config/feel/impact';
import { SIM_DT } from '../config/world';
import { clamp, lerp } from '../shared/math';

export interface SimClock {
  readonly accumulator: number;     // 秒
  readonly hitstop: number;         // 残り秒
  readonly stopBudget: number;      // 直近に使ったヒットストップの量 (秒)。毎秒 0.18 ずつ減る。0.18 を超えて積めない (B-6)
  readonly timeScale: number;       // 1 = 通常、0.3 = 最後のKOのスロー
  readonly slowRemaining: number;   // スローの残り実時間
  readonly speed: number;           // 1 = 通常、3 = 人間が全員消灯した後の早送り
}
export interface ClockAdvance { readonly clock: SimClock; readonly steps: number; readonly alpha: number; readonly frozen: boolean }

/** 1フレームに進めるステップ数の上限 = この値 × speed。 */
export const MAX_STEPS_PER_SPEED = 5;
const EPS = 1e-9;
const MIN_SPEED = 1;
const MAX_SPEED = 8;
const MIN_SCALE = 0.05;

export function createClock(): SimClock {
  return { accumulator: 0, hitstop: 0, stopBudget: 0, timeScale: 1, slowRemaining: 0, speed: 1 };
}

/** スローの実効倍率。残りが戻し時間 (slowReturnSec) より短いあいだは 1.0 へ線形に戻す。 */
export function effectiveTimeScale(clock: SimClock): number {
  if (clock.slowRemaining <= 0) return 1;
  const back = FEEL.lastKo.slowReturnSec;
  if (clock.slowRemaining >= back) return clock.timeScale;
  return lerp(1, clock.timeScale, clock.slowRemaining / back);
}

function ageSlow(clock: SimClock, realDt: number): SimClock {
  if (clock.slowRemaining <= 0) return clock;
  const remaining = clock.slowRemaining - realDt;
  return remaining > EPS ? { ...clock, slowRemaining: remaining } : { ...clock, slowRemaining: 0, timeScale: 1 };
}

export function advanceClock(clock: SimClock, realDt: number): ClockAdvance {
  const dt = Math.max(0, realDt);
  const budget = Math.max(0, clock.stopBudget - (HITSTOP.budgetRecoverPerSec / 1000) * dt);
  const stopped = Math.min(clock.hitstop, dt);
  const live = dt - stopped;
  const scale = effectiveTimeScale(clock);
  const maxSteps = MAX_STEPS_PER_SPEED * clock.speed;
  const acc = clock.accumulator + live * scale * clock.speed;
  const wanted = Math.floor(acc / SIM_DT + EPS);
  const steps = Math.min(wanted, maxSteps);
  const left = wanted > maxSteps ? acc - wanted * SIM_DT : acc - steps * SIM_DT;   // 上限を超えた分は捨てる
  const accumulator = Math.max(0, left);
  const aged = ageSlow({ ...clock, accumulator, hitstop: clock.hitstop - stopped, stopBudget: budget }, dt);
  const alpha = clamp(accumulator / SIM_DT, 0, 1);
  return { clock: aged, steps, alpha, frozen: stopped > 0 && live <= 0 };
}

/**
 * requestHitstop に渡す人数。人数による ×0.6 は「生存中の人間が 2 人以上」のときだけ掛けたいので、
 * そうでなければ 1 を返す (人間 1 人の当事者の当たりは表の値のまま出る)。
 */
export function crowdCount(aliveTotal: number, humansAlive: number): number {
  return humansAlive >= 2 ? aliveTotal : 1;
}

/** 生存者が3人以上なら ms × 0.6。残りと新規の大きい方。1回の上限150ms。直近の合計は 180ms まで (超える分は切り捨て)。 */
export function requestHitstop(clock: SimClock, ms: number, aliveCount: number): SimClock {
  if (!(ms > 0)) return clock;
  const crowd = aliveCount >= HITSTOP.crowdMinAlive ? HITSTOP.crowdMul : 1;
  const wantSec = Math.min(ms * crowd, HITSTOP.maxMs) / 1000;
  const room = Math.max(0, HITSTOP.budgetMs / 1000 - clock.stopBudget);
  const grant = Math.min(wantSec, room + clock.hitstop);
  const hitstop = Math.max(clock.hitstop, grant);
  const extra = hitstop - clock.hitstop;
  return { ...clock, hitstop, stopBudget: clock.stopBudget + extra };
}

/** realSec 実時間のあいだ sim の時間倍率を scale にする。終わりの戻し時間 (FEEL.lastKo.slowReturnSec) は 1.0 へなだらかに戻る。 */
export function requestSlow(clock: SimClock, scale: number, realSec: number): SimClock {
  if (!(realSec > 0)) return clock;
  return { ...clock, timeScale: clamp(scale, MIN_SCALE, 1), slowRemaining: realSec };
}

export function setSpeed(clock: SimClock, speed: number): SimClock {
  return { ...clock, speed: clamp(speed, MIN_SPEED, MAX_SPEED) };
}
