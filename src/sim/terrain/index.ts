// 島の手続き生成の入口 (F-3)。
import type { IslandData, IslandKind } from '../types';
import { generate } from './generate';
import { inspect } from './validate';

export interface IslandReport {
  readonly landArea: readonly number[];        // 各潮位 (6段) より上の面積 u²
  readonly gentleShare: readonly number[];     // 各潮位より上の陸地のうち、傾斜20°未満の割合
  readonly maxSlopeDeg: number; readonly summitArea: number; readonly ok: boolean; readonly reasons: readonly string[];
}

/** 決定的。検証に通る島だけを返す (6回やり直しても駄目なら最も条件に近いもの。そのとき ok は false)。 */
export function generateIsland(kind: IslandKind, seed: number): IslandData {
  return generate(kind, seed, (island) => inspect(island).reasons.length);
}

export function inspectIsland(island: IslandData): IslandReport {
  return inspect(island);
}
