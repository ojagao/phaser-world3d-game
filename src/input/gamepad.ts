import type { DeviceId, DevicePress } from '../app/flowTypes';
import type { GamepadLike } from '../contracts/input';
import type { PlayerInput } from '../sim/types';
import { PAD_DEVICES, readPad, type Direction } from './mapping';

export interface PadSnapshot {
  readonly connected: boolean;
  readonly input: PlayerInput;
  readonly pause: boolean;
  readonly dirs: Readonly<Record<Direction, boolean>>;
}

const IDLE_INPUT: PlayerInput = { moveX: 0, moveZ: 0, dash: false, burst: false };
const NO_DIRS: Readonly<Record<Direction, boolean>> = { up: false, down: false, left: false, right: false };
export const IDLE_PAD: PadSnapshot = { connected: false, input: IDLE_INPUT, pause: false, dirs: NO_DIRS };
export const IDLE_PADS: readonly PadSnapshot[] = PAD_DEVICES.map(() => IDLE_PAD);

export interface PadUpdate {
  readonly pads: readonly PadSnapshot[];
  readonly presses: readonly DevicePress[];
  readonly lost: readonly DeviceId[];
}

function snapshotOf(pad: GamepadLike | undefined): PadSnapshot {
  if (!pad) return IDLE_PAD;
  const r = readPad(pad);
  return { connected: true, input: r.input, pause: r.pause, dirs: r.dirs };
}

/** getGamepads() の結果から次のスナップショットと、押した瞬間・切断を求める (前の状態は変えない)。 */
export function updatePads(prev: readonly PadSnapshot[], raw: readonly (GamepadLike | null)[]): PadUpdate {
  const presses: DevicePress[] = [];
  const lost: DeviceId[] = [];
  const pads = PAD_DEVICES.map((device, index) => {
    const live = raw.find((p): p is GamepadLike => p !== null && p !== undefined && p.index === index && p.connected);
    const next = snapshotOf(live);
    const before = prev[index] ?? IDLE_PAD;
    if (before.connected && !next.connected) lost.push(device);
    if (next.input.dash && !before.input.dash) presses.push({ device, button: 'dash' });
    if (next.input.burst && !before.input.burst) presses.push({ device, button: 'burst' });
    if (next.pause && !before.pause) presses.push({ device, button: 'pause' });
    return next;
  });
  return { pads, presses, lost };
}
