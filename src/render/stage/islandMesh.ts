// 島の地形メッシュと海底 (C-7)。島ごとに作り直す。
import type Phaser from 'phaser';
import { FRAME, TEX } from '../../config/assets';
import { NIGHT } from '../../config/palette';
import type { IslandData } from '../../sim/types';
import { updateTerrainTexture } from '../../textures';

type World = Phaser.GameObjects.World3D;

export interface IslandMesh { destroy(): void }

/** IslandData.heights (Float32Array) を Terrain3D の行の配列にする (G-3)。 */
export function heightRows(island: IslandData): number[][] {
  const { rows, cols, heights } = island;
  return Array.from({ length: rows }, (_, r) => Array.from(heights.subarray(r * cols, (r + 1) * cols)));
}

/** updateTerrainTexture → addTerrain の順。海底は地形の外側が透けないように (影は受けるだけ)。terrainPixels = Worker で塗り済みの画素 (省略は自分で塗る)。 */
export function createIslandMesh(scene: Phaser.Scene, world: World, island: IslandData, terrainPixels?: Uint8ClampedArray): IslandMesh {
  updateTerrainTexture(scene, island, terrainPixels);
  const terrain = world.addTerrain(0, 0, 0, island.size, island.maxHeight, island.size, heightRows(island), TEX.terrain);
  terrain.name = 'stage-terrain';
  const seabed = world.addPlane(0, -0.05, 0, 400, 400, TEX.atlas, FRAME.white).setTint(NIGHT.seabed).setCastShadow(false);
  seabed.name = 'stage-seabed';
  return {
    destroy: () => {
      terrain.destroy();
      seabed.destroy();
    },
  };
}
