// 頭上タグ: ラベルと色の三角、消灯タイマーの円弧、風の印、吹き出し。画面外は縁の矢印 (A-9-1)。
import type Phaser from 'phaser';
import type { HeadTag, HudModel } from '../../contracts/ui';
import { avoidRects, clampBubble, clampTagToEdge, hudRects, labelWithSlot, type Rect } from '../format';
import { bottomBandOf } from './hints';
import { COLOR, MARGIN, teamColor } from '../theme';
import { makeLabel, setAlphaIf, setShown, type LabelCell } from '../widgets';

const ARC_R = 14;
const LABEL_SIZE = 22;
const GHOST_ALPHA = 0.7;
const LABEL_DY = -32;
const TEAM_LINE_H = 4;
const BUBBLE_ABOVE_LABEL = 22;
/** 吹き出しの上端の下限 (左右のパネルの下 = 16 + 78 * 2 + 8 + 余白)。 */
const BUBBLE_MIN_TOP = 190;
/** 吹き出しを体の下に回すときの、タグの位置から吹き出しの上端までの距離。 */
const BUBBLE_BELOW_BODY = 100;

interface Cell {
  readonly root: Phaser.GameObjects.Container;
  readonly arrow: Phaser.GameObjects.Graphics;
  readonly arc: Phaser.GameObjects.Graphics;
  readonly wind: Phaser.GameObjects.Graphics;
  readonly label: LabelCell;
  readonly teamLine: Phaser.GameObjects.Graphics;
  readonly bubble: LabelCell;
  arrowKey: string;
  arcKey: number;
  bubbleKey: string;
  teamKey: string;
}

function createCell(scene: Phaser.Scene, parent: Phaser.GameObjects.Container): Cell {
  const root = scene.add.container(0, 0);
  parent.add(root);
  const arrow = scene.add.graphics();
  const arc = scene.add.graphics();
  const wind = scene.add.graphics();
  const teamLine = scene.add.graphics();
  root.add([arrow, arc, wind, teamLine]);
  wind.lineStyle(3, COLOR.text, 1);
  wind.beginPath().moveTo(-9, -4).lineTo(5, -4).strokePath();
  wind.beginPath().moveTo(-9, 2).lineTo(9, 2).strokePath();
  wind.beginPath().moveTo(-9, 8).lineTo(2, 8).strokePath();
  const label = makeLabel(scene, root, 0, 0, '', { tier: 'note', size: LABEL_SIZE, bold: true, align: 'center', originX: 0.5, originY: 0.5, stroke: 4 });
  const bubble = makeLabel(scene, root, 0, 0, '', { tier: 'note', size: 22, bold: true, color: COLOR.text, align: 'center', originX: 0.5, originY: 1, maxWidth: 580, stroke: 5 });
  return { root, arrow, arc, wind, label, teamLine, bubble, arrowKey: '', arcKey: -1, bubbleKey: '', teamKey: '' };
}

function drawArrow(cell: Cell, color: number, ghost: boolean): void {
  const key = `${color}|${ghost ? 1 : 0}`;
  if (key === cell.arrowKey) return;
  cell.arrowKey = key;
  cell.arrow.clear().fillStyle(color, 1).lineStyle(3, COLOR.stroke, 1);
  if (ghost) cell.arrow.fillCircle(0, 0, 9).strokeCircle(0, 0, 9);
  else cell.arrow.fillTriangle(12, 0, -8, -11, -8, 11).strokeTriangle(12, 0, -8, -11, -8, 11);
}

function drawArc(cell: Cell, drown01: number, cx: number, cy: number): void {
  const q = Math.round(drown01 * 40);
  const key = q * 100000 + Math.round(cx) * 300 + Math.round(cy);
  if (key === cell.arcKey) return;
  cell.arcKey = key;
  cell.arc.clear();
  if (q <= 0) return;
  const frac = Math.min(1, q / 40);
  const r = Math.round(63 + (255 - 63) * frac);
  const b = Math.round(255 - (255 - 48) * frac);
  const g = Math.round(169 - (169 - 59) * frac);
  cell.arc.lineStyle(7, COLOR.stroke, 1).beginPath().arc(cx, cy, ARC_R, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * frac, false).strokePath();
  cell.arc.lineStyle(4, (r << 16) | (g << 8) | b, 1).beginPath().arc(cx, cy, ARC_R, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * frac, false).strokePath();
}

/** ラベルの下に、チームの色の下線 (幅 = ラベル幅、高さ 4px、縁取り 1px)。個人戦 (team が null) では出さない。 */
function drawTeamLine(cell: Cell, team: HeadTag['team'], lx: number, ly: number): void {
  setShown(cell.teamLine, team !== null);
  if (team === null) return;
  const w = Math.round(cell.label.obj.width);
  const key = `${team}|${w}`;
  if (key !== cell.teamKey) {
    cell.teamKey = key;
    cell.teamLine.clear().fillStyle(teamColor(team), 1).fillRect(-w / 2, 0, w, TEAM_LINE_H)
      .lineStyle(1, COLOR.stroke, 1).strokeRect(-w / 2, 0, w, TEAM_LINE_H);
  }
  cell.teamLine.setPosition(lx, ly + cell.label.obj.height / 2 - 3);
}

/**
 * 吹き出し。(ax, ay) = root から見た、吹き出しの中心 x と文字の下端 y の元の位置。
 * (rootX, rootY) = root の画面座標。吹き出し全体が画面の中に収まり、上端が HUD パネルの下になるようにずらす。
 * ずらし量は text と back の両方に足す (root はタグ位置なので、画面座標で clamp して差を足す)。
 */
function drawBubble(cell: Cell, text: string | null, ax: number, ay: number, rootX: number, rootY: number, viewW: number): void {
  if (text === null) {
    if (cell.bubbleKey === '') return;
    cell.bubbleKey = '';
    setShown(cell.bubble.obj, false);
    return;
  }
  cell.bubble.set(text);
  const w = cell.bubble.obj.width + 24;
  const h = cell.bubble.obj.height + 12;
  const above = rootY + ay - 8 - h + 6;
  // 上に置くと四隅のまとまりの下端 (BUBBLE_MIN_TOP) に押されてタグに重なるときは、体の下へ回す
  const top = above < BUBBLE_MIN_TOP ? rootY + BUBBLE_BELOW_BODY : above;
  const fit = clampBubble(rootX + ax, top, w, viewW, BUBBLE_MIN_TOP);
  const dx = Math.round(fit.cx - rootX - ax);
  const dy = Math.round(fit.top - above);
  const key = `${text}|${ax}|${ay}|${dx}|${dy}`;
  if (key === cell.bubbleKey) return;
  cell.bubbleKey = key;
  setShown(cell.bubble.obj, true);
  cell.bubble.obj.setPosition(ax + dx, ay - 8 + dy);
}

function placeOnScreen(cell: Cell, tag: HeadTag, rects: readonly Rect[], viewW: number, viewH: number): void {
  cell.root.setPosition(tag.x, tag.y);
  // ラベル (y - 32) が HUD の矩形に入るときだけ、ラベル・矢印・円弧・風の印をまとめて押し出す。三角の向きは元のまま
  const pushed = avoidRects(tag.x, tag.y + LABEL_DY, rects, viewW, viewH);
  const sx = pushed.x - tag.x;
  const sy = pushed.y - (tag.y + LABEL_DY);
  drawArrow(cell, tag.color, tag.ghost);
  cell.arrow.setPosition(sx, -8 + sy).setRotation(Math.PI / 2);
  cell.label.obj.setPosition(sx, LABEL_DY + sy);
  drawArc(cell, tag.drown01, sx, -64 + sy);
  cell.wind.setPosition(34 + sx, LABEL_DY + sy);
  drawTeamLine(cell, tag.team, sx, LABEL_DY + sy);
  drawBubble(cell, tag.bubble, 0, -80, tag.x, tag.y, viewW);
}

function placeOffScreen(cell: Cell, tag: HeadTag, rects: readonly Rect[], viewW: number, viewH: number): void {
  const edge = clampTagToEdge(tag.x, tag.y, tag.edgeAngle, viewW, viewH, MARGIN.tag);
  const p = avoidRects(edge.x, edge.y, rects, viewW, viewH);
  cell.root.setPosition(p.x, p.y);
  drawArrow(cell, tag.color, false);
  cell.arrow.setPosition(0, 0).setRotation(edge.rotation);
  const dx = -Math.cos(edge.rotation);
  const dy = -Math.sin(edge.rotation);
  // 矢印から、ラベルの半分の大きさだけ内側へ離す (縁の矢印とラベルが重ならないように)
  const lx = dx * (24 + (Math.abs(dx) * cell.label.obj.width) / 2);
  const ly = dy * (24 + (Math.abs(dy) * cell.label.obj.height) / 2);
  cell.label.obj.setPosition(lx, ly);
  drawArc(cell, tag.drown01, lx, ly + (dy > 0.5 ? 34 : -34));
  cell.wind.setPosition(lx + cell.label.obj.width / 2 + 18, ly);
  drawTeamLine(cell, tag.team, lx, ly);
  // ヒトダマのヒントは画面外でも、ラベルの内側 (画面中央側) に同じ clamp で出す
  drawBubble(cell, tag.bubble, lx, ly - BUBBLE_ABOVE_LABEL, p.x, p.y, viewW);
}

/** CPU のヒトダマは名前を出さず丸印だけにする (誰のヒトダマかを読ませない)。人間のヒトダマは名前を残す。 */
export const isLabelless = (tag: HeadTag, isBot: boolean): boolean => tag.ghost && isBot;

function place(cell: Cell, rawTag: HeadTag, isBot: boolean, rects: readonly Rect[], viewW: number, viewH: number): void {
  const labelless = isLabelless(rawTag, isBot);
  // 名前を出さないタグはチームの下線も出さない
  const tag = labelless ? { ...rawTag, team: null } : rawTag;
  cell.label.set(labelless ? '' : labelWithSlot(tag.label, tag.id));
  cell.label.setColor(tag.color);
  setShown(cell.label.obj, !labelless);
  if (tag.onScreen) placeOnScreen(cell, tag, rects, viewW, viewH);
  else placeOffScreen(cell, tag, rects, viewW, viewH);
}

export interface HeadTags {
  /** hidden = true の間は全部のタグを隠す (ラウンド開始のスイープ中: 見出しの文字に透けないように)。 */
  update(hud: HudModel, hidden?: boolean): void;
}

export function createHeadTags(scene: Phaser.Scene, parent: Phaser.GameObjects.Container, viewW: number, viewH: number): HeadTags {
  const cells = [0, 1, 2, 3].map(() => createCell(scene, parent));
  return {
    update(hud: HudModel, hidden = false): void {
      const band = bottomBandOf(hud, viewW);
      const rects = hudRects(hud.players, hud.teamMode, band?.w ?? null, viewW, viewH, band?.h);
      cells.forEach((cell, i) => {
        const tag = hud.tags[i];
        setShown(cell.root, tag !== undefined && !hidden);
        if (tag === undefined || hidden) return;
        place(cell, tag, hud.players.find((p) => p.id === tag.id)?.isBot ?? false, rects, viewW, viewH);
        setShown(cell.wind, tag.gustImmune);
        setAlphaIf(cell.root, tag.ghost ? GHOST_ALPHA : 1);
      });
    },
  };
}
