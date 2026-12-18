// 下中央: チュートリアルのヒントの 1 行と、人間が全員消灯したときのスキップの案内 (A-9-1、A-11、A-3-11)。枠も帯も敷かない。
// 読みやすさは下端の薄いグラデーションと文字の縁取りで確保する。スキップは 題 + 人ごとの (提灯の印、キーキャップ、長押しのバー)。
import type Phaser from 'phaser';
import type { HudModel } from '../../contracts/ui';
import { BOTTOM_BAND, bottomBandWidth } from '../format';
import { COLOR, FONT_SIZE, playerColor } from '../theme';
import {
  makeKeycaps, makeLanternIcon, makeNote, makeVolumeBar, setShown,
  type Keycaps, type LanternIcon, type VolumeBar,
} from '../widgets';
import { drawFadeBand } from './fadeBand';
import { skipKeySpecs } from './superKeys';

const HINT_H = BOTTOM_BAND.h;
const SKIP_H = 96;
const SLOT_W = 232;
const SHADE_ALPHA = 0.45;
const SHADE_H = 150;
const BAR_W = 112;
const KEY_H = 32;

interface SkipSlot {
  readonly root: Phaser.GameObjects.Container;
  readonly lantern: LanternIcon;
  readonly bar: VolumeBar;
  keys: Keycaps | null;
  keysKey: string;
}

/** 下中央に出している文字の寸法 (頭上タグが避ける矩形に使う)。スキップ案内が優先。カウントダウン中はラウンド名。無ければ null。 */
export function bottomBandOf(hud: HudModel, viewW: number): { readonly w: number; readonly h: number } | null {
  if (hud.skip !== null) return { w: skipBandWidth(hud, hud.skip.title, viewW), h: SKIP_H };
  const hint = hintOf(hud);
  if (hint !== null) return { w: bottomBandWidth(hint, FONT_SIZE.body, viewW), h: HINT_H };
  if (hud.countdown !== null) return { w: BOTTOM_BAND.countdownW, h: HINT_H };
  return null;
}

/** ヒントの文。人間が 0 人 (CPU の観戦) のときは出さない。 */
function hintOf(hud: HudModel): string | null {
  return hud.players.some((p) => !p.isBot) ? hud.hint : null;
}

function skipBandWidth(hud: HudModel, title: string, viewW: number): number {
  const humans = hud.players.filter((p) => !p.isBot).length;
  return Math.max(bottomBandWidth(title, FONT_SIZE.body, viewW), Math.min(viewW - 80, humans * SLOT_W + BOTTOM_BAND.pad));
}

export interface Hints { update(hud: HudModel): void }

export function createHints(scene: Phaser.Scene, parent: Phaser.GameObjects.Container, viewW: number, viewH: number): Hints {
  const shade = scene.add.graphics({ x: 0, y: viewH - SHADE_H });
  drawFadeBand(shade, 0, viewW, SHADE_H * 2, 0, SHADE_ALPHA);
  shade.setPosition(0, viewH - SHADE_H);
  parent.add(shade);
  const hint = makeNote(scene, parent, viewW / 2, viewH - BOTTOM_BAND.bottom - HINT_H / 2, '', { size: 22, bold: true, color: COLOR.text, align: 'center', originX: 0.5, originY: 0.5, maxWidth: viewW - 120, stroke: 4 });
  const skipTop = viewH - BOTTOM_BAND.bottom - SKIP_H;
  const skipTitle = makeNote(scene, parent, viewW / 2, skipTop + 14, '', { size: 22, bold: true, color: COLOR.shu, align: 'center', originX: 0.5, originY: 0.5, maxWidth: viewW - 120, stroke: 4 });
  const slots: SkipSlot[] = [0, 1, 2, 3].map(() => {
    const root = scene.add.container(0, 0);
    parent.add(root);
    return { root, lantern: makeLanternIcon(scene, root, 14, 18, { size: 30 }), bar: makeVolumeBar(scene, root, 0, 66, BAR_W), keys: null, keysKey: '' };
  });

  function setKeys(slot: SkipSlot, keys: string): void {
    if (keys === slot.keysKey) return;
    slot.keysKey = keys;
    slot.keys?.root.destroy();
    const specs = skipKeySpecs(keys);
    slot.keys = specs.length === 0 ? null : makeKeycaps(scene, slot.root, 40, 18, specs, { height: KEY_H, join: '+', gap: 24 });
  }

  return {
    update(hud: HudModel): void {
      const skip = hud.skip;
      const hintText = hintOf(hud);
      const showHint = skip === null && hintText !== null;
      setShown(shade, skip !== null || showHint);
      setShown(hint.obj, showHint);
      setShown(skipTitle.obj, skip !== null);
      if (skip !== null) skipTitle.set(skip.title);
      else if (showHint && hintText !== null) hint.set(hintText);
      const humans = skip === null ? [] : hud.players.filter((p) => !p.isBot);
      const left = (viewW - humans.length * SLOT_W) / 2 + 8;
      slots.forEach((s, i) => {
        const p = humans[i];
        setShown(s.root, p !== undefined);
        if (p === undefined || skip === null) return;
        s.root.setPosition(left + i * SLOT_W, skipTop + 34);
        s.lantern.setColor(playerColor(p.id));
        setKeys(s, skip.keys[p.id] ?? '');
        s.bar.set(skip.progress01[p.id] ?? 0);
      });
    },
  };
}
