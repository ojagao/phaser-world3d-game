import type { DeviceId, DevicePress } from '../app/flowTypes';
import type { InputSources } from '../contracts/input';
import type { PlayerInput } from '../sim/types';
import { PREVENT_DEFAULT_CODES } from '../config/controls';
import {
  effectiveLayout, isDirection, isKeyHeld, keysToMove, keyTargets, KEYBOARD_DEVICES, type Direction, type SoloConfig,
} from './mapping';

export interface Keyboard {
  read(device: DeviceId): PlayerInput | null;
  isDirectionHeld(device: DeviceId, dir: Direction): boolean;
  /** 前回の呼び出し以降に keydown で出した方向の押下 ("device:dir")。連続送りの初回を二重に出さないために使う */
  takeDirectionFires(): ReadonlySet<string>;
  setSolo(solo: SoloConfig): void;
  dispose(): void;
}

const PREVENT = new Set(PREVENT_DEFAULT_CODES);
const keyboardIndex = (device: DeviceId): number => KEYBOARD_DEVICES.findIndex((d) => d === device);

interface KeyEventLike {
  readonly code: string; readonly repeat?: boolean; readonly metaKey?: boolean; readonly ctrlKey?: boolean; readonly altKey?: boolean; readonly timeStamp?: number;
  preventDefault(): void;
}

export function createKeyboard(
  target: InputSources['target'],
  emit: (press: DevicePress) => void,
): Keyboard {
  const held = new Set<string>();
  let solo: SoloConfig = { device: null, withActions: false };
  let dirFires = new Set<string>();

  const layoutOf = (device: DeviceId) => {
    const i = keyboardIndex(device);
    return i < 0 ? null : effectiveLayout(KEYBOARD_DEVICES[i]!, solo);
  };

  // Meta (Cmd) を短く押しただけなら移動中の入力を止めない。長く押したときだけ全解除する (macOS は Meta 中の他キーの keyup が届かない)
  const META_LONG_MS = 400;
  let metaDownAt: number | null = null;
  const isMeta = (code: string): boolean => code === 'MetaLeft' || code === 'MetaRight';
  const stampOf = (e: KeyEventLike): number => e.timeStamp ?? performance.now();

  const onKeyDown = (e: KeyEventLike): void => {
    if (isMeta(e.code)) {
      if (metaDownAt === null) metaDownAt = stampOf(e);
      return;
    }
    // Cmd との組み合わせはブラウザや OS のショートカット。止めず、ゲームの入力にもしない
    if (e.metaKey === true) return;
    const modified = e.ctrlKey === true || e.altKey === true;
    // Ctrl / Alt つきは、ゲームのキー (操作キーとメニューの別名) のときだけ入力として受ける。preventDefault はしない
    if (modified && keyTargets(e.code, solo).length === 0) return;
    if (!modified && PREVENT.has(e.code)) e.preventDefault();
    if (e.repeat) return;
    held.add(e.code);   // 取りこぼした keyup の後でも、新しい押下として扱う
    for (const press of keyTargets(e.code, solo)) {
      emit(press);
      if (isDirection(press.button)) dirFires.add(`${press.device}:${press.button}`);
    }
  };
  const onKeyUp = (e: KeyEventLike): void => {
    if (isMeta(e.code)) {
      const downAt = metaDownAt;
      metaDownAt = null;
      if (downAt !== null && stampOf(e) - downAt >= META_LONG_MS) held.clear();
      return;
    }
    if (PREVENT.has(e.code)) e.preventDefault();
    held.delete(e.code);
  };
  const onBlur = (): void => { held.clear(); metaDownAt = null; };

  const down = onKeyDown as unknown as EventListener;
  const up = onKeyUp as unknown as EventListener;
  const blur = onBlur as unknown as EventListener;
  target.addEventListener('keydown', down);
  target.addEventListener('keyup', up);
  target.addEventListener('blur', blur);

  return {
    read(device) {
      const layout = layoutOf(device);
      if (!layout) return null;
      const m = keysToMove(layout, held);
      return { moveX: m.moveX, moveZ: m.moveZ, dash: isKeyHeld(layout.dash, held), burst: isKeyHeld(layout.burst, held) };
    },
    isDirectionHeld(device, dir) {
      const layout = layoutOf(device);
      return layout !== null && isKeyHeld(layout[dir], held);
    },
    takeDirectionFires() {
      const out = dirFires;
      dirFires = new Set();
      return out;
    },
    setSolo(next) { solo = next; },
    dispose() {
      target.removeEventListener('keydown', down);
      target.removeEventListener('keyup', up);
      target.removeEventListener('blur', blur);
      held.clear();
    },
  };
}
