// CPU の強さと性格 (A-12)。値の所有: bots (0-3)。型は sim/types の BotLevel / BotStyle。
import type { BotLevel, BotStyle } from '../sim/types';

export interface BotLevelSpec {
  /** 反応遅延 (ms)。 */
  readonly reactionMs: number;
  /** 狙いの誤差 σ (度)。 */
  readonly aimSigmaDeg: number;
  /** 判断ミス率 0〜1。 */
  readonly mistakeRate: number;
  /** 予測回避: 思考ごとに成立する確率。 */
  readonly preemptRate: number;
  /** 反応回避: 自分に向かうダッシュが始まった瞬間の成功率。 */
  readonly evadeRate: number;
  /** 反応回避専用の短い遅延 (ms)。 */
  readonly evadeDelayMs: number;
}

export const BOT_LEVELS: Readonly<Record<BotLevel, BotLevelSpec>> = {
  easy: { reactionMs: 420, aimSigmaDeg: 22, mistakeRate: 0.18, preemptRate: 0, evadeRate: 0.15, evadeDelayMs: 200 },
  normal: { reactionMs: 320, aimSigmaDeg: 15, mistakeRate: 0.11, preemptRate: 0.08, evadeRate: 0.32, evadeDelayMs: 140 },
  hard: { reactionMs: 140, aimSigmaDeg: 4, mistakeRate: 0.02, preemptRate: 0.45, evadeRate: 0.86, evadeDelayMs: 60 },
};

export interface BotStyleSpec {
  /** 攻撃の価値の倍率。 */
  readonly attackMul: number;
  /** 安全 (危険度の重み) の倍率。 */
  readonly safetyMul: number;
  /** 回避の倍率。 */
  readonly evadeMul: number;
  /** 火力の低い相手を優先する倍率。 */
  readonly weakPreferMul: number;
  /** 攻撃を仕掛ける最大距離 (u)。null は制限なし。 */
  readonly attackRange: number | null;
  /** 高台を保つ重み。 */
  readonly highGroundMul: number;
  /** 元気な相手 (火力が高い) を避けるか。 */
  readonly avoidHealthy: boolean;
}

export const BOT_STYLES: Readonly<Record<BotStyle, BotStyleSpec>> = {
  rusher: { attackMul: 1.3, safetyMul: 0.8, evadeMul: 1, weakPreferMul: 1, attackRange: null, highGroundMul: 1, avoidHealthy: false },
  camper: { attackMul: 1, safetyMul: 1, evadeMul: 1.3, weakPreferMul: 1, attackRange: 5, highGroundMul: 1.5, avoidHealthy: false },
  opportunist: { attackMul: 1, safetyMul: 1, evadeMul: 1, weakPreferMul: 2, attackRange: null, highGroundMul: 1, avoidHealthy: true },
};

/** 判断の間隔 (秒)。 */
export const BOT_THINK_INTERVAL = 0.1;

/** 標的の価値の重み w1〜w4 と、各意図のしきい値。 */
export const BOT_TARGETING = {
  wLowFlame: 1.0,
  wEdge: 1.2,
  wNear: 0.8,
  wDanger: 0.7,
  /** 攻撃に回る価値のしきい値 (強さ別。低いほどよく攻める。改訂10: ダッシュを攻めの主役にするため normal / hard を 2.0 から下げた)。 */
  attackThreshold: { easy: 3.0, normal: 1.7, hard: 1.7 },
  /** この距離以内の敵には reachBonus を足す (歩いて届く間合いを攻めの価値にする)。 */
  reachDist: 4,
  reachBonus: 0.5,
  /** 直近 retaliateSec 秒以内に自分を当てた相手への仕返しの加点。 */
  retaliateSec: 3,
  retaliateBonus: 0.8,
  /** 人間の標的が最後に被弾してから idleSec を超えた分に、1秒あたり idleBonusPerSec を加点 (上限 idleBonusMax)。CPU 同士には使わない (4 人戦のラウンドが縮むため)。 */
  idleSec: 5,
  idleBonusPerSec: 0.3,
  idleBonusMax: 1.6,
  dashRange: 3.2,
  dashAngleDeg: 12,
  spacingMin: 4,
  spacingMax: 6,
} as const;

/** 濃霧の夜の鈍り。 */
export const BOT_FOG = { reactionExtraMs: 80, aimSigmaMul: 1.5 } as const;

/** ひとり旅の CPU の補正 (A-12)。 */
export const BOT_JOURNEY = {
  humanTargetMul: 0.8,
  /** 自分より人間に近い CPU がいるときの人間の標的価値の減算。 */
  singleHunterPenalty: 0.3,
  /** ひとり旅 (singleHunter) で人間を標的にする価値にさらに掛ける倍率 (1.0 = 減らさない。ダッシュ連打の代役の勝ち率は夜が進むほど下がり、第6夜はほぼ 0 になる: test:stats)。 */
  singleHunterMul: 1.0,
  /** 対戦のラバーバンド: 人間が首位からこの点以上離されたら標的の優先度を下げる。 */
  rubberBandGap: 4,
  rubberBandMul: 0.7,
} as const;

/** 意図の表 (A-12) の距離としきい値。 */
export const BOT_INTENT = {
  escapeSearch: { directions: 16, radiusMin: 1, radiusMax: 8 },
  retreat: { lookaheadSec: 6, margin: 0.6, marginSmallLand: 0.15, smallLandArea: 30, edgeDist: 2, enemyDist: 3, sampleDirs: 8, minGain: 1.5 },
  preempt: { range: 4.8, facingDeg: 20, readySoonSec: 0.3 },
  heal: { flameBelow: 50, healTo: 80, bonfireRange: 12, enemyClear: 3 },
  item: { range: 6 },
  maxHeightSamples: 64,
} as const;

/**
 * 詰めるダッシュ (normal / hard): 逃げる標的へ距離 min〜max で、離れる速度が awaySpeed 以上のとき撃つ。
 * humansOnly: 人間の標的にだけ使う (CPU 同士で使うと 4 人戦のラウンドが 60 秒を割るため)。
 */
export const BOT_CHASE = { min: 3.4, max: 6.5, awaySpeed: 3, landAhead: 3.6, humansOnly: true } as const;

/**
 * 陸地が狭くなるほど攻撃のしきい値を下げる (終盤の山頂の取り合い)。fullArea 以下で最大、zeroArea 以上で効かない。
 * waitStage の間は取り合いを仕掛けにくくし (しきい値 × waitMul)、最後の潮が満ちてから (5段目) 一斉に争う。
 */
export const BOT_PRESSURE = { zeroArea: 110, fullArea: 72, thresholdCut: 0.9, valueBonus: 1.2, duelAt: 0.6, waitStage: 4, waitMul: 2.5, duelThresholdMul: 0.5, duelPreemptAdd: 0.2, duelEvadeAdd: 0.1 } as const;

/**
 * 火種の取り方 (改訂9 1-7)。価値 ÷ (距離 + distBias) がこの値以上の火種へ向かう。
 * gatherSec までは (火種あつめ) 近くに敵がいなければ火種を最優先。enemyNear 以内に敵がいれば攻撃を優先する。
 */
export const BOT_EMBER = {
  distBias: 2,
  minScore: { easy: 1.6, normal: 2.2, hard: 1.8 },
  maxDist: { easy: 6, normal: 8, hard: 12 },
  /** 火種あつめの間は、攻撃のしきい値に掛ける (序盤は集める時間)。 */
  gatherAttackMul: 1.3,
  enemyNear: 4,
  /** 人間が standingSpeed (u/s) 未満で standingSec 秒以上被弾していないとき、火種より狙う。 */
  standingSpeed: 0.3,
  standingSec: 3,
  /** 灯気がこの値以上になったら、攻撃の価値が低いとき以外は拾いに行かない (段 3 のあとは使うほうが先)。 */
  stopAtCharge: 100,
  /** 大火種の予告へ向かう強さ。easy は向かわない。 */
  warnLevels: ['normal', 'hard'],
  /** 待ち伏せ (camper) は予告の点の近く (u) で待つ。 */
  camperWait: 3,
} as const;

/** 奥義の使いどころ (強さ別)。range 以内に minFoes 人以上、または (hard) 水際から edgeWithin 以内の敵が 1 人。 */
export const BOT_SUPER = {
  easy: { range: 5, minFoes: 1, edgeWithin: 0 },
  normal: { range: 6, minFoes: 1, edgeWithin: 0 },
  hard: { range: 6.5, minFoes: 2, edgeWithin: 4 },
  /** 奥義を構える前に、灯気 100 のまま待たない (使えるなら使う)。 */
  edgeProbeRadii: [2, 4],
} as const;

/** 相手の奥義の構えへの対応。normal は半径の外へ逃げる。hard は interruptWithin 以内ならダッシュで割り込み、遠ければ逃げる。 */
export const BOT_DODGE_SUPER = {
  /** 避ける対象の半径に足す余裕 (u)。 */
  margin: 1.0,
  interruptWithin: 4,
  lock: 0.3,
} as const;

/** 吹き消し狙い: 火力が lowBelow 未満の相手の価値の加点 (つよいだけ。弱いほど大きい)。火力の低い自分は かがり火 へ戻る。 */
export const BOT_SNUFF = {
  lowBelow: 40,
  bonus: { easy: 0, normal: 0.6, hard: 1.3 },
} as const;

/** 火力が低いときの退き方 (改訂9 1-7): flameBelow 未満なら、敵が近くても かがり火 (bonfireRange 以内) へ退く。なければ敵から離れる。 */
export const BOT_LOW_FLAME = {
  flameBelow: { easy: 25, normal: 45, hard: 45 },
  bonfireRange: 14,
  enemyWatch: 9,
  retreatRadius: 5,
} as const;

/**
 * 爆ぜは「近づかれたときの守り」(改訂10)。予測回避 (preempt) では、脅威がこの距離 (u) 以内に来たときだけ爆ぜる。
 * 予測回避を選ぶたびに preemptRate の確率で「爆ぜる回避」にし、外れたときは横へ歩くだけ。
 * 以前は 3.4u で毎回撃っていて、爆ぜが攻めの主役になりダッシュの読み合いが薄れた。
 */
export const BOT_BURST = {
  preemptRange: 2.4,
  /** 脅威が人間のときの距離 (2.8u。爆ぜの半径 2.6u の少し外から、ダッシュ連打の人間には早めに爆ぜる)。 */
  humanThreatRange: 2.8,
  preemptRate: { easy: 0, normal: 0.3, hard: 0.4 },
  /** 脅威が人間のときの率 (ダッシュ連打の人間には、近づかれたら爆ぜて守る)。 */
  humanThreatRate: { easy: 0, normal: 0.9, hard: 0.9 },
} as const;
