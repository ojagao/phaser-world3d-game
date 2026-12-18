// 遠景の岩柱の配置 (純関数)。周回カメラの軌道の外へ置く。軌道は画面ごとの島の置き場所 (layoutShift) でずれ、水平半径が最大 約 72u になる。
import { hash2 } from '../../shared/rng';

export const PILLAR_COUNT = 5;
/** 柱の mesh の拡大率 (scale に掛ける)。低く太くして、遠景でも頂上が画面に入るようにする。 */
export const PILLAR_SCALE_XZ = 0.65;
export const PILLAR_SCALE_Y = 0.33;
/** 柱の根元の y (潮が上がっても足元が見えないよう沈める) と lathe の高さ。 */
export const PILLAR_BASE_Y = -2;
export const PILLAR_HEIGHT = 8.4;
export interface PillarPlacement { readonly x: number; readonly z: number; readonly scale: number }

/** seed ごとの岩柱の位置と大きさ。半径 82〜100u、scale 4〜4.6 (attract の周回で頂上が画面上端に収まる上限)。 */
export function pillarPlacements(seed: number): readonly PillarPlacement[] {
  return Array.from({ length: PILLAR_COUNT }, (_, i) => {
    const angle = ((i + 0.15 + 0.7 * hash2(seed, i, 11)) / PILLAR_COUNT) * Math.PI * 2;
    const radius = 82 + 18 * hash2(seed, i, 12);
    const scale = 4 + 0.6 * hash2(seed, i, 13);
    return { x: Math.cos(angle) * radius, z: Math.sin(angle) * radius, scale };
  });
}
