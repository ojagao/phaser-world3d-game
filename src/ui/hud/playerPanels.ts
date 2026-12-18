// 上の左右の四隅のまとまり x4 (枠なし。REV9 2-3)。1 行目: 提灯の印 (プレイヤー色) + 名前 + 得点。2 行目: 火力バー。3 行目: 灯気バー (3 区切り)。
// 奥義が撃てるときだけ、右に「奥義」と ダッシュ + 爆ぜ のキーキャップ 2 つを明滅させる。消灯したら提灯の印が消え、「ヒトダマ」だけを灰色で出す。
// チーム戦は左列 = チーム 0、右列 = チーム 1。まとまりの寸法は PANEL (頭上タグが避ける矩形と同じ)。
import type Phaser from 'phaser';
import type { UiModel } from '../../contracts/ui';
import type { HudPlayer } from '../../contracts/ui';
import { NAMES, UI_TEXT } from '../../config/text';
import { labelWithSlot, panelSlots } from '../format';
import { COLOR, PANEL, playerColor, teamColor } from '../theme';
import { blink, setAlphaIf, setShown } from '../widgets';
import {
  makeChargeBar, makeFlameBar, makeItem, makeKeycaps, makeLanternIcon, makeNote,
  type LabelCell, type LanternIcon, type Meter,
} from '../widgets';
import { superKeysOf } from './superKeys';

export const PANEL_W = PANEL.w;
export const PANEL_H = PANEL.h;
const GAP = PANEL.gap;
const EDGE = PANEL.edge;
/** 名前 / 得点 / バーの列の幅。右の余白 (奥義の表示) は PANEL_W - BAR_W。 */
const BAR_W = 160;
const SIDE_X = BAR_W + 14;
const NAME_X = 34;
const FLAME_Y = 42;
const CHARGE_Y = 60;
const KEY_H = 32;

interface Cell {
  readonly root: Phaser.GameObjects.Container;
  readonly lantern: LanternIcon;
  readonly name: LabelCell;
  readonly score: LabelCell;
  readonly flame: Meter;
  readonly charge: Meter;
  readonly ghost: LabelCell;
  readonly team: LabelCell;
  readonly superText: LabelCell;
  readonly keysHost: Phaser.GameObjects.Container;
  keysKey: string;
}

function createCell(scene: Phaser.Scene, parent: Phaser.GameObjects.Container): Cell {
  const root = scene.add.container(0, 0);
  parent.add(root);
  const lantern = makeLanternIcon(scene, root, 14, 17, { size: 30 });
  const name = makeItem(scene, root, NAME_X, 0, '', { size: 28 });
  const score = makeItem(scene, root, BAR_W, 0, '0', { size: 28, align: 'right', originX: 1 });
  const flame = makeFlameBar(scene, root, 0, FLAME_Y, BAR_W, 12);
  const charge = makeChargeBar(scene, root, 0, CHARGE_Y, BAR_W, 10);
  const ghost = makeNote(scene, root, NAME_X, FLAME_Y - 6, UI_TEXT.hudExtra.ghostLabel, { color: COLOR.ghost });
  const team = makeNote(scene, root, SIDE_X, 4, '', { bold: true });
  const superText = makeNote(scene, root, SIDE_X, 4, UI_TEXT.hudExtra.superLabel, { bold: true, color: COLOR.shu });
  const keysHost = scene.add.container(0, 0);
  root.add(keysHost);
  return { root, lantern, name, score, flame, charge, ghost, team, superText, keysHost, keysKey: '' };
}

/** 奥義のキーキャップを作り直す (割り当てが変わったときだけ)。CPU は null でキーなし。 */
function setSuperKeys(scene: Phaser.Scene, cell: Cell, keys: ReturnType<typeof superKeysOf>): void {
  const key = JSON.stringify(keys);
  if (key === cell.keysKey) return;
  cell.keysKey = key;
  cell.keysHost.removeAll(true);
  if (keys !== null) makeKeycaps(scene, cell.keysHost, SIDE_X, 46, keys, { height: KEY_H, join: '+', gap: 24 });
}

function paintAlive(cell: Cell, p: HudPlayer, teamed: boolean, realTime: number): void {
  cell.lantern.setLit(p.alive);
  cell.lantern.setColor(p.alive ? playerColor(p.id) : COLOR.disabled);
  cell.lantern.update(realTime);
  cell.name.setColor(p.alive ? playerColor(p.id) : COLOR.dim);
  cell.score.setColor(p.alive ? COLOR.text : COLOR.dim);
  const showSuper = p.alive && p.superReady;
  setShown(cell.flame.root, p.alive);
  setShown(cell.charge.root, p.alive);
  setShown(cell.ghost.obj, !p.alive);
  setShown(cell.superText.obj, showSuper);
  setShown(cell.keysHost, showSuper);
  setShown(cell.team.obj, teamed && !showSuper);
  if (p.alive) {
    cell.flame.set(p.flame01 * 100, realTime);
    cell.charge.set(p.charge, realTime);
  }
  if (showSuper) {
    const a = 0.6 + 0.4 * blink(realTime, 2.5);
    setAlphaIf(cell.superText.obj, a);
    setAlphaIf(cell.keysHost, a);
  }
}

export interface PlayerPanels { update(model: UiModel): void }

export function createPlayerPanels(scene: Phaser.Scene, parent: Phaser.GameObjects.Container, viewW: number): PlayerPanels {
  const cells = [0, 1, 2, 3].map(() => createCell(scene, parent));
  return {
    update(model: UiModel): void {
      const hud = model.hud;
      if (hud === null) return;
      const slots = panelSlots(hud.players, hud.teamMode);
      const teamed = hud.teamMode !== 'ffa';
      cells.forEach((cell, i) => {
        const p = hud.players[i];
        const slot = slots[i];
        setShown(cell.root, p !== undefined && slot !== undefined);
        if (p === undefined || slot === undefined) return;
        cell.root.setPosition(slot.col === 1 ? viewW - EDGE - PANEL_W : EDGE, EDGE + slot.row * (PANEL_H + GAP));
        cell.name.set(labelWithSlot(p.label, p.id));
        cell.score.set(String(p.score));
        if (teamed) {
          cell.team.set(NAMES.team[p.team === 0 ? 0 : 1]);
          cell.team.setColor(p.alive ? teamColor(p.team) : COLOR.dim);
        }
        setSuperKeys(scene, cell, p.alive && p.superReady ? superKeysOf(model.flow.bindings, p.id) : null);
        paintAlive(cell, p, teamed, model.realTime);
      });
    },
  };
}
