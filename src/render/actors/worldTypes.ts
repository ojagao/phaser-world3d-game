// World3D の型の別名と、ジオメトリを一度だけ作る小さな補助。phaser は型としてだけ参照する。
import type Phaser from 'phaser';

export type World = Phaser.GameObjects.World3D;
export type Mesh = Phaser.GameObjects.Mesh3D;
export type Light = Phaser.GameObjects.Light3D;
export type Emitter = Phaser.GameObjects.ParticleEmitter3D;

/** 同じキーで 2 度 create すると警告が出るので、無いときだけ作る (G-2)。 */
export function ensureLathe(world: World, key: string, points: readonly number[], segments: number, smooth = true): void {
  if (world.getGeometry(key) === null) world.createLathe(key, [...points], segments, smooth);
}

export function ensureExtrude(world: World, key: string, outline: readonly number[], depth: number, holes: readonly (readonly number[])[] = []): void {
  if (world.getGeometry(key) === null) world.createExtrude(key, [...outline], depth, holes.map((h) => [...h]));
}

/** 正 n 角形の輪郭 [x0, y0, x1, y1, …]。 */
export function polygon(n: number, radius: number): readonly number[] {
  const out: number[] = [];
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2;
    out.push(Math.cos(a) * radius, Math.sin(a) * radius);
  }
  return out;
}

/** 毎フレーム呼ぶ setVisible の呼び出しを減らすための、値が変わったときだけ呼ぶ補助。 */
export function setVisibleIfChanged(mesh: Mesh, visible: boolean, memo: { v: boolean | null }): void {
  if (memo.v === visible) return;
  memo.v = visible;
  mesh.setVisible(visible);
}

export const hexParts = (c: number): readonly [number, number, number] => [(c >> 16) & 0xff, (c >> 8) & 0xff, c & 0xff];

/** a から b へ t (0〜1) で混ぜた色。 */
export function mixColor(a: number, b: number, t: number): number {
  const [ar, ag, ab] = hexParts(a);
  const [br, bg, bb] = hexParts(b);
  const m = (x: number, y: number): number => Math.round(x + (y - x) * t);
  return (m(ar, br) << 16) | (m(ag, bg) << 8) | m(ab, bb);
}

export const scaleColor = (c: number, k: number): number => mixColor(0x000000, c, k);
