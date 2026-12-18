// actors の内部で共有する部品の束と、一定間隔の発生の持ち越し。
import type { AuraPool } from './aura';
import type { Decals } from './decals';
import { advanceCadence } from './fxRouter';
import type { FlashPool } from './flashes';
import type { GhostModel } from './ghostModel';
import type { EmberPool } from './embers';
import type { ItemPool } from './items';
import type { MeteorPool } from './meteors';
import type { Emitters } from './particles';
import type { Animator } from './playerAnim';
import type { PlayerModel } from './playerModel';
import type { RingPool } from './rings';
import type { WaterRings } from './waterRings';
import type { World } from './worldTypes';

export interface ActorsCtx {
  readonly world: World;
  readonly models: readonly PlayerModel[];
  readonly ghosts: GhostModel;
  readonly items: ItemPool;
  readonly embers: EmberPool;
  readonly aura: AuraPool;
  readonly meteors: MeteorPool;
  readonly rings: RingPool;
  readonly waterRings: WaterRings;
  readonly flashes: FlashPool;
  readonly decals: Decals;
  readonly emitters: Emitters;
  readonly animator: Animator;
  readonly cadence: Map<string, number>;
}

/** key の間隔タイマーを dt 進め、発火する回数を返す。 */
export function tickCadence(ctx: ActorsCtx, key: string, dt: number, interval: number): number {
  const r = advanceCadence(ctx.cadence.get(key) ?? 0, dt, interval);
  ctx.cadence.set(key, r.acc);
  return r.fires;
}
