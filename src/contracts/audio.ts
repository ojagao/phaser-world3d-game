export type SfxId =
  | 'dash' | 'waterSkip' | 'hit' | 'clash' | 'burst' | 'land' | 'splash' | 'recover' | 'extinguish'
  | 'bell' | 'tideRise' | 'suddenDeath' | 'bonfireOut' | 'itemSpawn' | 'pickup' | 'explosion' | 'meteorWarn' | 'gust'
  | 'countdown' | 'go' | 'roundWin' | 'roundLose' | 'firework' | 'lanternFloat' | 'matchWin' | 'matchLose' | 'record'
  | 'uiMove' | 'uiConfirm' | 'uiCancel' | 'join' | 'ready' | 'pause'
  // 改訂9 (灯気と奥義)。emberPickup は灯気が高いほど高い音 (pitchStep)。lowFlame は風前の灯に入った瞬間に 1 回。
  | 'emberPickup' | 'emberBig' | 'emberWarn' | 'chargeLevelUp' | 'superReady' | 'superWindup' | 'superRelease' | 'superCancel' | 'snuff' | 'lowFlame';
export type MusicMode = 'off' | 'menu' | 'battle' | 'result';
export interface SfxOptions {
  readonly pan?: number; readonly intensity?: number; readonly pitchStep?: number;
  readonly gain?: number;                           // その1発の音量倍率 0〜1 (既定 1)。タイトル背景の試合の効果音を小さくするのに使う
}
export interface MusicIntensity {
  readonly tideStage: number; readonly suddenDeath: boolean; readonly fog: boolean;
  readonly humansInWater01: number; readonly roundOver: boolean;
  /** ラウンド開始の演出中 (戦いが始まる前)。BGM はベースの根音だけにして、カウントダウンの太鼓と重ねない。 */
  readonly preFight: boolean;
}
export interface AudioEngine {
  unlock(): void;                                   // AudioContext をここで初めて作り、resume する。キー/ポインタのイベントハンドラから同期的に呼ぶ。何度呼んでもよく、失敗しても例外や console 出力を出さない
  isRunning(): boolean;                             // AudioContext が動いているか (false の間は UI に案内を出す)
  setVolumes(bgm: number, se: number): void;        // 各 0〜1
  setSfxGain(scale: number): void;                  // 効果音バス全体の倍率 (UI の音も変わる)。背景の試合の音は playSfx の gain で下げる
  playSfx(id: SfxId, opts?: SfxOptions): void;
  startWater(key: string, pan: number): void;      // 水中のループ音 (splash で始め、recover / extinguish で止める)。key = プレイヤーごと
  stopWater(key: string): void;
  setMusic(mode: MusicMode, seed?: number): void;
  setMusicIntensity(p: MusicIntensity): void;
  setPaused(paused: boolean): void;                 // BGM ローパス 300Hz、場の効果音 (worldBus) を無音に
  primeMusic(sec: number): void;                    // 長い同期処理の前に、BGM の予約を sec 秒先まで済ませる
  setSuspended(hidden: boolean): void;              // タブ非表示
  dispose(): void;
}

