export type PlayerId = 0 | 1 | 2 | 3;
export type TeamId = 0 | 1 | 2 | 3;

export interface Vec2 { readonly x: number; readonly z: number }      // 地面の平面。y は上
export interface Vec3 { readonly x: number; readonly y: number; readonly z: number }
export interface Circle { readonly x: number; readonly z: number; readonly r: number }

/** 1ステップ分の入力。人間も bot もこの形だけを出す。 */
export interface PlayerInput {
  readonly moveX: number;   // −1〜1。画面右が +
  readonly moveZ: number;   // −1〜1。画面下 (手前) が +。画面上は −z
  readonly dash: boolean;   // A を押している間 true。押下の瞬間はラッチされ、保持が既に切れていても次の1ステップだけ true になる (E-3)
  readonly burst: boolean;  // B を押している間 true (ラッチは dash と同じ)
}

export type IslandKind = 'twin' | 'crescent' | 'atoll';   // ふたご山 / みかづき / 環礁
export type WhimKind = 'none' | 'fog' | 'meteor';
export type BotLevel = 'easy' | 'normal' | 'hard';
export type BotStyle = 'rusher' | 'camper' | 'opportunist';
export type GameMode = 'versus' | 'journey' | 'daily';
export type TeamMode = 'ffa' | 'humansVsCpu' | 'pairs';

export interface IslandData {
  readonly kind: IslandKind;
  readonly seed: number;
  readonly size: number;         // = ISLAND_SIZE (48)
  readonly maxHeight: number;    // = TERRAIN_HEIGHT (9)
  readonly cols: number;         // = GRID (97)
  readonly rows: number;         // = GRID (97)
  /** rows*cols 個。0〜1。index = row*cols + col。row 0 = 最小 z、col 0 = 最小 x。生成後は書き換えない。 */
  readonly heights: Float32Array;
  readonly center: Vec2;         // 闘技場の中心 (カメラの寄せ先、最初のアイテム)
  readonly summit: Vec2;         // 最高点
  readonly spawns: readonly Vec2[];    // 4
  readonly bonfires: readonly Vec2[];  // 6
  readonly rocks: readonly Circle[];   // 6
  readonly reeds: readonly Vec2[];     // 90 (装飾)
  readonly poles: readonly Vec2[];     // 4 (装飾)
}

/** 加護用の倍率。既定はすべて 1。 */
export interface PlayerMods {
  readonly dashCooldownMul: number;
  readonly knockbackTakenMul: number;
  readonly moveSpeedMul: number;
  readonly flameRegenMul: number;
}

export interface ParticipantSpec {
  readonly id: PlayerId;
  readonly team: TeamId;
  readonly isBot: boolean;
  readonly botLevel: BotLevel;   // isBot のときだけ意味を持つ
  readonly botStyle: BotStyle;
  readonly mods: PlayerMods;
}

export interface RoundConfig {
  readonly seed: number;
  readonly roundIndex: number;             // 0 始まり
  readonly islandKind: IslandKind;
  readonly whim: WhimKind;
  readonly tideInterval: number;           // 秒。通常18、大潮14
  readonly participants: readonly ParticipantSpec[];   // 2〜4
  readonly leaderIds: readonly PlayerId[]; // マッチの現在の首位 (流星の標的用)。いなければ空
  readonly botGustInterval: number;        // CPU のヒトダマの突風の間隔 (秒)。通常2.5、ひとり旅4。人間は常に2.5
}

export type PlayerAction =
  | 'idle'          // 通常。移動できる
  | 'dash'
  | 'waterSkip'
  | 'burstStartup'  // 短い爆ぜの予備動作
  | 'recover'       // 後隙、着地硬直
  | 'hitstun'
  | 'superWindup'  // 奥義の構え (動けない。攻撃を受けると中断)
  | 'superRelease'; // 奥義の発動から後隙まで (最初の SUPER.invuln 秒は無敵)

export interface PlayerRoundStats {
  readonly kos: number;
  readonly assists: number;
  readonly hitsDealt: number;
  readonly clashes: number;
  readonly waterEntries: number;
  readonly waterRecoveries: number;
  readonly damageTaken: number;
  readonly surviveTime: number;
  readonly embers: number;    // 拾った火種の数
  readonly snuffs: number;    // 吹き消しで取った KO の数
  readonly supers: number;    // 奥義を発動した回数
}

export interface GhostState {
  readonly x: number; readonly z: number;
  readonly vx: number; readonly vz: number;
  readonly gustCd: number;
  readonly assisted: boolean;     // このラウンドで道連れ点を得たか
}

export interface PlayerState {
  readonly id: PlayerId;
  readonly team: TeamId;
  readonly isBot: boolean;
  readonly mods: PlayerMods;
  readonly alive: boolean;          // false = 消灯済み (ghost が非 null)
  readonly x: number; readonly z: number;
  readonly y: number;               // 足元のワールド y (= 足場の高さ + lift)
  readonly lift: number;            // 足場 (地面。水中なら水位 − 0.45) からの高さ。0 = 接地 (B-1)
  readonly vx: number; readonly vz: number; readonly vy: number;
  readonly grounded: boolean;       // lift === 0
  readonly facing: number;          // ラジアン。Mesh3D.rotationY と同じ規約。前方 = (−sin f, −cos f)
  readonly flame: number;           // 0〜100。0 以下で消灯 (吹き消し)
  readonly charge: number;          // 灯気 0〜100。段は chargeLevel (players.ts)
  readonly action: PlayerAction;
  readonly actionT: number;         // その action に入ってからの秒
  readonly dashDirX: number; readonly dashDirZ: number;
  readonly dashCd: number;          // 残り秒
  readonly burstCd: number;         // 残り秒
  readonly hitstunT: number;        // 操作不能の残り秒。action が 'hitstun' (被弾硬直) と 'recover' (後隙、着地硬直) の両方で使う
  readonly bufferedDash: number;    // 入力バッファの残り秒
  readonly bufferedBurst: number;
  readonly prevDash: boolean;       // 前ステップの入力 (押下の瞬間を取るため)
  readonly prevBurst: boolean;
  readonly inWater: boolean;
  readonly drown: number;           // 0〜DROWN_MAX
  readonly waterSkipReady: boolean;
  readonly fireworkDash: boolean;   // 花火玉を持っている
  readonly lastLandX: number; readonly lastLandZ: number;   // 最後に陸にいた位置
  readonly lastHitBy: PlayerId | null; readonly lastHitAt: number;     // sim 時刻
  readonly lastGustBy: PlayerId | null; readonly lastGustAt: number;
  readonly gustImmune: number;      // 突風が効かない残り秒 (突風を受けると 1.5)
  readonly sinceDamage: number;     // 最後の被弾からの秒
  readonly eliminatedAt: number | null;
  readonly ghost: GhostState | null;
  readonly stats: PlayerRoundStats;
}

export interface TideState {
  readonly stage: number;           // 0〜5。上がり切った段
  readonly level: number;           // 現在の水位 (ワールド y)
  readonly fromLevel: number; readonly toLevel: number;   // 上昇中の補間の両端。上昇開始の tick で更新する (警告中はまだ前の値)
  readonly riseT: number;           // 上昇開始からの秒。上昇中でなければ −1
  readonly nextRiseAt: number;      // 次の上昇開始の sim 時刻。もう無ければ Infinity
  readonly warning: boolean;        // 上昇の4秒前から上昇開始まで
  readonly previewLevel: number | null;   // 警告開始の tick から上昇完了まで「次の水位」。それ以外は null。予告の水面、HUD、bot が使う
  readonly suddenDeath: boolean;
  readonly suddenDeathAt: number;   // サドンデス開始の sim 時刻 (未定なら Infinity)
}

export interface BonfireState { readonly id: number; readonly x: number; readonly z: number; readonly groundY: number; readonly lit: boolean }
export type ItemKind = 'oil' | 'firework';
export interface ItemState { readonly id: number; readonly kind: ItemKind; readonly x: number; readonly z: number; readonly groundY: number; readonly age: number }
export interface EmberState { readonly id: number; readonly x: number; readonly z: number; readonly groundY: number; readonly value: number; readonly big: boolean; readonly age: number; readonly ttl: number | null }
export interface EmberWarnState { readonly id: number; readonly x: number; readonly z: number; readonly groundY: number; readonly t: number }   // 大火種の予告。t = 予告開始からの秒
export interface MeteorState { readonly id: number; readonly x: number; readonly z: number; readonly groundY: number; readonly t: number; readonly radius: number }   // t = 予告開始からの秒。radius = 爆発半径 (3.6 または 2.2。予告開始時に決まる)

export interface RoundState {
  readonly config: RoundConfig;
  readonly island: IslandData;
  readonly tick: number;
  readonly time: number;                   // 秒 (≒ tick × SIM_DT。前の time + dt の累積。時刻の比較は 1e-9 の許容誤差で行う)
  readonly phase: 'fight' | 'ended';
  readonly players: readonly PlayerState[];   // 参加者だけ。id の昇順。添字で引かない (getPlayer を使う)
  readonly tide: TideState;
  readonly bonfires: readonly BonfireState[];
  readonly items: readonly ItemState[];
  readonly meteors: readonly MeteorState[];
  readonly embers: readonly EmberState[];
  readonly emberWarns: readonly EmberWarnState[];
  readonly emberRng: number;               // 火種専用の乱数 (items、流星の乱数列を動かさないため分ける)
  readonly nextEmberAt: number;            // 次の小火種の補充の sim 時刻
  readonly nextBigWarnAt: number;          // 次の大火種の予告の sim 時刻。もう出ないなら Infinity
  readonly bigCount: number;               // 予告した大火種の数
  readonly nextItemAt: number;
  readonly nextMeteorAt: number;           // 流星の夜以外は Infinity
  readonly nextEntityId: number;
  readonly rng: number;                    // シード付き乱数の内部状態
  readonly endedAt: number | null;
  readonly ranking: readonly (readonly PlayerId[])[];   // 決着後。[1位の組, 2位の組, …]
}

export type SimEvent =
  | { readonly type: 'dashStart'; readonly id: PlayerId; readonly x: number; readonly y: number; readonly z: number; readonly dirX: number; readonly dirZ: number; readonly firework: boolean }
  | { readonly type: 'waterSkip'; readonly id: PlayerId; readonly x: number; readonly z: number; readonly dirX: number; readonly dirZ: number }
  | { readonly type: 'dashHit'; readonly attacker: PlayerId; readonly victim: PlayerId; readonly x: number; readonly y: number; readonly z: number; readonly dirX: number; readonly dirZ: number; readonly power: number }   // power = 吹き飛び倍率を 0〜1 に正規化
  | { readonly type: 'clash'; readonly a: PlayerId; readonly b: PlayerId; readonly x: number; readonly y: number; readonly z: number }
  | { readonly type: 'burst'; readonly id: PlayerId; readonly x: number; readonly y: number; readonly z: number; readonly radius: number }
  | { readonly type: 'burstHit'; readonly attacker: PlayerId; readonly victim: PlayerId; readonly x: number; readonly y: number; readonly z: number; readonly power: number }
  | { readonly type: 'land'; readonly id: PlayerId; readonly x: number; readonly y: number; readonly z: number; readonly speed: number }
  | { readonly type: 'splash'; readonly id: PlayerId; readonly x: number; readonly z: number; readonly waterY: number }
  | { readonly type: 'recover'; readonly id: PlayerId; readonly x: number; readonly z: number }
  | { readonly type: 'extinguish'; readonly id: PlayerId; readonly x: number; readonly z: number; readonly waterY: number; readonly by: PlayerId | null; readonly assistBy: PlayerId | null; readonly landX: number; readonly landZ: number; readonly last: boolean; readonly cause: 'water' | 'snuffed' }   // last = この消灯でラウンドが決着した
  | { readonly type: 'tideWarning'; readonly stage: number; readonly toLevel: number }
  | { readonly type: 'tideRise'; readonly stage: number; readonly toLevel: number }
  | { readonly type: 'suddenDeath' }
  | { readonly type: 'bonfireOut'; readonly id: number; readonly x: number; readonly y: number; readonly z: number }
  | { readonly type: 'itemSpawn'; readonly id: number; readonly kind: ItemKind; readonly x: number; readonly y: number; readonly z: number }
  | { readonly type: 'itemPickup'; readonly id: number; readonly kind: ItemKind; readonly by: PlayerId; readonly x: number; readonly y: number; readonly z: number }
  | { readonly type: 'itemLost'; readonly id: number; readonly x: number; readonly y: number; readonly z: number }
  | { readonly type: 'meteorWarn'; readonly id: number; readonly x: number; readonly y: number; readonly z: number; readonly radius: number }
  | { readonly type: 'explosion'; readonly source: 'firework' | 'meteor'; readonly by: PlayerId | null; readonly x: number; readonly y: number; readonly z: number; readonly radius: number; readonly inWater: boolean }
  | { readonly type: 'explosionHit'; readonly victim: PlayerId; readonly by: PlayerId | null; readonly power: number }
  | { readonly type: 'gust'; readonly id: PlayerId; readonly x: number; readonly z: number; readonly radius: number; readonly hits: number }
  | { readonly type: 'emberSpawn'; readonly id: number; readonly x: number; readonly y: number; readonly z: number; readonly big: boolean }
  | { readonly type: 'emberWarn'; readonly id: number; readonly x: number; readonly y: number; readonly z: number }
  | { readonly type: 'emberPickup'; readonly id: number; readonly by: PlayerId; readonly value: number; readonly big: boolean; readonly x: number; readonly y: number; readonly z: number; readonly charge: number }   // charge = 拾った後の灯気
  | { readonly type: 'emberDrop'; readonly from: PlayerId; readonly id: number; readonly x: number; readonly y: number; readonly z: number; readonly value: number }
  | { readonly type: 'emberLost'; readonly id: number; readonly x: number; readonly y: number; readonly z: number }
  | { readonly type: 'chargeLevel'; readonly id: PlayerId; readonly level: 0 | 1 | 2 | 3; readonly up: boolean }
  | { readonly type: 'lowFlame'; readonly id: PlayerId }   // 火力が風前の灯 (FLAME.lowWarn) を下回った瞬間
  | { readonly type: 'superWindup'; readonly id: PlayerId; readonly x: number; readonly y: number; readonly z: number; readonly radius: number }
  | { readonly type: 'superCancel'; readonly id: PlayerId }
  | { readonly type: 'superRelease'; readonly id: PlayerId; readonly x: number; readonly y: number; readonly z: number; readonly radius: number }
  | { readonly type: 'superHit'; readonly attacker: PlayerId; readonly victim: PlayerId; readonly x: number; readonly y: number; readonly z: number; readonly power: number }
  | { readonly type: 'roundEnd'; readonly ranking: readonly (readonly PlayerId[])[]; readonly winnerTeam: TeamId | null };

export interface StepResult { readonly state: RoundState; readonly events: readonly SimEvent[] }

// ---- マッチ (得点) ----
export interface RoundPreset { readonly islandKind: IslandKind; readonly whim: WhimKind; readonly tideInterval: number; readonly seed: number }

export interface MatchConfig {
  readonly mode: GameMode;
  readonly teamMode: TeamMode;
  readonly goal: number;                         // 先取点。fixedRounds があるときは使わない
  readonly fixedRounds: number | null;           // 今日の島 = 3、ひとり旅 = 1、対戦 = null
  readonly participants: readonly ParticipantSpec[];
  readonly islandChoice: IslandKind | 'random';
  readonly baseSeed: number;
  readonly presets: readonly RoundPreset[] | null;   // ひとり旅など、ラウンド内容を固定するとき。roundIndex が長さ以上なら最後の要素を使う
  readonly whimOverride: WhimKind | null;        // null 以外なら全ラウンドの気まぐれをこれにする (デバッグ、スクリーンショット用)
  readonly rubberBand: boolean;
}

export interface ScoreGain { readonly id: PlayerId; readonly reason: 'first' | 'second' | 'ko' | 'assist'; readonly points: number }

export interface RoundSummary {
  readonly roundIndex: number;
  readonly islandKind: IslandKind;
  readonly whim: WhimKind;
  readonly duration: number;
  readonly ranking: readonly (readonly PlayerId[])[];
  readonly winnerTeam: TeamId | null;
  readonly gains: readonly ScoreGain[];
  readonly stats: readonly (PlayerRoundStats | null)[];   // 添字 = PlayerId。不参加は null
}

export interface MatchState {
  readonly config: MatchConfig;
  readonly roundIndex: number;               // 次に遊ぶラウンド (0 始まり)
  readonly scores: readonly number[];        // 添字 = PlayerId (長さ4)
  readonly teamScores: readonly number[];    // 添字 = TeamId (長さ4)
  readonly history: readonly RoundSummary[];
  readonly lastWhim: WhimKind;
  readonly nextWhimOverride: WhimKind | null;    // 次の1ラウンドだけ気まぐれを固定する (debugSetWhim)。scoreRound で null に戻る
  readonly lanternLedger: readonly PlayerId[];   // 得点が入った順 (流し灯籠)
  readonly finished: boolean;
  readonly winners: readonly PlayerId[];     // チーム戦なら勝ちチームの全員
  readonly rng: number;
}

export type AwardId = 'mostKo' | 'survivor' | 'recoverer' | 'clasher' | 'ghost' | 'snuffer' | 'collector';   // 押し出し名人 / しぶとい灯 / 水切り名人 / 相殺職人 / 道連れ上手 (A-8) / 吹き消し名人 / 火種あつめ名人 (改訂9)
export interface Award { readonly id: AwardId; readonly playerId: PlayerId; readonly value: number }
