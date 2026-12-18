// 葦のビルボード (C-7)。水没したら隠し、近く (3u) でダッシュや爆ぜがあったものだけ 0.6 秒揺らす。
import type Phaser from 'phaser';
import { FRAME, TEX } from '../../config/assets';
import { heightAt } from '../../sim/heightfield';
import type { IslandData, SimEvent } from '../../sim/types';

type World = Phaser.GameObjects.World3D;
type Billboard = Phaser.GameObjects.Billboard3D;

export interface Reeds {
  /** 見せる本数 (画質ごと。C-2)。 */
  setCount(count: number): void;
  update(waterY: number, events: readonly SimEvent[], dt: number): void;
  destroy(): void;
}

const SWAY_SEC = 0.6;
const SWAY_RADIUS = 3;
const SWAY_AMPLITUDE = 0.35;
const SWAY_HZ = 3;

interface Reed { readonly mesh: Billboard; readonly x: number; readonly z: number; readonly groundY: number; swayT: number; shown: boolean }

/** 揺らす出来事の位置 (ダッシュ開始、爆ぜ、着地)。 */
function swaySources(events: readonly SimEvent[]): readonly { readonly x: number; readonly z: number }[] {
  const out: { x: number; z: number }[] = [];
  for (const e of events) {
    if (e.type === 'dashStart' || e.type === 'burst' || e.type === 'land') out.push({ x: e.x, z: e.z });
  }
  return out;
}

export function createReeds(world: World, island: IslandData, count: number): Reeds {
  const reeds: Reed[] = island.reeds.map((p, i) => ({
    mesh: world.addBillboard(p.x, heightAt(island, p.x, p.z), p.z, TEX.atlas, i % 2 === 0 ? FRAME.reedA : FRAME.reedB).setSize(0.8, 1.4).setLighting(false).setTint(0x6f8f78),
    x: p.x, z: p.z, groundY: heightAt(island, p.x, p.z), swayT: 0, shown: true,
  }));
  let limit = count;

  function swayNear(sources: readonly { readonly x: number; readonly z: number }[]): void {
    for (const r of reeds) {
      for (const s of sources) {
        if (Math.hypot(r.x - s.x, r.z - s.z) <= SWAY_RADIUS) r.swayT = SWAY_SEC;
      }
    }
  }

  return {
    setCount(n) { limit = n; },
    update(waterY, events, dt) {
      swayNear(swaySources(events));
      reeds.forEach((r, i) => {
        const show = i < limit && r.groundY > waterY;
        if (show !== r.shown) {
          r.mesh.setVisible(show);
          r.shown = show;
        }
        if (r.swayT > 0) {
          r.swayT = Math.max(0, r.swayT - dt);
          const k = r.swayT / SWAY_SEC;
          r.mesh.setRotation(Math.sin((SWAY_SEC - r.swayT) * SWAY_HZ * Math.PI * 2 + i) * SWAY_AMPLITUDE * k);
        }
      });
    },
    destroy() {
      for (const r of reeds) r.mesh.destroy();
    },
  };
}
