// bot の記憶の型と作成 (A-12)。中身はこのモジュールだけが触る。すべて readonly。
// 設計書 F-7 の欄に、実行に必要な goal / lockFor / evadeDir / targetEdge を足してある。
import { hash2, nextFloat, seedRng } from '../shared/rng';
import type { BotLevel, BotStyle, PlayerId, Vec2 } from '../sim/types';
import { BOT_THINK_INTERVAL } from '../config/bots';

export type BotIntent = 'dodgeSuper' | 'ember' | 'escapeWater' | 'retreat' | 'preempt' | 'evade' | 'heal' | 'item' | 'attack' | 'position';

/** 標的の周りの水際の情報 (思考のときに高さを標本して求める)。 */
export interface EdgeInfo {
  /** 水際へ向かう単位ベクトル。水際が見つからなければ (0, 0)。 */
  readonly dirX: number;
  readonly dirZ: number;
  /** 0〜1。1 に近いほど水際に近い。 */
  readonly proximity: number;
}

export type EvadeKind = 'burst' | 'dash' | 'step';

export const NO_EDGE: EdgeInfo = { dirX: 0, dirZ: 0, proximity: 0 };

export interface BotMemory {
  readonly id: PlayerId;
  readonly level: BotLevel;
  readonly style: BotStyle;
  readonly rng: number;
  readonly thinkIn: number;                    // 次に考えるまでの秒
  readonly intent: BotIntent;
  readonly pendingIntent: BotIntent | null;
  readonly pendingIn: number;                  // 反応遅延の残り
  readonly targetId: PlayerId | null;
  readonly mistakeFor: number;                 // 判断ミス (うろうろ) の残り秒
  readonly aimError: number;                   // ダッシュの狙いの誤差 (ラジアン)
  readonly evadeIn: number | null;             // 反応回避の実行までの残り秒
  readonly seenDashOf: readonly boolean[];     // 添字 = PlayerId
  // ---- 実行に使う追加欄 ----
  readonly goal: Vec2 | null;
  readonly pendingGoal: Vec2 | null;
  readonly lockFor: number;                    // この間は意図を変えない (回避)
  readonly evadeDir: Vec2 | null;              // 避ける相手のダッシュ方向
  readonly evadeSide: 1 | -1;                  // 横へ避ける向き
  readonly evadeKind: EvadeKind | null;        // 回避の実行中の手段
  readonly targetEdge: EdgeInfo;
}

/** ステップの中だけで使う乱数の入れ物。memory.rng に書き戻す (E-4: ステップ内の蓄積)。 */
export interface RngBox { state: number }

export function drawFloat(box: RngBox): number {
  const [v, next] = nextFloat(box.state);
  box.state = next;
  return v;
}

/** 標準正規分布 (Box-Muller)。 */
export function drawGauss(box: RngBox): number {
  const u = Math.max(1e-9, drawFloat(box));
  const v = drawFloat(box);
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
}

export function createBotMemory(id: PlayerId, level: BotLevel, style: BotStyle, seed: number): BotMemory {
  const box: RngBox = { state: seedRng(Math.floor(hash2(seed, id, 7) * 4294967296)) };
  const stagger = drawFloat(box) * BOT_THINK_INTERVAL;
  return {
    id, level, style, rng: box.state, thinkIn: stagger,
    intent: 'position', pendingIntent: null, pendingIn: 0, targetId: null,
    mistakeFor: 0, aimError: 0, evadeIn: null,
    seenDashOf: [false, false, false, false],
    goal: null, pendingGoal: null, lockFor: 0, evadeDir: null, evadeSide: 1, evadeKind: null, targetEdge: NO_EDGE,
  };
}
