// 決着: 「◯P の勝ち!」または「ひきわけ」と、そのラウンドの順位の表 (左寄せ。REV9 2-3)。花火とスローは描画層が担当する。
// 題 (明朝) の右肩に朱の落款、表は 順位 / 印 / 名前 / 内訳 / 今回の得点。勝者の行だけ大きく、朱の「勝」の落款。枠で囲まない。
import type Phaser from 'phaser';
import type { UiModel } from '../../contracts/ui';
import type { RoundSummary, TeamMode } from '../../sim/types';
import { NAMES, UI_TEXT } from '../../config/text';
import { DEPTH, VIEW_H, VIEW_W } from '../../config/world';
import { formatGains, labelWithSlot, pickLabel } from '../format';
import { COLOR, playerColor, teamColor } from '../theme';
import { colX, makeMenuBackdrop, makeRoot, makeTable, makeTitle, pinToScreen, setShown, SLOT, type Table, type TableRow, type View } from '../widgets';
import { roundEndRows } from './roundEndModel';
import { ROUND_END_COLUMNS, TABLE_SEAL_COL, TABLE_TEXT, TABLE_TOP } from './tableText';

const POP_SEC = 0.25;
const BACKDROP_STRENGTH = 0.8;
const TITLE_SIZE = 64;

function botIds(model: UiModel): ReadonlySet<number> {
  const parts = model.flow.match?.config.participants ?? model.flow.roundConfig?.participants ?? [];
  return new Set(parts.filter((p) => p.isBot).map((p) => p.id));
}

function resultText(summary: RoundSummary | null, bots: ReadonlySet<number>, teamMode: TeamMode): { readonly text: string; readonly color: number; readonly draw: boolean } | null {
  if (summary === null) return null;
  const top = summary.ranking[0] ?? [];
  if (top.length === 0 || (top.length > 1 && summary.winnerTeam === null)) return { text: UI_TEXT.roundEnd.draw, color: COLOR.text, draw: true };
  if (teamMode !== 'ffa' && summary.winnerTeam !== null) {
    return { text: UI_TEXT.roundEnd.win(NAMES.team[summary.winnerTeam === 0 ? 0 : 1]), color: teamColor(summary.winnerTeam), draw: false };
  }
  const labels = top.map((id) => labelWithSlot(pickLabel(id, bots.has(id)), id)).join(' ');
  return { text: UI_TEXT.roundEnd.win(labels), color: playerColor(top[0] ?? 0), draw: false };
}

export function createRoundEndScreen(scene: Phaser.Scene): View {
  const root = makeRoot(scene, DEPTH.screens);
  makeMenuBackdrop(scene, root, VIEW_W, VIEW_H, { strength: BACKDROP_STRENGTH, bottom: 0 });
  const title = makeTitle(scene, root, colX(0), SLOT.titleY - 8, '', { size: TITLE_SIZE, seal: TABLE_TEXT.seal.roundEnd });
  const tableHost = scene.add.container(0, 0);
  root.add(tableHost);
  let table: Table | null = null;
  let tableKey = '';
  pinToScreen(root);

  function buildTable(rows: readonly TableRow[]): void {
    table?.root.destroy();
    table = makeTable(scene, tableHost, { top: TABLE_TOP, columns: ROUND_END_COLUMNS, sealCol: TABLE_SEAL_COL });
    table.set(rows);
  }

  return {
    root,
    update(model): void {
      const bots = botIds(model);
      const teamMode = model.flow.match?.config.teamMode ?? 'ffa';
      const r = resultText(model.flow.summary, bots, teamMode);
      setShown(root, r !== null);
      if (r === null || model.flow.summary === null) return;
      title.set(r.text);
      title.text.setColor(r.color);
      const summary = model.flow.summary;
      const key = JSON.stringify([summary.roundIndex, summary.ranking, summary.gains, [...bots]]);
      if (key !== tableKey) {
        tableKey = key;
        buildTable(roundEndRows(summary, teamMode !== 'ffa').map((row): TableRow => {
          const gains = formatGains(summary.gains, row.id, teamMode === 'ffa');
          return {
            cells: [String(row.rank), { lantern: playerColor(row.id) }, labelWithSlot(pickLabel(row.id, bots.has(row.id)), row.id), gains === '' ? UI_TEXT.scoreboard.noGain : gains, row.points > 0 ? `+${row.points}` : '0'],
            emphasis: row.win ? 'win' : row.rank >= 3 && !row.win ? 'dim' : 'normal',
            seal: row.win ? { char: TABLE_TEXT.win } : undefined,
          };
        }));
      }
      const s = 1 + 0.25 * Math.max(0, 1 - model.flow.screenT / POP_SEC);
      const q = Math.round(s * 50) / 50;
      if (title.root.scaleX !== q) title.root.setScale(q);
    },
  };
}
