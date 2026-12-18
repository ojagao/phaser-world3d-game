// ロビーの下段 (設定 5 行) に出す値を、ロビーの状態から決める純粋関数。値は選択肢を横に並べ、選ばれているものだけが生成りになる。
import type { LobbyOptions } from '../../../app/flowTypes';
import { DAILY_ROUNDS } from '../../../config/flow';
import { NAMES, UI_TEXT } from '../../../config/text';

const L = UI_TEXT.lobby;
const M = UI_TEXT.menu.lobby;
const TEAM_ORDER = ['ffa', 'humansVsCpu', 'pairs'] as const;
const LEVEL_ORDER = ['easy', 'normal', 'hard'] as const;
const GOALS = [5, 10, 15] as const;
const ISLANDS = ['random', 'twin', 'crescent', 'atoll'] as const;
/** 協力は人間 2 人まで (flowLobby の MAX_COOP_HUMANS と同じ)。 */
const COOP_MAX_HUMANS = 2;

export interface LobbyRowSpec {
  readonly label: string;
  readonly options: readonly string[];
  readonly selected: number;
  /** 行の右端に出す朱の小さい字。 */
  readonly note: string;
  /** 選べない選択肢の添字 (薄い灰で出し、クリックも受けない)。 */
  readonly disabled: readonly number[];
  /** 行そのものを変えられるか (マウスで選ぶ行を決める。flowLobby の lobbyRowEnabled と同じ規則)。 */
  readonly enabled: boolean;
}

export interface LobbyRowsInput {
  readonly options: LobbyOptions;
  readonly humans: number;
  /** 実際の CPU の枠の数。 */
  readonly botSlots: number;
  readonly daily: boolean;
}

const indexOf = <T>(list: readonly T[], value: T): number => Math.max(0, list.indexOf(value));

export function lobbyRows(input: LobbyRowsInput): readonly LobbyRowSpec[] {
  const { options, humans, botSlots, daily } = input;
  const autoBots = options.teamMode !== 'ffa';
  // CPU の数の範囲は人数から決まる (flowLobby の changeBots と同じ)
  const botMin = Math.max(0, 2 - humans);
  const botMax = Math.min(3, 4 - humans);
  const botChoices = autoBots || botMax < botMin ? [botSlots] : Array.from({ length: botMax - botMin + 1 }, (_, i) => botMin + i);
  const fixed = L.dailyFixed;
  // 協力は人間 2 人まで (3 人以上のとき、その選択肢だけを使えなくする)
  const coopLocked = humans > COOP_MAX_HUMANS;
  return [
    {
      label: M.rows[0], options: TEAM_ORDER.map((id) => L.teamChoice[id]), selected: indexOf(TEAM_ORDER, options.teamMode),
      note: coopLocked ? M.coopLocked : '', disabled: coopLocked ? [TEAM_ORDER.indexOf('humansVsCpu')] : [], enabled: true,
    },
    {
      label: M.rows[1], options: botChoices.map(String), selected: Math.max(0, botChoices.indexOf(botSlots)),
      note: autoBots ? M.cpuAuto : '', disabled: [], enabled: !autoBots,
    },
    { label: M.rows[2], options: LEVEL_ORDER.map((l) => NAMES.botLevel[l]), selected: indexOf(LEVEL_ORDER, options.botLevel), note: '', disabled: [], enabled: true },
    daily
      ? { label: L.dailyRounds, options: [`${DAILY_ROUNDS} ${fixed}`], selected: 0, note: '', disabled: [], enabled: false }
      : { label: M.rows[3], options: GOALS.map((g) => `${g}${L.goalUnit}`), selected: indexOf(GOALS, options.goal), note: '', disabled: [], enabled: true },
    daily
      ? { label: M.rows[4], options: [fixed], selected: 0, note: '', disabled: [], enabled: false }
      : { label: M.rows[4], options: ISLANDS.map((i) => NAMES.islandChoice[i]), selected: indexOf(ISLANDS, options.island), note: '', disabled: [], enabled: true },
  ];
}
