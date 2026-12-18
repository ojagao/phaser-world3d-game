// 奥義の見せ方 (改訂10)。値の所有は描画層。
// 発動: 閃光は 0.1 秒以内に引いて中心のプレイヤーを隠さない。範囲 SUPER.radius は、広がる輪と縁の火の粉で読ませる。
// 構え: 巻き込まれる側が「逃げろ」と読める朱の縁。
export const SUPER_RELEASE_FX = {
  /** 発動の閃光。0.1 秒以内に引く (sec)。玉は小さく、プレイヤーの胸の高さに置く。 */
  flash: { radius: 11, intensity: 5.5, sec: 0.09, sprite: 6 },
  /** 輪の寿命 (秒)。外 (プレイヤー色) の方が長く残る。 */
  ringSec: 0.6,
  innerRingSec: 0.4,
  /** 縁 (半径 SUPER.radius) に輪状に出す粒の数。 */
  rimSpark: 44,
  rimEmber: 20,
} as const;

/** 構えの縁 (朱)。UI の「朱」と同じ色。 */
export const SUPER_EDGE = {
  color: 0xe8452c,
  width: 0.34,
  alphaFrom: 0.5,
  pulseHz: 7,
  pulseDepth: 0.18,
} as const;
