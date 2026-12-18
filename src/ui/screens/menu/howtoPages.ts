// あそびかた 1〜3 枚目の図 (移動と攻撃 / 潮 / 灯気と奥義)。座標は画面の px。左 62% (島の見えない側) に収める。
import type Phaser from 'phaser';
import { PLAYER_COLORS } from '../../../config/palette';
import { UI_TEXT } from '../../../config/text';
import { COLOR } from '../../theme';
import { colX, makeChargeBar, makeIcon, makeItem, makeKeyCross, makeKeycaps, makeLanternIcon, makeWave, UI_TEX, type Meter, type Wave } from '../../widgets';
import { ART, arrow, bell, dashed, rings, tag, type G, type Parent } from './howtoArt';

const A = UI_TEXT.menu.howto.art;
export interface PageRuntime { update(realTime: number): void }

/** 1 枚目: 移動 (十字) / ダッシュ (体当たりで押し出す) / 爆ぜ (周りへ)。 */
export function buildMovePage(scene: Phaser.Scene, root: Parent): PageRuntime {
  const g = scene.add.graphics();
  root.add(g);
  makeKeyCross(scene, root, colX(0), 262, ['W', 'A', 'S', 'D'], { height: 40 });
  tag(scene, root, colX(0), 362, A.move);
  const dashX = 290;
  makeKeycaps(scene, root, dashX, 282, ['Q', { pad: 'A' }], { height: 40 });
  makeItem(scene, root, dashX + 104, 266, A.dash, { size: 28 });
  makeLanternIcon(scene, root, dashX + 20, 356, { size: 46, color: PLAYER_COLORS[0] });
  makeLanternIcon(scene, root, dashX + 150, 356, { size: 46, color: PLAYER_COLORS[1] });
  arrow(g, dashX + 48, 356, dashX + 118, 356);
  arrow(g, dashX + 180, 356, dashX + 250, 356, COLOR.shu);
  tag(scene, root, dashX, 392, A.pushed);
  const burstX = 620;
  makeKeycaps(scene, root, burstX, 282, ['E', { pad: 'B' }], { height: 40 });
  makeItem(scene, root, burstX + 104, 266, A.burst, { size: 28 });
  const cx = burstX + 90;
  rings(g, cx, 356, [34, 58], COLOR.shu);
  makeLanternIcon(scene, root, cx, 356, { size: 46, color: PLAYER_COLORS[0] });
  makeLanternIcon(scene, root, cx - 112, 356, { size: 38, color: PLAYER_COLORS[2] });
  makeLanternIcon(scene, root, cx + 112, 356, { size: 38, color: PLAYER_COLORS[3] });
  arrow(g, cx - 82, 356, cx - 136, 356, COLOR.shu, 2);
  arrow(g, cx + 82, 356, cx + 136, 356, COLOR.shu, 2);
  tag(scene, root, burstX, 392, A.blown);
  return { update: (): void => undefined };
}

/** 2 枚目: 島の断面。今の水位と次の水位、鐘。水に入った提灯は消灯する。 */
export function buildTidePage(scene: Phaser.Scene, root: Parent): PageRuntime {
  const g: G = scene.add.graphics();
  root.add(g);
  const left = colX(0);
  const base = 440;
  g.fillStyle(ART.sand, 1).fillTriangle(left, base, left + 80, 330, left + 410, base).fillTriangle(left + 80, 330, left + 330, 330, left + 410, base);
  g.fillStyle(ART.sandShade, 1).fillRect(left, base - 4, 410, 4);
  const now = 404;
  const next = 366;
  const wave: Wave = makeWave(scene, root, left - 12, now, 440, { color: ART.water, height: 28 });
  g.lineStyle(3, ART.water, 1).lineBetween(left - 12, now, left + 428, now);
  dashed(g, left - 12, left + 428, next, ART.next);
  arrow(g, left + 380, now - 6, left + 380, next + 6, ART.next);
  tag(scene, root, left + 450, now - 14, A.tideNow);
  tag(scene, root, left + 450, next - 14, A.tideNext);
  makeLanternIcon(scene, root, left + 205, 302, { size: 46, color: PLAYER_COLORS[0] });
  bell(g, left + 40, 292);
  tag(scene, root, left + 62, 282, A.bell);
  const rx = left + 640;
  makeLanternIcon(scene, root, rx, 320, { size: 46, color: PLAYER_COLORS[1] });
  arrow(g, rx, 350, rx, 396, COLOR.shu);
  const sea = makeWave(scene, root, rx - 60, 410, 120, { color: ART.water, height: 28 });
  makeLanternIcon(scene, root, rx, 430, { size: 40, color: PLAYER_COLORS[1], lit: false });
  tag(scene, root, rx + 76, 398, `${A.drown}`);
  return { update(t: number): void { wave.update(t); sea.update(t); } };
}

/** 3 枚目: 火種 → 灯気 (3 段) → ダッシュ + 爆ぜの同時押しで奥義。 */
export function buildChargePage(scene: Phaser.Scene, root: Parent): PageRuntime {
  const g: G = scene.add.graphics();
  root.add(g);
  const left = colX(0);
  makeIcon(scene, root, UI_TEX.ember, left + 18, 286, 28, 28, COLOR.gain);
  makeIcon(scene, root, UI_TEX.ember, left + 54, 306, 22, 22, COLOR.kin);
  makeIcon(scene, root, UI_TEX.ember, left + 40, 268, 22, 22, COLOR.kin);
  tag(scene, root, left, 330, A.ember);
  arrow(g, left + 100, 290, left + 200, 290);
  const bar: Meter = makeChargeBar(scene, root, left + 230, 282, 300, 16);
  tag(scene, root, left + 230, 310, `${A.charge}  ${A.tiers}`);
  makeKeycaps(scene, root, left, 424, ['Q', 'E'], { height: 40, join: '+' });
  arrow(g, left + 150, 424, left + 230, 424, COLOR.shu);
  const cx = left + 330;
  rings(g, cx, 424, [34, 60], COLOR.shu);
  makeLanternIcon(scene, root, cx, 424, { size: 50, color: PLAYER_COLORS[0] });
  makeItem(scene, root, left + 430, 408, A.superName, { size: 28, color: COLOR.shu });
  return { update(t: number): void { bar.set(100, t); } };
}
