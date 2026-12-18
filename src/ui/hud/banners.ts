// 中央の文字 (明朝の字だけ。地は敷かない。REV9 2-3): 「3 / 2 / 1 / はじめ!」は中央、「満ち潮!」「サドンデス」「◯P 消灯!」は潮の下。
// 戦っている場所を隠さないよう、読みやすさは濃紺の縁取りと影で確保する。カウントダウンは hud.countdown をそのまま写す。
import type Phaser from 'phaser';
import type { HudModel } from '../../contracts/ui';
import { HUD_TEXT } from '../../config/text';
import { COLOR } from '../theme';
import { blink, makeLabel, setAlphaIf, setShown } from '../widgets';

const COUNT_Y = 292;
const COUNT_SIZE = 72;
const BANNER_Y = 126;
const BANNER_SIZE = 56;
const POP_SEC = 0.18;
const TONE_COLOR = { info: COLOR.text, warn: COLOR.warn, danger: COLOR.danger, win: COLOR.win } as const;

export interface Banners { update(hud: HudModel, realTime: number): void }

export function createBanners(scene: Phaser.Scene, parent: Phaser.GameObjects.Container, viewW: number): Banners {
  const text = makeLabel(scene, parent, viewW / 2, COUNT_Y, '', { tier: 'title', size: COUNT_SIZE, align: 'center', originX: 0.5, originY: 0.5, stroke: 8 });
  let lastCount: number | null = null;
  let popStart = 0;

  return {
    update(hud: HudModel, realTime: number): void {
      const count = hud.countdown;
      const banner = hud.banner;
      const shown = count !== null || banner !== null;
      setShown(text.obj, shown);
      if (!shown) { lastCount = null; return; }
      let scale = 1;
      let y = COUNT_Y;
      let alpha = 1;
      if (count !== null) {
        if (count !== lastCount) { lastCount = count; popStart = realTime; }
        text.set(count === 0 ? HUD_TEXT.banner.go : String(count));
        text.setColor(count === 0 ? COLOR.shu : COLOR.text);
        scale = 1 + 0.6 * Math.max(0, 1 - (realTime - popStart) / (POP_SEC * 2));
      } else if (banner !== null) {
        lastCount = null;
        text.set(banner.text);
        text.setColor(TONE_COLOR[banner.tone]);
        scale = (BANNER_SIZE / COUNT_SIZE) * (1 + 0.35 * Math.max(0, 1 - banner.age / POP_SEC));
        y = BANNER_Y;
        alpha = banner.tone === 'warn' ? 0.7 + 0.3 * blink(realTime, 3) : 1;
      }
      const q = Math.round(scale * 50) / 50;
      if (text.obj.scaleX !== q) text.obj.setScale(q);
      if (text.obj.y !== y) text.obj.setY(y);
      setAlphaIf(text.obj, alpha);
    },
  };
}
