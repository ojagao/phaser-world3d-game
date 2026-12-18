// スコア発表: 左寄せの表 (順位 / 印 / 名前 / 内訳 / 得点)。得点はカウントアップ。「ラウンド n / m」は右上だけ。表の下には目標点までの残りを補足の文字で 1 行 (REV9 2-3)。
// 勝者が決まったときだけ、その行を大きくして朱の「勝」の落款。チーム戦は組の行の下にメンバー行 (灰、内訳だけ)。枠で囲まない。流し灯籠は舞台が流す。
import type Phaser from 'phaser';
import type { UiModel } from '../../contracts/ui';
import type { MatchState, ParticipantSpec, PlayerId, ScoreGain, TeamId } from '../../sim/types';
import { NAMES, UI_TEXT } from '../../config/text';
import { DEPTH, VIEW_H, VIEW_W } from '../../config/world';
import { formatGains, labelWithSlot, pickLabel, rankOf } from '../format';
import { playerColor, teamColor } from '../theme';
import {
  colX, makeHintBar, makeMenuBackdrop, makeNote, makeRoot, makeTable, makeTitle, pinToScreen, SLOT, staggerByTime, staggerEndSec,
  type HintBar, type LabelCell, type Table, type TableRow, type View,
} from '../widgets';
import { fixedFooter, goalFooter, scoreBefore, scoreboardOrder, teamMembers, teamRoundGain, countUpValue } from './scoreboardModel';
import { TABLE_COLUMNS, TABLE_SEAL_COL, TABLE_TEXT, TABLE_TOP } from './tableText';

const BACKDROP_STRENGTH = 0.85;
const FOOTER_GAP = 28;
const PITCH_SOLO = 52;
const PITCH_TEAM = 40;
/** 組と組のあいだの余白 (行の間 8〜12px に対して、まとまりの間は広く空ける)。 */
const GAP_TEAM = 36;
const HINT_KEYS = ['Enter', { pad: 'A' }] as const;

type Rows = readonly TableRow[];
/** 組と組のあいだの余白の行。 */
const SPACER: TableRow = { cells: [], emphasis: 'gap' };

const nameOf = (parts: readonly ParticipantSpec[], id: PlayerId): string =>
  labelWithSlot(pickLabel(id, parts.find((p) => p.id === id)?.isBot ?? false), id);

function soloRows(match: MatchState, parts: readonly ParticipantSpec[], order: readonly PlayerId[], gains: readonly ScoreGain[], t: number): Rows {
  const ranks = rankOf(order, match.scores);
  return order.map((id): TableRow => {
    const won = match.finished && match.winners.includes(id);
    const text = formatGains(gains, id, true);
    return {
      cells: [String(ranks.get(id) ?? 1), { lantern: playerColor(id) }, nameOf(parts, id), text === '' ? UI_TEXT.scoreboard.noGain : text, String(countUpValue(scoreBefore(match, gains, id), match.scores[id] ?? 0, t))],
      emphasis: won ? 'win' : 'normal',
      seal: won ? { char: TABLE_TEXT.win } : undefined,
    };
  });
}

function teamRows(match: MatchState, parts: readonly ParticipantSpec[], teams: readonly TeamId[], gains: readonly ScoreGain[], t: number): Rows {
  const ranks = rankOf(teams, match.teamScores);
  return teams.flatMap((team): TableRow[] => {
    const members = teamMembers(parts, team).map((p) => p.id).sort((a, b) => a - b);
    const won = match.finished && members.some((id) => match.winners.includes(id));
    const gain = teamRoundGain(gains, members);
    const head: TableRow = {
      cells: [String(ranks.get(team) ?? 1), '', NAMES.team[team === 0 ? 0 : 1], gain === 0 ? UI_TEXT.scoreboard.noGain : `+${gain}`, String(countUpValue(scoreBefore(match, gains, 0, team), match.teamScores[team] ?? 0, t))],
      emphasis: won ? 'win' : 'normal', color: teamColor(team),
      seal: won ? { char: TABLE_TEXT.win } : undefined,
    };
    const rest = members.map((id): TableRow => ({ cells: ['', { lantern: playerColor(id) }, nameOf(parts, id), formatGains(gains, id, false), ''], emphasis: 'dim' }));
    return [head, ...rest];
  }).flatMap((row, i) => (row.cells[0] !== '' && i > 0 ? [SPACER, row] : [row]));
}

function footerText(match: MatchState, parts: readonly ParticipantSpec[]): string {
  const idx = (match.history[match.history.length - 1]?.roundIndex ?? match.roundIndex) + 1;
  const fixed = match.config.fixedRounds;
  if (fixed !== null) return fixedFooter(Math.min(idx, fixed), fixed);
  return goalFooter(match, parts);
}

export function createScoreboardScreen(scene: Phaser.Scene): View {
  const root = makeRoot(scene, DEPTH.screens);
  makeMenuBackdrop(scene, root, VIEW_W, VIEW_H, { strength: BACKDROP_STRENGTH });
  makeTitle(scene, root, colX(0), SLOT.titleY - 8, UI_TEXT.scoreboard.header, { seal: TABLE_TEXT.seal.scoreboard });
  const round: LabelCell = makeNote(scene, root, SLOT.right, SLOT.titleY + 28, '', { originX: 1, align: 'right' });
  const tableHost = scene.add.container(0, 0);
  root.add(tableHost);
  const footer: LabelCell = makeNote(scene, root, colX(0), 0, '');
  const hint: HintBar = makeHintBar(scene, root);
  hint.setItems([{ keys: HINT_KEYS, label: UI_TEXT.menu.hint.next }]);
  pinToScreen(root);
  let table: Table | null = null;
  let tablePitch = 0;
  let rowsKey = '';

  function ensureTable(pitch: number): Table {
    if (table !== null && tablePitch === pitch) return table;
    table?.root.destroy();
    table = makeTable(scene, tableHost, { top: TABLE_TOP, columns: TABLE_COLUMNS, pitch, gapPitch: GAP_TEAM, sealCol: TABLE_SEAL_COL });
    tablePitch = pitch;
    rowsKey = '';
    return table;
  }

  return {
    root,
    update(model: UiModel): void {
      const match = model.flow.match;
      if (match === null) return;
      const parts = match.config.participants;
      const teamed = match.config.teamMode !== 'ffa';
      const { teams, ids } = scoreboardOrder(match, parts);
      const gains = model.flow.summary?.gains ?? [];
      const lastIndex = (match.history[match.history.length - 1]?.roundIndex ?? 0) + 1;
      round.set(match.config.fixedRounds === null ? UI_TEXT.scoreboard.round(lastIndex) : UI_TEXT.scoreboard.fixed(lastIndex, match.config.fixedRounds));
      const rows = teamed ? teamRows(match, parts, teams, gains, model.flow.screenT) : soloRows(match, parts, ids, gains, model.flow.screenT);
      const t = ensureTable(teamed ? PITCH_TEAM : PITCH_SOLO);
      const key = JSON.stringify(rows);
      if (key !== rowsKey) {
        rowsKey = key;
        t.set(rows);
        footer.obj.setY(TABLE_TOP + t.size().h + FOOTER_GAP);
      }
      // 行を 30ms ずつずらして出す (得点のカウントアップで表が作り直されても、画面に入ってからの時間で決まる)
      if (model.flow.screenT < staggerEndSec(t.rowRoots().length) + 0.05) staggerByTime(t.rowRoots(), model.flow.screenT);
      footer.set(footerText(match, parts));
    },
  };
}
