// 流し灯籠 (C-7)。プール (最大 72 個。台帳の添字 % 72 で割り当てる)。ライトは新しい 24 個だけ。
import type Phaser from 'phaser';
import { FRAME, TEX } from '../../config/assets';
import { LIGHTS, PLAYER_COLORS } from '../../config/palette';
import type { PlayerId } from '../../sim/types';
import { lanternBob, lanternPlacement, lanternSlots, LANTERN_FLOW_SEC, type LanternSlot } from './lanternLayout';

type World = Phaser.GameObjects.World3D;
type Mesh = Phaser.GameObjects.Mesh3D;
type Light = Phaser.GameObjects.Light3D;

export interface Lanterns {
  /** ledger の長さが増えたら増えた分を岸から流し、減ったら全部を回収して並べ直す (流れ出しなし)。 */
  update(ledger: readonly PlayerId[], waterY: number, realTime: number, dt: number): void;
  /** ライトを付けるか (画質「低」とタイルドライト非対応では付けない)。 */
  setLights(enabled: boolean): void;
  destroy(): void;
}

interface Entry {
  readonly root: Mesh;
  readonly body: Mesh;
  ledgerIndex: number;
  owner: number;
  age: number;
}

const BASE_TINT = 0x1a1410;
const BODY_GLOW = 0.8;
const CAP_SCALE = 0.83;
/** 台帳の番号から 0〜π/2 の向きを決める (黄金比で散らす)。向きが揃うと立方体の並びに見える。 */
export const lanternYaw = (ledgerIndex: number): number => ((ledgerIndex * 0.618034) % 1) * (Math.PI / 2);
const { maxMeshes, count: maxLights } = LIGHTS.lantern;

function createEntry(world: World): Entry {
  // 縦長の火袋 (台 0.06 の上、笠 0.06 の下)、台、少し小さい暗い笠
  const body = world.addBox(0, 0.33, 0, 0.36, 0.5, 0.36, TEX.atlas, FRAME.washi).setLighting(false).setGlow(BODY_GLOW).setCastShadow(false);
  const base = world.addBox(0, 0.03, 0, 0.6, 0.06, 0.6, TEX.atlas, FRAME.white).setTint(BASE_TINT).setCastShadow(false);
  const cap = world.addBox(0, 0.61, 0, 0.6, 0.06, 0.6, TEX.atlas, FRAME.white).setScale(CAP_SCALE, CAP_SCALE, CAP_SCALE).setTint(BASE_TINT).setCastShadow(false);
  const root = world.addContainer(0, 0, 0, [body, base, cap]).setVisible(false);
  return { root, body, ledgerIndex: -1, owner: -1, age: Infinity };
}

export function createLanterns(world: World): Lanterns {
  const pool: (Entry | undefined)[] = [];
  const lights: (Light | undefined)[] = [];
  let prevLength = -1;
  let lightsOn = true;

  function entryFor(index: number): Entry {
    const slot = index % maxMeshes;
    const e = pool[slot] ?? createEntry(world);
    pool[slot] = e;
    return e;
  }

  function lightFor(index: number): Light {
    const slot = index % maxLights;
    const l = lights[slot] ?? world.addLight(0, 0, 0, LIGHTS.lantern.radius, 0xffffff, LIGHTS.lantern.intensity);
    lights[slot] = l;
    return l;
  }

  function assign(e: Entry, slot: LanternSlot, isNew: boolean): void {
    if (e.ledgerIndex !== slot.ledgerIndex) {
      e.ledgerIndex = slot.ledgerIndex;
      e.age = isNew ? 0 : Infinity;
      e.root.setRotation(0, lanternYaw(slot.ledgerIndex), 0).setVisible(true);
    }
    if (e.owner !== slot.owner) {
      e.owner = slot.owner;
      e.body.setTint(PLAYER_COLORS[slot.owner] ?? 0xffffff);
    }
  }

  function place(e: Entry, slot: LanternSlot, waterY: number, time: number, dt: number): void {
    e.age = e.age + dt;
    const p = lanternPlacement(slot, time, e.age);
    e.root.setPosition(p.x, waterY + lanternBob(slot, time), p.z);
    if (!slot.lit || !lightsOn) return;
    lightFor(slot.ledgerIndex)
      .setColor(PLAYER_COLORS[slot.owner] ?? 0xffffff)
      .setPosition(p.x, waterY + LIGHTS.lantern.heightAboveWater, p.z)
      .setVisible(true);
  }

  function hideUnused(first: number, last: number): void {
    for (const e of pool) {
      if (e !== undefined && e.ledgerIndex >= 0 && (e.ledgerIndex < first || e.ledgerIndex > last)) {
        e.root.setVisible(false);
        e.ledgerIndex = -1;
      }
    }
    for (const l of lights) l?.setVisible(false);
  }

  return {
    update(ledger, waterY, realTime, dt) {
      const n = ledger.length;
      const previous = prevLength < 0 ? n : prevLength;
      prevLength = n;
      const slots = lanternSlots(ledger, maxMeshes, maxLights);
      hideUnused(slots[0]?.ledgerIndex ?? 0, (slots[slots.length - 1]?.ledgerIndex ?? -1));
      // 灯籠が増えた分だけ流す。縮んだ (previous > n) ときは全部が流れ済みの扱いで並べ直す
      for (const slot of slots) {
        const e = entryFor(slot.ledgerIndex);
        assign(e, slot, slot.ledgerIndex >= previous);
        place(e, slot, waterY, realTime, dt);
      }
    },
    setLights(enabled) {
      lightsOn = enabled;
      if (!enabled) for (const l of lights) l?.setVisible(false);
    },
    destroy() {
      for (const e of pool) e?.root.destroy();
      for (const l of lights) if (l !== undefined) world.removeLight(l);
      pool.length = 0;
      lights.length = 0;
    },
  };
}
