// 出入りの動き。項目を 30ms ずつずらして、180ms でスライド + フェードして出す。
//   const run = enterItems(scene, [card.root, hint.root, ...], { dx: 28 });   // いまの位置が最後の位置
//   run.cancel();                                                              // 途中で画面が変わったとき (最後の位置・不透明に戻す)
// 画面全体の出入りは src/ui/index.ts が SCREEN_FADE (180ms) で行う。画面の中の項目の出方はこちらを使う。
import type Phaser from 'phaser';
import { MOTION, enterState, staggerDelays } from './motionMath';

export interface Movable { x: number; y: number; alpha: number }

export interface EnterOptions {
  /** 出る前の x のずれ (px)。既定 28 (右から)。 */
  readonly dx?: number;
  readonly dy?: number;
  /** 最初の遅れ (ms)。 */
  readonly delayMs?: number;
  readonly stepMs?: number;
}

export interface EnterRun { cancel(): void }

/** 動きの途中の項目の「最後の位置」。出入りの途中でもう一度呼ばれたとき、途中の位置を最後の位置と取り違えない。 */
const pendingRests = new WeakMap<object, { readonly x: number; readonly y: number }>();

export function enterItems(scene: Phaser.Scene, items: readonly Movable[], opts: EnterOptions = {}): EnterRun {
  const dx = opts.dx ?? MOTION.slidePx;
  const dy = opts.dy ?? 0;
  const delays = staggerDelays(items.length, opts.stepMs ?? MOTION.staggerMs);
  const rests = items.map((it) => pendingRests.get(it) ?? { x: it.x, y: it.y });
  items.forEach((it, i) => { pendingRests.set(it, rests[i] ?? { x: it.x, y: it.y }); });
  items.forEach((it, i) => {
    scene.tweens.killTweensOf(it);
    it.alpha = 0;
    it.x = (rests[i]?.x ?? 0) + dx;
    it.y = (rests[i]?.y ?? 0) + dy;
    scene.tweens.add({
      targets: it, alpha: 1, x: rests[i]?.x ?? 0, y: rests[i]?.y ?? 0,
      duration: MOTION.enterMs, delay: (opts.delayMs ?? 0) + (delays[i] ?? 0), ease: 'Sine.easeOut',
      onComplete: () => { pendingRests.delete(it); },
    });
  });
  return {
    cancel(): void {
      items.forEach((it, i) => {
        scene.tweens.killTweensOf(it);
        pendingRests.delete(it);
        it.alpha = 1;
        it.x = rests[i]?.x ?? it.x;
        it.y = rests[i]?.y ?? it.y;
      });
    },
  };
}

/**
 * 時間 (画面が出てからの秒) で決まる出入り。enterItems と同じ動き (30ms ずつずらし、180ms で右からスライド + フェード) を、
 * 毎フレームの呼び出しで求める。表のように行が作り直される部品 (作り直されると tween の対象が消える) のために使う。
 * 呼ぶたびに、items の alpha と x を elapsed に合わせて上書きする (x は restX からのずれ)。
 */
export function staggerByTime(items: readonly Movable[], elapsedSec: number, opts: EnterOptions & { readonly restX?: number } = {}): void {
  const delays = staggerDelays(items.length, opts.stepMs ?? MOTION.staggerMs);
  const slide = opts.dx ?? MOTION.slidePx;
  items.forEach((it, i) => {
    const st = enterState(elapsedSec * 1000, (opts.delayMs ?? 0) + (delays[i] ?? 0), MOTION.enterMs, slide);
    it.alpha = st.alpha;
    it.x = (opts.restX ?? 0) + st.offset;
  });
}

/** staggerByTime が終わる秒 (最後の項目が止まる時刻)。これを過ぎたら呼ばなくてよい。 */
export function staggerEndSec(count: number, opts: EnterOptions = {}): number {
  const delays = staggerDelays(count, opts.stepMs ?? MOTION.staggerMs);
  return ((opts.delayMs ?? 0) + (delays[delays.length - 1] ?? 0) + MOTION.enterMs) / 1000;
}
