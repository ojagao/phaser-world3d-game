import type { DeviceId } from '../app/flowTypes';
import type { GamepadLike } from '../contracts/input';
import { clamp01 } from '../shared/math';

export interface Rumble {
  rumble(device: DeviceId, strong: number, weak: number, durationMs: number): void;
  setEnabled(on: boolean): void;
}

const padIndex = (device: DeviceId): number => (device.startsWith('pad') ? Number(device.slice(3)) : -1);

/** 振動 (B-6)。無効設定、アクチュエータ無し、再生の失敗はすべて黙って何もしない。 */
export function createRumble(getPads: () => readonly (GamepadLike | null)[]): Rumble {
  let enabled = true;
  return {
    setEnabled(on) { enabled = on; },
    rumble(device, strong, weak, durationMs) {
      const index = padIndex(device);
      if (!enabled || index < 0) return;
      const pad = getPads().find((p) => p !== null && p.index === index && p.connected);
      const actuator = pad?.vibrationActuator;
      if (!actuator) return;
      try {
        const result = actuator.playEffect('dual-rumble', {
          duration: Math.max(0, durationMs), strongMagnitude: clamp01(strong), weakMagnitude: clamp01(weak),
        });
        Promise.resolve(result).catch(() => undefined);
      } catch {
        // 振動は演出なので、失敗しても試合を止めない
      }
    },
  };
}
