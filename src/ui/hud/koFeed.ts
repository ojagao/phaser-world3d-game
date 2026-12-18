// 右下の KO ログ (「1P → 3P」を 2 秒表示。自滅は「3P 自滅」)。右端に揃えた文字だけ (A-9-1、REV9 2-3)。
import type Phaser from 'phaser';
import type { HudModel } from '../../contracts/ui';
import { HUD_TEXT } from '../../config/text';
import { labelWithSlot } from '../format';
import { COLOR, playerColor } from '../theme';
import { makeNote, setAlphaIf, setShown, type LabelCell } from '../widgets';

const LINES = 4;
const LINE_H = 32;
const SHOW_SEC = 2;
const FADE_SEC = 0.4;
const RIGHT_PAD = 32;
const BOTTOM = 24;

export interface KoFeed { update(hud: HudModel): void }

export function createKoFeed(scene: Phaser.Scene, parent: Phaser.GameObjects.Container, viewW: number, viewH: number): KoFeed {
  const cells: LabelCell[] = Array.from({ length: LINES }, (_, i) =>
    makeNote(scene, parent, viewW - RIGHT_PAD, viewH - BOTTOM - (LINES - i) * LINE_H, '', { size: 22, bold: true, align: 'right', originX: 1, stroke: 4 }));

  return {
    update(hud: HudModel): void {
      const nameOf = (id: number): string => {
        const p = hud.players.find((q) => q.id === id);
        return p === undefined ? `${id + 1}P` : labelWithSlot(p.label, p.id);
      };
      const entries = hud.koFeed.filter((e) => e.age < SHOW_SEC).slice(-LINES);
      cells.forEach((cell, i) => {
        const e = entries[i - (LINES - entries.length)];
        setShown(cell.obj, e !== undefined);
        if (e === undefined) return;
        cell.set(e.by === null ? HUD_TEXT.koSelf(nameOf(e.victim)) : HUD_TEXT.koFeed(nameOf(e.by), nameOf(e.victim)));
        cell.setColor(e.by === null ? COLOR.dim : playerColor(e.by));
        setAlphaIf(cell.obj, Math.min(1, (SHOW_SEC - e.age) / FADE_SEC));
      });
    },
  };
}
