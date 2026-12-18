// 結果の表の行と称号の行の組み立て (phaser を import しない)。画面 (result.ts) は並べるだけ。
import type { UiModel } from '../../contracts/ui';
import type { AwardId, MatchState, ParticipantSpec, PlayerId } from '../../sim/types';
import { JOURNEY_NIGHTS } from '../../config/journey';
import { NAMES, UI_TEXT } from '../../config/text';
import { labelWithSlot, pickLabel } from '../format';
import { COLOR, playerColor, teamColor } from '../theme';
import type { TableRow } from '../widgets';
import { buildResultRows, contribOf, type ResultRowModel } from './resultModel';
import { TABLE_TEXT } from './tableText';

type Flow = UiModel['flow'];
type JourneyRun = NonNullable<Flow['journey']>;

const nameOf = (parts: readonly ParticipantSpec[], id: PlayerId): string =>
  labelWithSlot(pickLabel(id, parts.find((p) => p.id === id)?.isBot ?? false), id);

/** 勝ちの落款: 対戦は勝者の行に「勝」、ひとり旅は突破した人間の行に「破」。 */
function sealFor(rowWon: boolean, journeyRun: JourneyRun | null, isBot: boolean): TableRow['seal'] {
  if (journeyRun !== null) return journeyRun.cleared && !isBot ? { char: TABLE_TEXT.clear } : undefined;
  return rowWon ? { char: TABLE_TEXT.win } : undefined;
}

const contribText = (match: MatchState | null, id: PlayerId): string => {
  const c = contribOf(match, id);
  return UI_TEXT.result.contrib(c.kos, c.assists);
};

/** 順位の表。個人戦は 1 人 1 行、チーム戦は組の行 + メンバー行 (灰)。 */
export function resultTableRows(match: MatchState | null, parts: readonly ParticipantSpec[], journeyRun: JourneyRun | null): readonly TableRow[] {
  const toRow = (m: ResultRowModel): TableRow => {
    if (m.kind === 'head') {
      return {
        cells: [String(m.rank), '', NAMES.team[m.team === 0 ? 0 : 1], '', String(m.total)],
        emphasis: m.won ? 'win' : 'normal', color: teamColor(m.team), seal: m.won ? { char: TABLE_TEXT.win } : undefined,
      };
    }
    if (m.kind === 'member') return { cells: ['', { lantern: playerColor(m.id) }, nameOf(parts, m.id), UI_TEXT.result.contrib(m.kos, m.assists), ''], emphasis: 'dim' };
    const isBot = parts.find((p) => p.id === m.id)?.isBot ?? false;
    const won = journeyRun === null ? match?.winners.includes(m.id) === true : journeyRun.cleared && !isBot;
    return {
      cells: [String(m.rank), { lantern: playerColor(m.id) }, nameOf(parts, m.id), contribText(match, m.id), String(m.score)],
      emphasis: won ? 'win' : 'normal', seal: sealFor(won, journeyRun, isBot),
    };
  };
  // 組と組のあいだは余白で分ける (2 つ目以降の組の見出しの前に余白の行)
  return buildResultRows(match, parts).flatMap((m, i): TableRow[] => (m.kind === 'head' && i > 0 ? [GROUP_GAP, toRow(m)] : [toRow(m)]));
}

/** 組と組のあいだの余白の行 (チーム戦。2 つ目以降の組の見出しの前に入れる)。 */
export const GROUP_GAP: TableRow = { cells: [], emphasis: 'gap' };

export interface AwardLine { readonly title: string; readonly who: string; readonly color: number }

/** 称号の行 (名前は称号名と人に分ける。最大 5 つ)。 */
export function awardLines(awards: Flow['awards'], parts: readonly ParticipantSpec[]): readonly AwardLine[] {
  return awards.slice(0, 5).map((a) => ({ title: NAMES.award[a.id as AwardId], who: nameOf(parts, a.playerId), color: playerColor(a.playerId) }));
}

/** ひとり旅の補足: クリアは星 + 勝利条件、負けは残機 + 勝利条件 (残機 0 なら案内)。 */
export function journeyLine(journey: Pick<JourneyRun, 'night' | 'lives' | 'cleared' | 'lastStars'>): string {
  const rank = JOURNEY_NIGHTS.find((n) => n.night === journey.night)?.winRank;
  const cond = rank === undefined ? '' : UI_TEXT.result.winCondition(rank);
  const join = (...items: readonly string[]): string => items.filter((x) => x !== '').join('  ');
  if (journey.cleared) {
    const stars = `${UI_TEXT.result.stars} ${UI_TEXT.journeyMap.stars(journey.lastStars ?? 0)}`;
    return join(stars, cond, journey.night >= JOURNEY_NIGHTS.length ? UI_TEXT.result.journeyClear : '');
  }
  if (journey.lives <= 0) return UI_TEXT.result.noLives;
  return join(UI_TEXT.result.livesLeft(UI_TEXT.journeyMap.livesValue(journey.lives)), cond);
}

export interface NoteLine { readonly text: string; readonly color: number; readonly strong: boolean }

/** 題の下の 1 行: ひとり旅の補足、今日の島の新記録 (強調) とベスト。無ければ空の文字列。 */
export function resultNote(flow: Flow, journeyRun: JourneyRun | null): NoteLine {
  if (journeyRun !== null && flow.mode === 'journey') return { text: journeyLine(journeyRun), color: COLOR.ash, strong: false };
  if (flow.mode !== 'daily') return { text: '', color: COLOR.ash, strong: false };
  const best = flow.save.dailyBest;
  if (flow.newDailyBest) return { text: UI_TEXT.result.newBestWith(best?.score ?? 0), color: COLOR.shu, strong: true };
  return { text: best === null ? '' : UI_TEXT.result.best(best.score), color: COLOR.ash, strong: false };
}
