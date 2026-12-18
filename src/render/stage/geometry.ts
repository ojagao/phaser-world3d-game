// ジオメトリは World3D ごとに 1 度だけ作る (同じキーで 2 度作ると警告が出る)。
import type Phaser from 'phaser';

type World = Phaser.GameObjects.World3D;

export function ensureLathe(world: World, key: string, points: readonly number[], segments: number, smooth = true): void {
  if (world.getGeometry(key) === null) world.createLathe(key, [...points], segments, smooth);
}

export function ensureExtrude(world: World, key: string, points: readonly number[], depth: number): void {
  if (world.getGeometry(key) === null) world.createExtrude(key, [...points], depth);
}
