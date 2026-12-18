// 奥義 (ダッシュ + 爆ぜ) と、スキップ案内に出すキーキャップの文字 (純粋。phaser を import しない)。
import type { DeviceId } from '../../app/flowTypes';
import { CONTROL_LABELS } from '../../config/controls';
import { controlKey } from '../format';
import type { KeySpec } from '../widgets';

/** 「. (ピリオド)」のような読み仮名を落として、キーキャップに入る短い文字にする。 */
const shortKey = (label: string): string => label.replace(/\s*[(（].*?[)）]/g, '');

/** プレイヤー id の枠に割り当てた操作の [ダッシュ, 爆ぜ]。割り当てが無い (CPU など) なら null。 */
export function superKeysOf(bindings: readonly (DeviceId | null)[], id: number): readonly [KeySpec, KeySpec] | null {
  const device = bindings[id];
  if (device === undefined || device === null) return null;
  const labels = CONTROL_LABELS[controlKey(device)];
  if (device.startsWith('pad')) return [{ pad: shortKey(labels.dash) }, { pad: shortKey(labels.burst) }];
  return [shortKey(labels.dash), shortKey(labels.burst)];
}

/** hud.skip.keys の 1 人ぶん (「Q+E」) を 2 つのキーにする。パッドの文字 (A+B) もそのまま。 */
export function skipKeySpecs(keys: string): readonly string[] {
  if (keys === '') return [];
  const at = keys.indexOf('+', 1);
  return at < 0 ? [keys] : [keys.slice(0, at), keys.slice(at + 1)];
}
