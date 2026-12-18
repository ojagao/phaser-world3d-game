// バー (形を持ってよい例外): 火力 (炎の色。25 未満で赤く点滅)、灯気 (3 区切り。段が上がると区切りが光る)、音量 (細い線と塗り)。
// 枠で囲まず、細い線と塗りだけ。
//   const flame = makeFlameBar(scene, root, x, y, 200);   // (x, y) は左上。炎のアイコンが左に付く (幅 w に含む)
//   flame.set(model.flame01 * 100, model.realTime);       // 毎フレーム呼んでよい。変化があったときだけ描き直す
//   const charge = makeChargeBar(scene, root, x, y + 22, 200);
//   charge.set(player.charge, model.realTime);            // 100 で満タン (区切りが脈打つ。「奥義」の印は呼び出し側で出す)
//   const vol = makeVolumeBar(scene, root, x, centerY, 300); vol.set(0.6);   // 音量。(x, y) は左端の縦中央
import type Phaser from 'phaser';
import { COLOR } from '../theme';
import { chargeBarModel, flameBarModel } from './meterMath';
import { UI_TEX } from './textureKeys';

export interface Meter {
  readonly root: Phaser.GameObjects.Container;
  /** value: 火力は 0〜100、灯気は 0〜100。 */
  set(value: number, realTime: number): void;
  /** 満タンか (灯気) / 風前の灯か (火力)。 */
  readonly flag: () => boolean;
}

const ICON = 24;
const TRACK = 0x101a33;
const RIM = 0xf4ead8;

export function makeFlameBar(scene: Phaser.Scene, parent: Phaser.GameObjects.Container, x: number, y: number, w: number, h = 14): Meter {
  const root = scene.add.container(x, y);
  const g = scene.add.graphics();
  const icon = scene.add.image(ICON / 2, h / 2, UI_TEX.flame).setDisplaySize(ICON * 0.8, ICON).setTint(COLOR.flame);
  root.add([g, icon]);
  parent.add(root);
  const left = ICON + 4;
  const barW = w - left;
  let key = '';
  let low = false;
  return {
    root,
    flag: () => low,
    set(value: number, realTime: number): void {
      const m = flameBarModel(value);
      low = m.low;
      const flash = m.low && Math.floor(realTime * 4) % 2 === 0;
      const q = Math.round(m.ratio * 100);
      const next = `${q}|${m.low ? (flash ? 1 : 2) : 0}`;
      if (next === key) return;
      key = next;
      const color = m.low ? (flash ? COLOR.danger : 0x8a1f16) : COLOR.flame;
      icon.setTint(color);
      g.clear();
      g.fillStyle(TRACK, 0.92).fillRoundedRect(left, 0, barW, h, h / 2);
      if (q > 0) {
        g.fillStyle(color, 1).fillRoundedRect(left, 0, Math.max(h, (barW * q) / 100), h, h / 2);
        g.fillStyle(0xffffff, 0.25).fillRoundedRect(left + 3, 2, Math.max(h - 6, (barW * q) / 100 - 6), 3, 1.5);
      }
      g.lineStyle(1.5, RIM, 0.55).strokeRoundedRect(left, 0, barW, h, h / 2);
    },
  };
}

const SEG_GAP = 5;

export function makeChargeBar(scene: Phaser.Scene, parent: Phaser.GameObjects.Container, x: number, y: number, w: number, h = 12): Meter {
  const root = scene.add.container(x, y);
  const g = scene.add.graphics();
  const icon = scene.add.image(ICON / 2, h / 2, UI_TEX.ember).setDisplaySize(ICON, ICON).setTint(COLOR.kin);
  root.add([g, icon]);
  parent.add(root);
  const left = ICON + 4;
  const segW = (w - left - SEG_GAP * 2) / 3;
  let key = '';
  let full = false;
  return {
    root,
    flag: () => full,
    set(value: number, realTime: number): void {
      const m = chargeBarModel(value);
      full = m.full;
      const pulse = m.full ? Math.floor(realTime * 3) % 2 : 0;
      const next = `${m.fills.map((f) => Math.round(f * 50)).join(',')}|${m.level}|${pulse}`;
      if (next === key) return;
      key = next;
      g.clear();
      for (let i = 0; i < 3; i++) {
        const sx = left + i * (segW + SEG_GAP);
        const lit = m.lit[i] === true;
        g.fillStyle(TRACK, 0.92).fillRoundedRect(sx, 0, segW, h, 4);
        const f = m.fills[i] ?? 0;
        if (f > 0) g.fillStyle(lit ? (pulse === 1 ? 0xfff0c0 : COLOR.kin) : 0xb99245, 1).fillRoundedRect(sx, 0, Math.max(6, segW * f), h, 4);
        g.lineStyle(lit ? 2 : 1.5, lit ? 0xfff0c0 : RIM, lit ? 0.95 : 0.45).strokeRoundedRect(sx, 0, segW, h, 4);
      }
      icon.setAlpha(m.level >= 1 ? 1 : 0.6);
    },
  };
}

export interface VolumeBar {
  readonly root: Phaser.GameObjects.Container;
  set(ratio01: number): void;
}

const VOL_H = 6;

/** 音量などの細いバー。目盛りは 10 等分の短い縦線 (線なので罫ではなく目盛り)。 */
export function makeVolumeBar(scene: Phaser.Scene, parent: Phaser.GameObjects.Container, x: number, y: number, w: number): VolumeBar {
  const root = scene.add.container(x, y);
  const g = scene.add.graphics();
  root.add(g);
  parent.add(root);
  let key = -1;
  return {
    root,
    set(ratio: number): void {
      const q = Math.round(Math.min(1, Math.max(0, ratio)) * 100);
      if (q === key) return;
      key = q;
      g.clear();
      g.fillStyle(TRACK, 0.9).fillRoundedRect(0, -VOL_H / 2, w, VOL_H, VOL_H / 2);
      if (q > 0) g.fillStyle(COLOR.kin, 1).fillRoundedRect(0, -VOL_H / 2, Math.max(VOL_H, (w * q) / 100), VOL_H, VOL_H / 2);
      g.lineStyle(1.5, RIM, 0.45).strokeRoundedRect(0, -VOL_H / 2, w, VOL_H, VOL_H / 2);
      g.fillStyle(COLOR.text, 1).fillCircle((w * q) / 100, 0, 7);
    },
  };
}
