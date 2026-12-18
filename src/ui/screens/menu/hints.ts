// メニュー画面の操作の案内 (下端、キーキャップ + 短い語)。どの画面も同じキーは同じ並びで出す。
import { UI_TEXT } from '../../../config/text';
import type { HintItem } from '../../widgets';

const H = UI_TEXT.menu.hint;

export const HINT_CONFIRM: HintItem = { keys: ['Enter', { pad: 'A' }], label: H.confirm };
export const HINT_BACK: HintItem = { keys: ['Esc', { pad: 'B' }], label: H.back };
export const HINT_UP_DOWN: HintItem = { keys: ['↑', '↓'], label: H.pick };
export const HINT_LEFT_RIGHT: HintItem = { keys: ['←', '→'], label: H.pick };
export const HINT_START: HintItem = { keys: ['Enter', { pad: 'A' }], label: H.start };
export const HINT_ALL_ARROWS: HintItem = { keys: ['↑', '↓', '←', '→'], label: H.pick };
export const HINT_NEXT: HintItem = { keys: ['Enter', { pad: 'A' }], label: H.next };
export const HINT_FLIP: HintItem = { keys: ['←', '→'], label: H.flip };
