// ロビーの列に出す、デバイスごとのキー (キーキャップの文字)。config/controls の割り当てから作る (文字を二重に持たない)。
import { KEYBOARD_MAP, PAD_MAP, type KeyboardDeviceId } from '../../../config/controls';
import type { DeviceId } from '../../../app/flowTypes';
import { keyCodeLabel, padButtonLabel, type KeySpec } from '../../widgets';

export interface DeviceKeys {
  /** [上, 左, 下, 右]。パッドはスティックなので null。 */
  readonly move: readonly [string, string, string, string] | null;
  readonly dash: string;
  readonly burst: string;
  readonly pad: boolean;
}

const KB_ORDER: readonly KeyboardDeviceId[] = ['kb1', 'kb2', 'kb3', 'kb4'];
const first = (codes: readonly string[]): string => keyCodeLabel(codes[0] ?? '');

export function deviceKeys(device: DeviceId): DeviceKeys {
  if (device.startsWith('pad')) {
    return { move: null, dash: padButtonLabel(PAD_MAP.dash[0]), burst: padButtonLabel(PAD_MAP.burst[0]), pad: true };
  }
  const l = KEYBOARD_MAP[device as KeyboardDeviceId];
  return { move: [first(l.up), first(l.left), first(l.down), first(l.right)], dash: first(l.dash), burst: first(l.burst), pad: false };
}

/** 未参加の列に灰で出す、参加のキー (各キーボードのダッシュ + パッドの A)。 */
export function joinKeys(): readonly KeySpec[] {
  return [...KB_ORDER.map((d) => first(KEYBOARD_MAP[d].dash)), { pad: padButtonLabel(PAD_MAP.dash[0]) }];
}
