import type { Button, DeviceId, DevicePress } from '../app/flowTypes';
import type { GamepadLike } from '../contracts/input';
import {
  KEYBOARD_MAP, MENU_ALIASES, MENU_PRESS_THRESHOLD, PAD_MAP, SOLO_ALIASES, STICK_DEADZONE,
  type KeyboardDeviceId, type KeyboardLayout,
} from '../config/controls';
import { clamp01 } from '../shared/math';

export interface MoveVector { readonly moveX: number; readonly moveZ: number }
export interface SoloConfig { readonly device: DeviceId | null; readonly withActions: boolean }
export type Direction = 'up' | 'down' | 'left' | 'right';

export const DIRECTIONS: readonly Direction[] = ['up', 'down', 'left', 'right'];
export const KEYBOARD_DEVICES: readonly KeyboardDeviceId[] = ['kb1', 'kb2', 'kb3', 'kb4'];
export const PAD_DEVICES: readonly DeviceId[] = ['pad0', 'pad1', 'pad2', 'pad3'];
const KEY_BUTTONS: readonly (Direction | 'dash' | 'burst')[] = ['up', 'down', 'left', 'right', 'dash', 'burst'];

const ZERO_MOVE: MoveVector = { moveX: 0, moveZ: 0 };

const without = (codes: readonly string[], drop: readonly string[]): readonly string[] =>
  codes.filter((c) => !drop.includes(c));

/** メニュー (と kb1 だけの試合) では、テンキーの Enter は kb4 の爆ぜ (= 戻る) ではなく決定として扱う。kb4 の席はこの間いない。 */
const MENU_NUMPAD_CONFIRM: readonly string[] = ['NumpadEnter'];
const isMenuSolo = (solo: SoloConfig): boolean => solo.device === 'kb1' && solo.withActions;

/** ソロ別名を反映した、そのキーボードデバイスの実効レイアウト (A-5-2)。 */
export function effectiveLayout(device: KeyboardDeviceId, solo: SoloConfig): KeyboardLayout {
  const base = KEYBOARD_MAP[device];
  if (solo.device === null) return base;
  let layout: KeyboardLayout = base;
  if (device === 'kb4' && solo.device !== 'kb4') {
    layout = { ...layout, up: [], down: [], left: [], right: [] };
  }
  if (device === 'kb4' && isMenuSolo(solo)) {
    layout = { ...layout, burst: without(layout.burst, MENU_NUMPAD_CONFIRM) };
  }
  if (device === 'kb3' && solo.withActions && solo.device !== 'kb3') {
    layout = { ...layout, left: without(layout.left, SOLO_ALIASES.dash), down: without(layout.down, SOLO_ALIASES.burst) };
  }
  if (device === solo.device) {
    layout = {
      ...layout,
      up: [...layout.up, ...SOLO_ALIASES.up], down: [...layout.down, ...SOLO_ALIASES.down],
      left: [...layout.left, ...SOLO_ALIASES.left], right: [...layout.right, ...SOLO_ALIASES.right],
      dash: solo.withActions && device !== 'kb3' ? [...layout.dash, ...SOLO_ALIASES.dash] : layout.dash,
      burst: solo.withActions && device !== 'kb3' ? [...layout.burst, ...SOLO_ALIASES.burst] : layout.burst,
    };
  }
  return layout;
}

/** キーが押された瞬間に出す押下の一覧 (メニュー別名を含む)。Shift は何も出さない。 */
export function keyTargets(code: string, solo: SoloConfig): readonly DevicePress[] {
  const out: DevicePress[] = [];
  for (const device of KEYBOARD_DEVICES) {
    const layout = effectiveLayout(device, solo);
    for (const button of KEY_BUTTONS) {
      if (layout[button].includes(code)) out.push({ device, button });
    }
  }
  if ((MENU_ALIASES.confirm as readonly string[]).includes(code) || (isMenuSolo(solo) && MENU_NUMPAD_CONFIRM.includes(code))) out.push({ device: 'kb1', button: 'confirm' });
  if ((MENU_ALIASES.pause as readonly string[]).includes(code)) out.push({ device: 'kb1', button: 'pause' });
  return out;
}

export function isDirection(button: Button): button is Direction {
  return button === 'up' || button === 'down' || button === 'left' || button === 'right';
}

export function isKeyHeld(codes: readonly string[], held: ReadonlySet<string>): boolean {
  return codes.some((c) => held.has(c));
}

/** 4方向の保持状態を長さ1以下のベクトルにする (斜めは正規化)。 */
export function dirsToMove(dirs: Readonly<Record<Direction, boolean>>): MoveVector {
  const x = (dirs.right ? 1 : 0) - (dirs.left ? 1 : 0);
  const z = (dirs.down ? 1 : 0) - (dirs.up ? 1 : 0);
  if (x === 0 && z === 0) return ZERO_MOVE;
  const len = Math.hypot(x, z);
  return { moveX: x / len, moveZ: z / len };
}

export function keysToMove(layout: KeyboardLayout, held: ReadonlySet<string>): MoveVector {
  return dirsToMove({
    up: isKeyHeld(layout.up, held), down: isKeyHeld(layout.down, held),
    left: isKeyHeld(layout.left, held), right: isKeyHeld(layout.right, held),
  });
}

/** 円形デッドゾーン (内0.25) と再スケール (外0.95で最大)。 */
export function stickToMove(x: number, y: number): MoveVector {
  const sx = Number.isFinite(x) ? x : 0;
  const sy = Number.isFinite(y) ? y : 0;
  const mag = Math.hypot(sx, sy);
  if (mag <= STICK_DEADZONE.inner) return ZERO_MOVE;
  const scaled = clamp01((mag - STICK_DEADZONE.inner) / (STICK_DEADZONE.outer - STICK_DEADZONE.inner));
  return { moveX: (sx / mag) * scaled + 0, moveZ: (sy / mag) * scaled + 0 };
}

export interface PadReading {
  readonly input: { readonly moveX: number; readonly moveZ: number; readonly dash: boolean; readonly burst: boolean };
  readonly pause: boolean;
  readonly dirs: Readonly<Record<Direction, boolean>>;
}

const buttonDown = (pad: GamepadLike, index: number): boolean => {
  const b = pad.buttons[index];
  return b !== undefined && b !== null && (b.pressed || b.value >= 0.5);
};
const anyDown = (pad: GamepadLike, indices: readonly number[]): boolean => indices.some((i) => buttonDown(pad, i));
const axis = (pad: GamepadLike, i: number): number => {
  const v = pad.axes[i];
  return typeof v === 'number' && Number.isFinite(v) ? v : 0;
};

/** パッド1台の現在の状態 (スティック/十字キー、ボタン、メニュー用の方向)。 */
export function readPad(pad: GamepadLike): PadReading {
  const dpad: Record<Direction, boolean> = {
    up: buttonDown(pad, PAD_MAP.dpad.up), down: buttonDown(pad, PAD_MAP.dpad.down),
    left: buttonDown(pad, PAD_MAP.dpad.left), right: buttonDown(pad, PAD_MAP.dpad.right),
  };
  const ax = axis(pad, PAD_MAP.stickAxes[0]);
  const ay = axis(pad, PAD_MAP.stickAxes[1]);
  const anyDpad = dpad.up || dpad.down || dpad.left || dpad.right;
  const move = anyDpad ? dirsToMove(dpad) : stickToMove(ax, ay);
  const t = MENU_PRESS_THRESHOLD;
  return {
    input: { moveX: move.moveX, moveZ: move.moveZ, dash: anyDown(pad, PAD_MAP.dash), burst: anyDown(pad, PAD_MAP.burst) },
    pause: anyDown(pad, PAD_MAP.pause),
    dirs: { up: dpad.up || ay < -t, down: dpad.down || ay > t, left: dpad.left || ax < -t, right: dpad.right || ax > t },
  };
}
