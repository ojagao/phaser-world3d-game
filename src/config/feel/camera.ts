// カメラ、画面揺れ、fov の値 (A-6、B-6)。値の所有: render-stage (0-3)
import type { PlayCameraConfig } from '../../shared/cameraMath';

const DEG = Math.PI / 180;

/** `play` の当てはめ設定。角度はラジアン。 */
const play: PlayCameraConfig = {
  pitch: 58 * DEG,
  fov: 40 * DEG,
  aspect: 16 / 9,
  minDistance: 20,
  maxDistance: 64,
  marginOut: 0.84,
  marginIn: 0.75,
  /** 上側だけ広く空ける (HUD の潮ゲージとパネルが上 90〜180px を使う。上端から約 137px / 162px)。 */
  marginTopOut: 0.62,
  marginTopIn: 0.55,
  headRoom: 2.1,
  leadSec: 0.3,
  leadMax: 2,
  focusLift: 0.8,
};

export const CAMERA = {
  play,
  /** play の追従 rate (指数平滑 1 − exp(−rate·dt))。 */
  playRates: { pullIn: 8, pushOut: 1.2, focus: 6 },
  /** 周回するモード: ヨーは yawRate rad/s で回る。角度はラジアン。 */
  attract: { pitch: 24 * DEG, distance: 44, yawRate: 0.06 },
  /** ラウンド開始: 俯角 22° → 58°、距離 50 → 試合の値、ヨー +110° → 0° (easeInOutCubic)。 */
  intro: { pitchFrom: 22 * DEG, pitchTo: 58 * DEG, distanceFrom: 50, yawFrom: 110 * DEG },
  /** 決着: 俯角 58° → 38°、距離 → 14 (勝者へ)、ヨー 0 → +25°。 */
  finish: { pitchFrom: 58 * DEG, pitchTo: 38 * DEG, distanceTo: 14, yawTo: 25 * DEG },
  scoreboard: { pitch: 30 * DEG, distance: 48, yawRate: 0.05 },
  dawn: { pitch: 18 * DEG, distance: 54, yawRate: 0.04 },
} as const;

/** 画面揺れ (B-6)。World3D の表示を 4% 大きくして位置をずらす。 */
export const SHAKE = {
  decayPerSec: 1.6,
  offsetX: 14,
  offsetY: 10,
  /** ロール (rad) = trauma² × maxRoll × ノイズ。 */
  maxRoll: 0.02,
  noiseHz: 30,
  /** 潮の上昇中の trauma の下限。 */
  tideFloor: 0.10,
  tideFloorSec: 2.5,
  /** 設定「画面の揺れ」の倍率。 */
  scale: { strong: 1.0, weak: 0.5, off: 0 },
} as const;

export const FOV_KICK = {
  /** 基本の fov (度)。 */
  baseDeg: 40,
  maxKickDeg: 4,
  returnDegPerSec: 10,
} as const;
