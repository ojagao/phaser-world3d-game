import type { PlayerId, TeamId, TeamMode, WhimKind } from '../sim/types';
import type { FlowState, DeviceId, DevicePress } from '../app/flowTypes';
import type { StageStats } from './render';

export interface HudPlayer {
  readonly id: PlayerId; readonly label: string;   // '1P'〜'4P' / 'CPU'
  readonly color: number; readonly team: TeamId; readonly isBot: boolean;
  readonly score: number; readonly flame01: number; readonly alive: boolean;
  /** 灯気 0〜100 (PlayerState.charge と同じ。段の区切りは 33 / 66 / 99 の次)。 */
  readonly charge: number;
  /** 灯気の段 0〜3 (src/sim/players.ts の chargeLevel)。 */
  readonly chargeLevel: 0 | 1 | 2 | 3;
  /** 風前の灯 (火力が FLAME.lowWarn 未満で生存中)。火力バーを赤く点滅させる。 */
  readonly lowFlame: boolean;
  /** 奥義が撃てる (灯気 100 で生存中)。「奥義」の印とキーキャップを明滅させる。 */
  readonly superReady: boolean;
}
export interface HeadTag {
  readonly id: PlayerId; readonly label: string; readonly color: number;
  readonly x: number; readonly y: number;          // 画面座標 (頭の少し上)
  readonly onScreen: boolean; readonly edgeAngle: number;   // 画面外のとき、中心から見た角度
  readonly ghost: boolean; readonly drown01: number;        // 0 = 表示なし
  readonly gustImmune: boolean;                    // 突風が効かない間 (風の印を出す)
  readonly bubble: string | null;                  // 状況ヒントの吹き出し
  readonly team: TeamId | null;                    // チーム戦のときのチーム (個人戦は null)
}
export interface HudModel {
  readonly roundIndex: number; readonly islandName: string; readonly whim: WhimKind;
  readonly teamMode: TeamMode; readonly goal: number | null;
  /** 最初の満ち潮の前 (潮ゲージの下に「火種あつめ」を出す)。 */
  readonly gatherPhase: boolean;
  readonly tide: { readonly stage: number; readonly stageCount: number; readonly secondsToNext: number | null; readonly warning: boolean; readonly suddenDeath: boolean };
  readonly players: readonly HudPlayer[];
  readonly tags: readonly HeadTag[];
  readonly banner: { readonly text: string; readonly tone: 'info' | 'warn' | 'danger' | 'win'; readonly age: number } | null;
  readonly countdown: number | null;               // 3, 2, 1, 0 (= はじめ!)。FlowState.introCountdown をそのまま写す (hudModel と ui は計算しない)
  readonly koFeed: readonly { readonly by: PlayerId | null; readonly victim: PlayerId; readonly age: number }[];
  readonly hint: string | null;
  readonly skip: { readonly progress01: readonly number[]; readonly title: string; readonly keys: readonly string[] } | null;   // 人間が全員消灯して早送り中だけ。添字 = PlayerId。長押しの進み具合
}
export interface DebugInfo { readonly fps: number; readonly frameMs: number; readonly simTick: number; readonly stage: StageStats }
export interface UiModel {
  readonly flow: FlowState;
  readonly hud: HudModel | null;                   // 試合中の画面だけ
  readonly debug: DebugInfo | null;
  readonly realTime: number;
  readonly connected: Readonly<Record<DeviceId, boolean>>;
  readonly audioLocked: boolean;                   // true の間「キーを押すかクリックすると音が出ます」を出す
}
export interface UiLayer { render(model: UiModel): void; destroy(): void }


/**
 * マウスの操作 (ui) を、既存の「選択を動かす / 決定」の押下として入力に流すための窓口。
 * ui は window にこのイベントを送り (detail = pointer: true の DevicePress)、InputHub が drainPresses に混ぜる。
 * flow の入力は 1 つのまま (キーとパッドと同じ経路)。
 */
export const MENU_POINTER_EVENT = 'michishio:menu-press';
export type MenuPointerPress = DevicePress & { readonly pointer: true };
