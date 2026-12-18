// 入力の割り当て (A-5)。値の所有: input (0-3)
// キーは KeyboardEvent.code。Shift はどの操作にも使わない。

export interface KeyboardLayout {
  readonly up: readonly string[]; readonly down: readonly string[];
  readonly left: readonly string[]; readonly right: readonly string[];
  readonly dash: readonly string[]; readonly burst: readonly string[];
}

export type KeyboardDeviceId = 'kb1' | 'kb2' | 'kb3' | 'kb4';

export const KEYBOARD_MAP: Readonly<Record<KeyboardDeviceId, KeyboardLayout>> = {
  kb1: { up: ['KeyW'], left: ['KeyA'], down: ['KeyS'], right: ['KeyD'], dash: ['KeyQ', 'KeyC', 'Space'], burst: ['KeyE', 'KeyV'] },
  kb2: { up: ['KeyT'], left: ['KeyF'], down: ['KeyG'], right: ['KeyH'], dash: ['KeyR'], burst: ['KeyY'] },
  kb3: { up: ['KeyI'], left: ['KeyJ'], down: ['KeyK'], right: ['KeyL'], dash: ['KeyU'], burst: ['KeyO'] },
  kb4: { up: ['ArrowUp'], left: ['ArrowLeft'], down: ['ArrowDown'], right: ['ArrowRight'], dash: ['Period', 'Numpad0'], burst: ['Slash', 'NumpadEnter'] },
};

/** ソロ別名: 矢印 = 移動、KeyJ = ダッシュ、KeyK = 爆ぜ (A-5-2)。 */
export const SOLO_ALIASES = {
  up: ['ArrowUp'], down: ['ArrowDown'], left: ['ArrowLeft'], right: ['ArrowRight'],
  dash: ['KeyJ'], burst: ['KeyK'],
} as const;

/** メニュー用の別名 (常に kb1 として扱う)。 */
/** 常に kb1 の押下として扱う。Space は KEYBOARD_MAP.kb1.dash に入っている。Escape の『戻る』は flow が kb の pause をメニューで戻るとして扱う (F-6)。 */
export const MENU_ALIASES = { confirm: ['Enter'], pause: ['Escape', 'KeyP'] } as const;

/** Gamepad (標準マッピング)。ボタンは index。 */
export const PAD_MAP = {
  dash: [0, 5],
  burst: [1, 2, 4],
  pause: [9],
  dpad: { up: 12, down: 13, left: 14, right: 15 },
  /** 左スティックの軸 (x, y)。 */
  stickAxes: [0, 1],
  maxPads: 4,
} as const;

export const STICK_DEADZONE = {
  /** 内側のデッドゾーン。 */
  inner: 0.25,
  /** この値で最大 (円形に再スケール)。 */
  outer: 0.95,
} as const;

/** 方向の押下と見なすスティックの倒し量。 */
export const MENU_PRESS_THRESHOLD = 0.6;

export const MENU_REPEAT = { firstSec: 0.25, nextSec: 0.12 } as const;

/** preventDefault するキー (Space と矢印のスクロール、Slash の検索など)。 */
export const PREVENT_DEFAULT_CODES: readonly string[] = [
  ...new Set([
    ...Object.values(KEYBOARD_MAP).flatMap((l) => [...l.up, ...l.down, ...l.left, ...l.right, ...l.dash, ...l.burst]),
    'Enter', 'Escape', 'KeyP', 'Tab', 'F3',
  ]),
];

/** 表示用ラベル (ロビーの操作表、ヒント)。 */
export const CONTROL_LABELS = {
  kb1: { move: 'WASD', dash: 'Q', burst: 'E' },
  kb2: { move: 'TFGH', dash: 'R', burst: 'Y' },
  kb3: { move: 'IJKL', dash: 'U', burst: 'O' },
  kb4: { move: '矢印', dash: '. (ピリオド)', burst: '/ (スラッシュ)' },
  pad: { move: 'スティック', dash: 'A', burst: 'B' },
} as const;
