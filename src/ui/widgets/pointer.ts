// マウス操作の部品。項目にポインタを乗せると選択が移り、クリックで決定。
// ui は flow を直接は動かさない: ポインタの位置から「選択を動かす / 決定」の押下を作り、window のイベントとして入力 (InputHub) へ流す。
// 選択の動かし方の決まりは flow が 1 つだけ持つ (キー、パッド、マウスは同じ経路)。
//   const nav = makeNavPointer({ prev: 'up', next: 'down', device: () => pointerDevice(flow) });
//   makeHotspot(scene, root, { x, y, w, h }, { onOver: () => nav.hover(i), onClick: () => nav.click(i) });
//   nav.sync(model.flow.cursor);   // 毎フレーム、いまの選択を教える
import type Phaser from 'phaser';
import type { Button, DeviceId } from '../../app/flowTypes';
import { MENU_POINTER_EVENT, type MenuPointerPress } from '../../contracts/ui';
import { stepButtons } from './pointerMath';

export interface Rect { readonly x: number; readonly y: number; readonly w: number; readonly h: number }

/** 押下を 1 つ入力へ流す (window が無い環境では何もしない)。 */
export function sendMenuPress(device: DeviceId, button: Button): void {
  if (typeof window === 'undefined') return;
  const detail: MenuPointerPress = { device, button, pointer: true };
  window.dispatchEvent(new CustomEvent<MenuPointerPress>(MENU_POINTER_EVENT, { detail }));
}

export interface HotspotHandlers {
  readonly onOver?: () => void;
  /** localX / localY = 矩形の左上からの位置 (px)。 */
  readonly onClick?: (localX: number, localY: number) => void;
}

/** 見えない当たり判定の矩形。親が見えない間は反応しない。 */
export function makeHotspot(scene: Phaser.Scene, parent: Phaser.GameObjects.Container, rect: Rect, handlers: HotspotHandlers): Phaser.GameObjects.Zone {
  const zone = scene.add.zone(rect.x, rect.y, rect.w, rect.h).setOrigin(0, 0).setInteractive({ useHandCursor: true });
  parent.add(zone);
  if (handlers.onOver !== undefined) {
    const over = handlers.onOver;
    zone.on('pointerover', () => { over(); });
  }
  if (handlers.onClick !== undefined) {
    const click = handlers.onClick;
    zone.on('pointerdown', (pointer: Phaser.Input.Pointer, localX: number, localY: number) => { if (pointer.button === 0) click(localX, localY); });
  }
  return zone;
}

export interface NavPointerOptions {
  readonly prev: Button;
  readonly next: Button;
  readonly device: () => DeviceId;
  /** 決定のボタン。既定は confirm。 */
  readonly confirm?: Button;
  /** 押下の出し先 (試験用)。既定は sendMenuPress。 */
  readonly send?: (device: DeviceId, button: Button) => void;
}

/** 一列の項目の選択をマウスで動かす。選択の現在値は sync で受け、動かした直後は先取りして覚える (同じフレームの重なりを避ける)。 */
export interface NavPointer {
  hover(index: number): void;
  click(index: number): void;
  sync(cursor: number): void;
  /** いまの選択 (先取りを含む)。 */
  current(): number;
}

export function makeNavPointer(opts: NavPointerOptions): NavPointer {
  const send = opts.send ?? sendMenuPress;
  let cursor = 0;
  const move = (index: number): void => {
    const device = opts.device();
    for (const button of stepButtons(cursor, index, opts.prev, opts.next)) send(device, button);
    cursor = index;
  };
  return {
    hover: move,
    click(index: number): void {
      move(index);
      send(opts.device(), opts.confirm ?? 'confirm');
    },
    sync(next: number): void { cursor = next; },
    current: () => cursor,
  };
}
