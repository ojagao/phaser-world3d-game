import type { PlayerInput } from '../sim/types';
import type { DeviceId, DevicePress } from '../app/flowTypes';

export interface GamepadLike {
  readonly index: number; readonly connected: boolean;
  readonly axes: readonly number[];
  readonly buttons: readonly { readonly pressed: boolean; readonly value: number }[];
  readonly vibrationActuator?: { playEffect(type: string, params: Record<string, number>): Promise<unknown> } | null;
}
export interface InputSources {
  readonly target: { addEventListener: Window['addEventListener']; removeEventListener: Window['removeEventListener'] };
  readonly getGamepads: () => readonly (GamepadLike | null)[];
}
export interface InputHub {
  update(nowMs: number): void;                    // パッドを読み、押下の瞬間とメニューの連続送りを確定する
  read(device: DeviceId): PlayerInput;            // 現在の保持状態 (押下のラッチは app-logic が drainPresses から作る。E-3)
  drainPresses(): readonly DevicePress[];         // 前回の drain 以降の押下
  drainLostDevices(): readonly DeviceId[];        // 切断されたパッド
  isConnected(device: DeviceId): boolean;         // キーボードは常に true
  setSoloKeyboard(device: DeviceId | null, withActions: boolean): void;   // ソロ別名の割り当て先。矢印 = 移動。withActions が true なら KeyJ = ダッシュ、KeyK = 爆ぜ も (A-5-2)
  rumble(device: DeviceId, strong: number, weak: number, durationMs: number): void;
  setRumbleEnabled(on: boolean): void;
  dispose(): void;
}

