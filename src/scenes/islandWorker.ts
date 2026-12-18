// 島の生成と地面テクスチャの塗りを担う Web Worker (islandStore.ts の builder が使う)。どちらも純粋な計算で、結果は決定的。
import { paintTerrain } from '../textures/terrainPaint';
import { TERRAIN_TEXTURE_SIZE, tideLevels01 } from '../textures/terrainTexture';
import { generateIsland } from '../sim/terrain';
import type { IslandData, IslandKind } from '../sim/types';

export interface IslandRequest { readonly id: number; readonly kind: IslandKind; readonly seed: number }
export interface IslandResponse { readonly id: number; readonly island: IslandData; readonly terrain: Uint8ClampedArray }

const scope = self as unknown as {
  onmessage: ((e: MessageEvent<IslandRequest>) => void) | null;
  postMessage(message: IslandResponse, transfer: Transferable[]): void;
};

scope.onmessage = (e) => {
  const { id, kind, seed } = e.data;
  const island = generateIsland(kind, seed);
  const terrain = paintTerrain(island, TERRAIN_TEXTURE_SIZE, tideLevels01());
  scope.postMessage({ id, island, terrain }, [terrain.buffer]);
};
