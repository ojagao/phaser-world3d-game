import type { Award, BotLevel, BotStyle, GameMode, IslandKind, MatchConfig, MatchState, PlayerId, RoundConfig, RoundState, RoundSummary, TeamId, TeamMode, WhimKind } from '../sim/types';
import type { SaveData, Settings } from './saveTypes';
import type { CameraMode } from '../contracts/render';
import type { MusicMode, SfxId } from '../contracts/audio';

export type DeviceId = 'kb1' | 'kb2' | 'kb3' | 'kb4' | 'pad0' | 'pad1' | 'pad2' | 'pad3';
export type Button = 'up' | 'down' | 'left' | 'right' | 'dash' | 'burst' | 'confirm' | 'cancel' | 'pause';
/** pointer = true はマウスの操作 (ui が既存の「選択を動かす / 決定」の押下に直したもの)。連打の間隔の判定は受けない。 */
export interface DevicePress { readonly device: DeviceId; readonly button: Button; readonly pointer?: true }

/** あそびかたの頁の数 (ui の図の数と同じ)。 */
export const HOWTO_PAGE_COUNT = 5;

export type Screen =
  | 'title' | 'modeSelect' | 'lobby' | 'journeyMap' | 'howto' | 'settings'
  | 'roundIntro' | 'playing' | 'roundEnd' | 'scoreboard' | 'result';

export interface LobbySlot {
  readonly kind: 'empty' | 'human' | 'bot';
  readonly device: DeviceId | null;
  readonly ready: boolean;
  readonly botLevel: BotLevel; readonly botStyle: BotStyle;
  readonly team: TeamId;                    // 表示用のチーム。flow が planTeams の結果で同期する
  readonly notice: 'arrowsOff' | null;      // 「矢印キーは使えなくなります」の点滅 (A-5-2)。その人が準備OKを押し直すと消える
}
export interface LobbyOptions {
  readonly teamMode: TeamMode;
  readonly botCount: 0 | 1 | 2 | 3;      // 個人戦での希望数。人間と合わせて最大4体に切り詰める。協力と2対2では planTeams が決めるので使わない (書き換えない。チーム戦を経由しても人が抜けても希望数のまま)
  readonly botLevel: BotLevel;
  readonly goal: 5 | 10 | 15;
  readonly island: IslandKind | 'random';
}
export interface LobbyState {
  readonly slots: readonly LobbySlot[];     // 長さ4。**表示の唯一の元**。options が変わったら flow が CPU の枠 (kind: 'bot') とチームを同期する。ui は slots だけを描く
  readonly options: LobbyOptions;
  readonly cursor: number;                  // 設定行のカーソル
  readonly countdown: number | null;        // 全員準備OK後の残り秒
}
export interface JourneyRun { readonly night: number; readonly lives: number; readonly lastStars: number | null; readonly cleared: boolean }   // lives は夜ごとに3から
export interface PauseState { readonly owner: DeviceId | null; readonly reason: 'user' | 'padLost' | 'hidden'; readonly cursor: number; readonly view: 'menu' | 'howto' | 'settings'; readonly lostDevice: DeviceId | null; readonly confirm: 'lobby' | 'title' | null; readonly howtoPage?: number }   // confirm: 「もどる」を1回決定した項目 (もう一度決定で確定)
/** warnT: 段3で最初の満ち潮の警告からの実時間の秒 (警告前は 0)。 */
export interface HintState { readonly step: number; readonly movedDist: number; readonly warnT: number; readonly shownWater: boolean; readonly shownBonfire: boolean; readonly shownGhost: boolean; readonly gustDone: boolean }
export interface SpectateState { readonly since: number; readonly fastForwarded: boolean }   // 人間が全員消灯してからの実時間 (秒)。早送りを出したか

export interface FlowState {
  readonly screen: Screen;
  readonly screenT: number;                 // その画面に入ってからの実時間 (秒)
  readonly lastPressByDevice?: Readonly<Partial<Record<DeviceId, number>>>;   // デバイスごとの最後の押下の screenT (連打の判定用。画面に入ると空)
  readonly matchesStarted?: number;         // この起動で始めた試合の数。途中で抜けた試合も数え、試合の種を毎回変える
  readonly lastPressT: number;              // その画面に入ってから最後に押下があった screenT。画面に入るとき -1 (連打の続きを拾わないため)
  readonly introCountdown: number | null;   // roundIntro のカウントダウン 3, 2, 1, 0 (= はじめ!)。スイープ中とそれ以外の画面では null。flow が screenT と FLOW_TIMING から求める
  readonly cursor: number;                  // メニューのカーソル (画面ごと)
  readonly mode: GameMode | null;
  readonly lobby: LobbyState;
  readonly journey: JourneyRun | null;
  readonly match: MatchState | null;
  readonly bindings: readonly (DeviceId | null)[];   // 添字 = PlayerId。人間の操作デバイス
  readonly roundConfig: RoundConfig | null;
  readonly summary: RoundSummary | null;    // 直近のラウンド
  readonly awards: readonly Award[];
  readonly pause: PauseState | null;
  readonly spectate: SpectateState | null;  // playing 中に人間が全員消灯したら入る (A-3-11)
  readonly hints: HintState;
  readonly save: SaveData;
  readonly dateKey: string;                 // 'YYYY-MM-DD' (起動時に外から渡す)
  readonly howtoPage?: number;              // あそびかたの頁 (0 始まり)。画面に入ると 0。手動でめくる (自動送りはしない)
  readonly returnTo: Screen | null;         // howto / settings から戻る先
  readonly newDailyBest: boolean;
  readonly fastIntro: boolean;              // ?e2e=1 のとき true。スイープを FLOW_TIMING.fastIntroTotal (0.5秒) にし、カウントダウンを省く
  readonly seed: number;                    // createFlow に渡された種
}

export type FlowEvent =
  | { readonly type: 'press'; readonly press: DevicePress }
  | { readonly type: 'tick'; readonly dt: number }                       // 実時間
  | { readonly type: 'roundEnded'; readonly final: RoundState }
  | { readonly type: 'simProgress'; readonly movedDist: number /* 前回の simProgress からの差分 */; readonly dashed: boolean; readonly bursted: boolean; readonly inWater: boolean; readonly lowFlame: boolean; readonly tideWarned: boolean; readonly eliminated: boolean; readonly gusted: boolean }   // ヒントの進行用 (最初の人間について)
  | { readonly type: 'humansOut' }                                        // 生存中の人間が0人になった (integration が1回だけ流す)
  | { readonly type: 'skipRound' }                                        // 消灯した人間の全員がスキップの長押しを終えた
  | { readonly type: 'debugSetWhim'; readonly whim: WhimKind }            // 次の1ラウンドの気まぐれを固定 (デバッグ用)
  | { readonly type: 'deviceLost'; readonly device: DeviceId }
  | { readonly type: 'visibility'; readonly hidden: boolean }
  | { readonly type: 'dateChanged'; readonly dateKey: string }            // 日付が変わった。試合中 (match あり) は適用しない
  | { readonly type: 'quickStart'; readonly config: MatchConfig; readonly bindings: readonly (DeviceId | null)[] };   // デバッグ用

export type FlowEffect =
  | { readonly type: 'startAttract' }                                    // タイトル背景の CPU 戦を始める/続ける
  | { readonly type: 'startRound'; readonly config: RoundConfig }        // 島を作り、RoundState を作り、舞台を組む (sim はまだ進めない)
  | { readonly type: 'beginFight' }                                      // カウントダウン終了。sim を進め始める
  | { readonly type: 'stopSession' }
  | { readonly type: 'camera'; readonly mode: CameraMode; readonly focusIds: readonly PlayerId[]; readonly duration: number }   // duration は RenderFrame.cameraModeDuration になる
  | { readonly type: 'sfx'; readonly id: SfxId }
  | { readonly type: 'music'; readonly mode: MusicMode }
  | { readonly type: 'fireworks'; readonly ids: readonly PlayerId[] }
  | { readonly type: 'dawn'; readonly on: boolean }
  | { readonly type: 'timeScale'; readonly scale: number }               // sim の倍速 (人間が全員消灯したら 3、ラウンド終了で 1)
  | { readonly type: 'fastForward' }                                     // 残りを描画なしで決着まで計算する (A-3-11)。終わると通常どおり roundEnded が流れる
  | { readonly type: 'soloKeyboard'; readonly device: DeviceId | null; readonly actions: boolean }   // InputHub.setSoloKeyboard へ
  | { readonly type: 'applySettings'; readonly settings: Settings }
  | { readonly type: 'save'; readonly data: SaveData };

export interface FlowResult { readonly state: FlowState; readonly effects: readonly FlowEffect[] }
