import type Phaser from 'phaser';
import type { IslandData, PlayerId, RoundState, SimEvent, WhimKind } from '../sim/types';

export type QualityTier = 'high' | 'mid' | 'low';
export type CameraMode = 'attract' | 'intro' | 'play' | 'finish' | 'scoreboard' | 'dawn';
/** 島を画面のどこに置くか (改訂10)。match = 試合のカメラのまま。menu = 右 5/12。lobby = 右下の奥。verdict = 決着 (勝者を右へ)。table = スコアと結果 (表を避けて右)。 */
export type StageLayout = 'match' | 'menu' | 'lobby' | 'verdict' | 'table';

/** out 引数として使い回す (E-4 の例外3)。 */
export interface ScreenPoint { x: number; y: number; depth: number; onScreen: boolean }

export interface RenderFrame {
  readonly prev: RoundState;
  readonly curr: RoundState;
  readonly alpha: number;                 // prev→curr の補間係数 0〜1
  readonly events: readonly SimEvent[];   // このフレームで新しく起きた分だけ
  readonly realTime: number;              // 起動からの実時間 (秒)
  readonly realDt: number;                // 秒
  readonly frozen: boolean;               // ヒットストップ中
  readonly paused: boolean;
  readonly cameraMode: CameraMode;
  readonly cameraModeT: number;           // そのモードに入ってからの実時間 (秒)
  readonly cameraModeDuration: number;    // そのモードの長さ (秒)。intro と finish はこれで t / duration を求める。周回するモードと play では 0
  readonly focusIds: readonly PlayerId[]; // finish で寄る相手
  readonly lanternLedger: readonly PlayerId[];   // 「見せる分」の台帳。integration がスコア発表に合わせて1個ずつ伸ばす (F-14 lanternFeed)。stage は長さの増減だけを見る
  readonly dawn: number;                  // 0 = 夜、1 = 夜明け
  readonly attract: boolean;              // タイトル背景の試合
  readonly layout: StageLayout;           // 画面に合わせた島の置き場所。切り替わりは stage が 0.6 秒でなめらかにつなぐ
}

export interface StageStats {
  readonly drawCalls: number; readonly lightsDrawn: number; readonly lightsDropped: number;
  readonly tiledLights: boolean; readonly quality: QualityTier;
}

/** 舞台: World3D 本体、環境、地形、水、小物、流し灯籠、カメラ。 */
export interface Stage {
  readonly world: Phaser.GameObjects.World3D;
  buildIsland(island: IslandData, whim: WhimKind, terrainPixels?: Uint8ClampedArray): void;   // terrainPixels = Worker で塗り済みの tex-terrain の画素 (省略は stage が塗る)。 前の島を破棄して作り直す。濃霧の切り替え (空、環境光、フォグ) もここで行う
  update(frame: RenderFrame): void;                         // 最後に world.camera.update() まで行う
  addTrauma(amount: number): void;
  kickFov(degrees: number, holdSec?: number): void;
  setShakeScale(scale: number): void;                       // 設定「画面の揺れ」: 1 / 0.5 / 0
  setQuality(tier: QualityTier): void;
  worldToScreen(x: number, y: number, z: number, out: ScreenPoint): ScreenPoint;   // ゲーム画面 (1280×720) の座標
  getStats(): StageStats;
  destroy(): void;
}

/** 役者: プレイヤー、ヒトダマ、アイテム、流星、リング、パーティクル、デカール、閃光。 */
export interface Actors {
  buildRound(state: RoundState): void;      // プールを割り当て直し、前ラウンドの跡を消す
  update(frame: RenderFrame): void;
  launchFirework(x: number, y: number, z: number, color: number): void;
  setQuality(tier: QualityTier): void;
  setPaused(paused: boolean): void;         // emitter.active を切り替える
  destroy(): void;
}

