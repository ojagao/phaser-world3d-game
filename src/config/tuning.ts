// sim が読む手触りの値 (B-1〜B-4、A-8)。値の所有: sim-core (0-3)
// 角度は度で書いて定数ではラジアンに直す。距離 u、時間 秒、速度 u/s。

const DEG = Math.PI / 180;

export const INPUT = {
  /** A と B の押下を保持する秒数 (B-5、A-5-4)。 */
  bufferSec: 0.12,
} as const;

export const WHIM = {
  /** ラウンド2以降の抽選 (A-3-7)。同じものは連続しない。 */
  noneRate: 0.2, fogRate: 0.4, meteorRate: 0.4,
} as const;

export const MOVE = {
  maxSpeed: 7.0,
  accel: 55,
  decel: 45,
  /** 入力が速度と逆向き (内積 < 0) のときの加速度倍率。 */
  reverseAccelMul: 1.5,
  turnRate: 16,
  /** 滑り: 下り方向へ driftSpeed × clamp01((θ − driftStart) / driftRamp) u/s。入力なしのときだけ。 */
  driftSpeed: 2.5,
  driftStart: 28 * DEG,
  driftRamp: 12 * DEG,
  /** 上り坂の最高速 × (1 − uphillSlow × clamp01((θ − uphillStart) / uphillRamp))。 */
  uphillSlow: 0.3,
  uphillStart: 20 * DEG,
  uphillRamp: 14 * DEG,
  gravity: 28,
  airAccel: 12,
  /** 濡れ砂帯: 地面高が 水位 + wetBandLow 〜 水位 + wetBandHigh。 */
  wetBandLow: -0.25,
  wetBandHigh: 0.5,
  wetAccel: 40,
  wetDecel: 14,
  waterSpeedMul: 0.55,
  waterAccel: 30,
  hitstunDecel: 10,
  /** 通常接触: 相対速度の法線成分の交換率。 */
  contactRestitution: 0.5,
  rockBounce: -0.3,
  teamKnockbackMul: 0.3,
  teamHitstun: 0.1,
} as const;

export const DASH = {
  duration: 0.22,
  speed: 16,
  cooldown: 0.9,
  /** 1ステップの移動線分と相手の円の半径の和。 */
  hitRadius: 1.3,
  /** 高さの差がこれ以上だと当たらない。 */
  heightTolerance: 0.8,
  knockback: 11,
  /** 吹き飛び方向 = ダッシュ方向 × dirWeight + 中心間方向 × (1 − dirWeight)。 */
  dirWeight: 0.7,
  lift: 3.5,
  flameDamage: 14,
  hitstun: 0.30,
  attackerRecoil: -0.2,
  attackerRecovery: 0.1,
  clashKnockback: 9,
  clashHitstun: 0.18,
  clashCooldown: 0.3,
  /** 終了時に速度を最高速のこの倍率に落とす。 */
  endSpeedMul: 0.6,
  skipDuration: 0.16,
  skipSpeed: 13,
  /** 入水からこの秒後に水切りが使える。 */
  skipDelay: 0.1,
} as const;

export const BURST = {
  /** 押した瞬間から出るまでの予備動作 (秒)。長押ししても挙動は変わらない (改訂9b)。 */
  startup: 0.08,
  radius: 2.6,
  knockback: 8.5,
  lift: 3,
  flameDamage: 8,
  hitstun: 0.22,
  recovery: 0.22,
  cooldown: 0.7,
  /** 足元が地面からこれ以上離れている間、地上のダッシュは当たらない。 */
  airInvulnLift: 0.7,
  /** 距離による減衰: 半径の端での割合。 */
  edgeFalloff: 0.8,
} as const;

export const FLAME = {
  initial: 100,
  /** 火力が 0 以下になった瞬間に消灯する (吹き消し、改訂9)。 */
  min: 0,
  max: 100,
  /** 吹き飛び倍率 = 1 + (1 − 火力/100) × knockbackScale。 */
  knockbackScale: 1.2,
  regenDelay: 5,
  regenRate: 2,
  /** 自然回復はこの値までしか戻さない (かがり火と油壺は 100 まで)。 */
  regenCap: 40,
  bonfireRadius: 3.0,
  bonfireRate: 9,
  oilGain: 40,
  /** 火力がこの値未満のあいだ「風前の灯」: ライトがちらつき、HUD の火力バーが赤く点滅する。 */
  lowWarn: 25,
  flickerBelow: 25,
} as const;

export const WATER = {
  /** 消灯タイマーの上限。 */
  drownMax: 1.6,
  drownRate: 1,
  recoverRate: 0.6,
  /** KO の認定: 消灯のこの秒以内に最後に当てた相手。 */
  koWindow: 5,
} as const;

export const TIDE = {
  /** 島の最大高に対する割合 (5回上がる後の6段)。 */
  levels: [0.16, 0.30, 0.44, 0.58, 0.72, 0.84],
  firstRise: 16,
  interval: 16,
  intervalSpring: 13,
  warning: 4,
  riseDuration: 2.5,
  suddenDelay: 6,
  /** サドンデスの上昇速度 (最大高に対する割合/秒)。 */
  suddenRate: 0.03,
  suddenMaxFactor: 1.12,
} as const;

export const ITEM = {
  firstAt: 3,
  interval: 12,
  maxActive: 2,
  minAboveWater: 1.0,
  oilRate: 0.55,
  /** 生存者全員の火力がこの値以上なら花火玉の出現率を上げる。 */
  allHealthyFlame: 70,
  oilRateHealthy: 0.2,
  pickupRadius: 1.1,
  explosion: { radius: 3.6, knockback: 15, lift: 5, flameDamage: 18, hitstun: 0.35 },
} as const;

export const METEOR = {
  firstAt: 8,
  interval: 9,
  warn: 2.2,
  targetJitter: 3,
  /** 採用条件: 爆発半径の外に、水位 + escapeAboveWater 以上の陸地が escapeArea u² 以上残ること。 */
  escapeAboveWater: 0.3,
  escapeArea: 6,
  retries: 8,
  /** 予告開始の時点で水位より上の陸地がこの面積未満なら「狭い」爆発。 */
  narrowArea: 120,
  normal: { radius: 3.6, knockback: 15, lift: 6, flameDamage: 15, hitstun: 0.35 },
  narrow: { radius: 2.2, knockback: 10, lift: 5, flameDamage: 15, hitstun: 0.35 },
} as const;

export const GHOST = {
  speed: 9,
  accel: 40,
  gustInterval: 2.5,
  BOT_GUST_INTERVAL_JOURNEY: 4,
  gustRadius: 3.0,
  gustPush: 9,
  /** 突風を受けた直後の操作不能。 */
  GUST_STUN: 0.18,
  /** 同じ相手に突風が効かない秒数。 */
  GUST_IMMUNITY: 1.5,
  /** 道連れ: 突風のこの秒以内に相手が消灯。 */
  assistWindow: 3,
  lightRadius: 4,
} as const;

export const SCORE = {
  first: 3,
  second: 1,
  ko: 1,
  assist: 1,
  teamWin: 3,
} as const;

export const DEFAULT_MODS = {
  dashCooldownMul: 1,
  knockbackTakenMul: 1,
  moveSpeedMul: 1,
  flameRegenMul: 1,
} as const;

/** 灯気 (チャージ) の段 (改訂9 1-3)。灯気 0〜100。 */
export const CHARGE = {
  max: 100,
  /** 段 1、2、3 に入る灯気の下限 (33 / 34、66 / 67、99 / 100 が境目)。 */
  levelFrom: [34, 67, 100],
  /** 段ごとの、与える吹き飛びと火力ダメージの倍率 (添字 = 段)。 */
  knockMul: [1, 1.1, 1.2, 1.3],
  damageMul: [1, 1.15, 1.3, 1.45],
} as const;

/** 火種 (改訂9 1-3)。 */
export const EMBER = {
  smallValue: 12,
  bigValue: 30,
  initialCount: 15,
  /** 開始位置からの最小距離、火種どうしの最小間隔、潮 0 段の水位からの最小の高さ。 */
  minSpawnDist: 3,
  minGap: 2.5,
  minAboveWater: 0.6,
  /** 補充の間隔 (秒) と、補充しながら保つ小火種の上限。 */
  refillInterval: 8,
  maxSmall: 6,
  /** 置く場所を探す円 (島の中心から。items と同じ) と試行回数。見つからなければ 1 秒後に再試行。 */
  spawnRadius: 20,
  spawnTries: 30,
  retryDelay: 1,
  rockMargin: 0.5,
  /** 大火種: 最初の予告は 3 秒、出現は 6 秒。以後 interval 秒ごと。予告は warn 秒。 */
  bigFirstWarnAt: 3,
  bigWarn: 3,
  bigInterval: 20,
  /** 2 個目以降は、予告水位よりこの高さ以上の陸地に置く。 */
  bigAboveWater: 1,
  /** 攻撃を当てて +hitGain、受けて -hitLoss。 */
  hitGain: 2,
  hitLoss: 10,
  /** 落とした火種: 消えるまでの秒、拾えるようになるまでの秒 (落とした本人が即座に拾い直さないため)、消灯で分ける最大数。 */
  dropTtl: 8,
  dropGrace: 0.6,
  dropMaxPieces: 4,
  dropScatter: 0.8,
} as const;

/** 奥義「大灯火」 (改訂9 1-4)。 */
export const SUPER = {
  /** ダッシュと爆ぜの押下がこの秒以内に両方立てば同時押し。 */
  pairWindow: 0.1,
  windup: 0.45,
  radius: 7.5,
  knockback: 24,
  /** 衝撃波の端での倍率 (中心 1.0)。 */
  edgeMul: 0.6,
  lift: 7,
  flameDamage: 30,
  hitstun: 0.5,
  /** 発動からの無敵の秒、後隙の秒。 */
  invuln: 0.2,
  recovery: 0.4,
  /** 構え中に攻撃を受けたら灯気がこれだけ戻る。 */
  refund: 50,
  /** 構え中の被吹き飛び倍率。 */
  windupVuln: 1.3,
} as const;
