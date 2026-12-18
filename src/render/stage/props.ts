// 島の小物: かがり火の台と炎とライト、岩、潮位杭、遠景の岩柱 (C-7)。島ごとに作り直す。
import type Phaser from 'phaser';
import { FRAME, GEO, TEX } from '../../config/assets';
import { LIGHTS } from '../../config/palette';
import { hash2 } from '../../shared/rng';
import { heightAt } from '../../sim/heightfield';
import type { BonfireState, IslandData } from '../../sim/types';
import { ensureLathe } from './geometry';
import { PILLAR_BASE_Y, PILLAR_SCALE_XZ, PILLAR_SCALE_Y, pillarPlacements } from './pillarLayout';

type World = Phaser.GameObjects.World3D;
type Mesh = Phaser.GameObjects.Mesh3D;
type Light = Phaser.GameObjects.Light3D;

export interface Props {
  update(bonfires: readonly BonfireState[], waterY: number, realTime: number): void;
  destroy(): void;
}

const BRAZIER_POINTS = [0, 0, 0.5, 0, 0.42, 0.15, 0.16, 0.3, 0.16, 1.0, 0.5, 1.25, 0.55, 1.45, 0.4, 1.45, 0.3, 1.3, 0, 1.3];
const PILLAR_POINTS = [0, 0, 1.2, 0, 0.9, 3, 1.0, 6, 0.5, 8, 0, 8.4];
/** 炎の中心の高さと高さ (外炎 / 内炎)。 */
const FLAME_OUTER = { y: 1.85, radius: 0.32, height: 0.8, tint: 0xffa030 };
const FLAME_INNER = { y: 1.75, radius: 0.2, height: 0.55, tint: 0xffe080 };
/** 水位がこの高さ (台の足元から) を超えたら炎とライトは消える。 */
const SUBMERGE_HEIGHT = 0.9;
const LIGHT_HEIGHT = 2.2;

interface Flame { readonly mesh: Mesh; readonly baseY: number; readonly height: number }
interface Bonfire {
  readonly id: number;
  readonly root: Mesh;
  readonly flames: readonly Flame[];
  readonly light: Light;
  readonly groundY: number;
}

function createFlame(world: World, spec: typeof FLAME_OUTER): Flame {
  const mesh = world.addCone(0, spec.y, 0, spec.radius, spec.height, TEX.atlas, FRAME.white, 6)
    .setLighting(false).setGlow(1).setTint(spec.tint).setCastShadow(false);
  return { mesh, baseY: spec.y, height: spec.height };
}

function createBonfire(world: World, island: IslandData, id: number): Bonfire {
  const p = island.bonfires[id] ?? island.center;
  const groundY = heightAt(island, p.x, p.z);
  const root = world.addContainer(p.x, groundY, p.z);
  const brazier = world.addMesh(0, 0, 0, GEO.brazier, TEX.atlas, FRAME.rock).setTint(0x3a3030);
  const flames = [createFlame(world, FLAME_OUTER), createFlame(world, FLAME_INNER)];
  root.add([brazier, ...flames.map((f) => f.mesh)]);
  const l = LIGHTS.bonfire;
  const light = world.addLight(p.x, groundY + LIGHT_HEIGHT, p.z, l.radius, l.color, l.intensity);
  return { id, root, flames, light, groundY };
}

/** 炎のゆらぎ。id と時刻だけで決まる不規則な 0〜1 (複数の周期の和)。 */
function wobble(id: number, t: number, k: number): number {
  return 0.5 + 0.5 * (0.5 * Math.sin(t * 9.1 * k + id * 1.7) + 0.3 * Math.sin(t * 15.3 * k + id * 3.1) + 0.2 * Math.sin(t * 23.7 * k + id));
}

function updateBonfire(b: Bonfire, lit: boolean, waterY: number, t: number): void {
  const on = lit && waterY <= b.groundY + SUBMERGE_HEIGHT;
  b.light.setVisible(on);
  for (const f of b.flames) f.mesh.setVisible(on);
  if (!on) return;
  const w = wobble(b.id, t, 1);
  const sy = 0.85 + 0.35 * w;
  const sxz = 0.9 + 0.2 * wobble(b.id, t, 1.3);
  for (const f of b.flames) {
    // 底を固定して伸び縮みさせる (円錐の基準点は中心)
    f.mesh.setScale(sxz, sy, sxz).setPosition(0, f.baseY + (sy - 1) * f.height * 0.5, 0);
  }
  b.light.setIntensity(LIGHTS.bonfire.intensity * (1 + LIGHTS.bonfire.flicker * (2 * wobble(b.id, t, 0.7) - 1)));
}

function createRocks(world: World, island: IslandData): readonly Mesh[] {
  return island.rocks.map((r, i) => {
    const jitter = (axis: number): number => 2 * r.r * (0.85 + 0.3 * hash2(island.seed, i, axis));
    return world.addMesh(r.x, heightAt(island, r.x, r.z) + r.r * 0.2, r.z, 'sphere6flat', TEX.atlas, FRAME.rock)
      .setScale(jitter(1), jitter(2), jitter(3)).setTint(0x8088a0);
  });
}

function createPoles(world: World, island: IslandData): readonly Mesh[] {
  // 中心 y = 4 (下端 0、上端 8)。pole フレームは上端が最高潮位で、円柱の UV は上端が v = 0 なので向きはそのまま
  return island.poles.map((p) => world.addCylinder(p.x, 4, p.z, 0.12, 8, TEX.atlas, FRAME.pole, 6).setCastShadow(false));
}

function createPillars(world: World, island: IslandData): readonly Mesh[] {
  ensureLathe(world, GEO.pillar, PILLAR_POINTS, 7, false);
  // 低く太い柱 (頂上 約 9〜13u)。潮が上がっても足元が見えないよう少し沈める
  return pillarPlacements(island.seed).map((p) => world.addMesh(p.x, PILLAR_BASE_Y, p.z, GEO.pillar, TEX.atlas, FRAME.rock)
    .setScale(p.scale * PILLAR_SCALE_XZ, p.scale * PILLAR_SCALE_Y, p.scale * PILLAR_SCALE_XZ).setTint(0x3a4560).setCastShadow(false));
}

export function createProps(world: World, island: IslandData): Props {
  ensureLathe(world, GEO.brazier, BRAZIER_POINTS, 8, false);
  const bonfires = island.bonfires.map((_, id) => createBonfire(world, island, id));
  const statics: readonly Mesh[] = [...createRocks(world, island), ...createPoles(world, island), ...createPillars(world, island)];
  return {
    update(states, waterY, realTime) {
      for (const b of bonfires) {
        const s = states.find((x) => x.id === b.id);
        updateBonfire(b, s?.lit ?? true, waterY, realTime);
      }
    },
    destroy() {
      for (const b of bonfires) {
        world.removeLight(b.light);
        b.root.destroy();
      }
      for (const m of statics) m.destroy();
    },
  };
}
