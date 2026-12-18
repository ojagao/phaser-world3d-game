import type { DeviceId, DevicePress } from '../app/flowTypes';
import type { GamepadLike, InputHub, InputSources } from '../contracts/input';
import { MENU_POINTER_EVENT, type MenuPointerPress } from '../contracts/ui';
import type { PlayerInput } from '../sim/types';
import { createKeyboard } from './keyboard';
import { IDLE_PADS, updatePads, type PadSnapshot } from './gamepad';
import { DIRECTIONS, PAD_DEVICES } from './mapping';
import { IDLE_REPEAT, stepRepeat, type RepeatState } from './repeat';
import { createRumble } from './rumble';

const ALL_DEVICES: readonly DeviceId[] = ['kb1', 'kb2', 'kb3', 'kb4', ...PAD_DEVICES];
const IDLE_INPUT: PlayerInput = { moveX: 0, moveZ: 0, dash: false, burst: false };

const MENU_BUTTONS: ReadonlySet<string> = new Set(['up', 'down', 'left', 'right', 'confirm', 'cancel']);
function isMenuPress(p: unknown): p is MenuPointerPress {
  if (typeof p !== 'object' || p === null) return false;
  const { device, button, pointer } = p as Record<string, unknown>;
  return pointer === true && typeof device === 'string' && ALL_DEVICES.includes(device as DeviceId) && typeof button === 'string' && MENU_BUTTONS.has(button);
}

export function createInputHub(sources: InputSources): InputHub {
  let presses: DevicePress[] = [];
  let lost: DeviceId[] = [];
  let pads: readonly PadSnapshot[] = IDLE_PADS;
  let repeats = new Map<string, RepeatState>();

  const keyboard = createKeyboard(sources.target, (p) => { presses.push(p); });
  // マウスの操作は ui が押下に直して送ってくる。キーやパッドの押下と同じ列に並べる
  const onMenuPointer = ((e: CustomEvent<MenuPointerPress>): void => { if (isMenuPress(e.detail)) presses.push(e.detail); }) as EventListener;
  sources.target.addEventListener(MENU_POINTER_EVENT, onMenuPointer);
  const rumble = createRumble(() => sources.getGamepads());
  const padOf = (device: DeviceId): PadSnapshot | null => {
    const i = PAD_DEVICES.indexOf(device);
    return i < 0 ? null : (pads[i] ?? null);
  };

  const stepDirections = (nowMs: number): void => {
    const fired = keyboard.takeDirectionFires();
    const next = new Map<string, RepeatState>();
    for (const device of ALL_DEVICES) {
      const pad = padOf(device);
      for (const dir of DIRECTIONS) {
        const key = `${device}:${dir}`;
        const held = pad ? pad.dirs[dir] : keyboard.isDirectionHeld(device, dir);
        const step = stepRepeat(repeats.get(key) ?? IDLE_REPEAT, held, nowMs, fired.has(key));
        if (step.fire) presses.push({ device, button: dir });
        if (step.state.held) next.set(key, step.state);
      }
    }
    repeats = next;
  };

  return {
    update(nowMs) {
      const result = updatePads(pads, sources.getGamepads() as readonly (GamepadLike | null)[]);
      pads = result.pads;
      presses.push(...result.presses);
      lost.push(...result.lost);
      stepDirections(nowMs);
    },
    read(device) {
      const pad = padOf(device);
      if (pad) return pad.input;
      return keyboard.read(device) ?? IDLE_INPUT;
    },
    drainPresses() {
      const out = presses;
      presses = [];
      return out;
    },
    drainLostDevices() {
      const out = lost;
      lost = [];
      return out;
    },
    isConnected(device) {
      const pad = padOf(device);
      return pad ? pad.connected : true;
    },
    setSoloKeyboard(device, withActions) { keyboard.setSolo({ device, withActions }); },
    rumble: rumble.rumble,
    setRumbleEnabled: rumble.setEnabled,
    dispose() { keyboard.dispose(); sources.target.removeEventListener(MENU_POINTER_EVENT, onMenuPointer); },
  };
}

/** ゲームパッドの読み取りを包む。権限ポリシーで禁止された環境 (SecurityError) では例外を握りつぶして空にする。 */
export function safeGamepads(read: () => ArrayLike<GamepadLike | null>): readonly (GamepadLike | null)[] {
  try {
    return Array.from(read());
  } catch {
    return [];
  }
}

/** window と navigator.getGamepads を包む。 */
export function browserInputSources(): InputSources {
  return {
    target: window,
    getGamepads: () => (typeof navigator.getGamepads === 'function' ? safeGamepads(() => navigator.getGamepads() as ArrayLike<GamepadLike | null>) : []),
  };
}
