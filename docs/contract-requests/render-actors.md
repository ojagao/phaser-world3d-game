# render-actors からの申し送り (共有ファイルの変更依頼は無し)

設計書 F-12 の公開インターフェース (`createActors`、`poseMath.ts` の関数、`sandbox.ts` の `start`) はそのまま。値 (`config/feel/{particles,pose,decals}.ts`) は変更していない (値の変更記録なし)。

## 追加したファイル (所有ディレクトリ `src/render/actors/` の中。E-5 の一覧に足してほしい)

- `actorsCtx.ts` (部品の束と間隔タイマー)、`playersUpdate.ts` (毎フレームのプレイヤー更新)、`worldTypes.ts` (型の別名と `ensureLathe` など)
- `sandboxScript.ts` (sandbox の台本。純粋。`sim/testing.ts` を import しないので check:deps の sandbox 例外に頼らない)
- テスト: `poseMath` `fxRouter` `playerAnim` `decals` `effects` (rings / flashes / meteors の純関数) `sandboxScript` `actors` (偽の World3D で `createActors` を通す)
- `fakeWorld.testutil.ts` (node で動く偽の World3D。phaser は import しない)

## 設計書の公開インターフェースに足したもの (互換)

- `PoseTransient.sinceDeath?: number` (消灯からの実時間秒。消灯の沈みに使う。省略時は沈み切った扱い)。`poseMath.ts` の追加 export: `smoothRate` `victoryMotion` `blinkScale` `playerSlots` `PLAYER_IDS`。
- `createActors` は `Actors` に `debug()` を足した `ActorsHandle` を返す (テストと sandbox が、モデルの位置、リングの表示、戦いの跡の数を読む窓)。`Actors` 契約としては変わらない。
- `fxRouter.ts` は純粋な計画 (`planFx(event, ctx) → FxCommand[]`、`FX_EVENT_TYPES`、`advanceCadence`)。型 `{ [K in SimEvent['type']]: … }` で、SimEvent に種類が増えたらここが型エラーになる。

## 判断した点 (設計書が沈黙)

- **ライトのちらつき**: 火力 30 未満で ±25% 以内にちらつくのは「強度」だけ。半径は火力と濃霧だけで決まる (テスト項目の「火力 5 で半径 3.675」が揺れないため)。振幅は火力 30 → 25 で 0 → ±25% に直線で上げる。
- **`lightParams` の濃霧**: `curr.config.whim === 'fog'` を見て +1.5 を足す。
- **`computePose` は状態と実時間だけの関数** (平滑化は `playerAnim` が `smoothRate` で行う)。着地、被弾、消灯、ダッシュ中、溜め中は目標をそのまま使い、それ以外は rate 14 (上昇中は 20) で追従。`footPhase` は `playerAnim` が速度で積分した値を使う (`computePose` の値は速度が変わると跳ぶ)。
- **被弾の潰れ**: pose に向きの情報が無いので、吹き飛び方向 (0.75) ではなく y を 0.75、xz を 1.1 倍にした。向きは rollZ の符号 (hitDirX) にだけ使う。
- **ヒットストップの震え**: 直近の命中の当事者 (dashHit / burstHit の両者、clash の両者、explosionHit の被弾者) の pose コンテナを ±0.05u ずらす。`frame.frozen` が false になると止まる。
- **足元の印**: `inWater` または足元の地面高 < 水位 のとき水中リング、それ以外は足元リング。空中でも足元リングは真下の地面に置く。消灯後はどちらも出さない。
- **衝撃波リング**: 爆ぜ (半径 = `radius`、プレイヤー色)、相殺 (白、半径 3)、カウンター (小)、爆発 (`radius`、攻撃側の色)、ヒトダマの突風 (淡い青、`RINGS.gustScale`)。短い爆ぜにも出す。閃光は溜め c ≥ 0.3 の爆ぜだけ (ひびと同じ条件)。
- **イベントに無い演出を足した**: 水切り = `splash` 8、アイテム出現 = `spark` 6、アイテムの水没 = `splash` 6、爆ぜの命中 = `spark` 6 (B-8 の表に無いが、何も出ないと手触りが欠けるため)。
- **かがり火**: 台と炎は render-stage。actors は回復の輪 (点灯中だけ表示) と ember (炎の上 +2.3u) と、消えたときの steam を受け持つ。
- **ヒトダマ**: 位置は地面または水面 + 1.6 + ゆらぎ。プレイヤーのライトはヒトダマに付け替える (`stopFollow`、半径 `LIGHTS.player.ghostRadius`)。次のラウンドの `buildRound` で本体に戻す。
- **アイテムのライト**: 画質「低」またはタイルドライト非対応 (`world.tiledLights === false`) では作らない。「高」「中」では最初にアイテムが出たときに作る (プール 2)。`setQuality('low')` で隠す。
- **勝利**: `frame.cameraMode === 'finish'` かつ `curr.phase === 'ended'` の生存者を、ジャンプと 3 秒ごとの 1 回転で動かす。花火は `launchFirework` が 1 発ずつ (70 粒 + 閃光)。0.35 秒間隔で 6 発にするのは integration。
- **`buildRound`**: 戦いの跡を全部 destroy し、プールを隠し、モデルを id のスロットに割り当て直す。`update` が先に呼ばれたときは `curr` で自動的に `buildRound` する。

## integration への注意

- `buildRound(state)` をラウンドの開始ごとに呼ぶこと (CPU の破線リングと、不参加のモデルの非表示はここで決まる)。
- World3D はゲーム全体で 1 つを使い回し、デカールに glow を付けない (G-8 の落とし穴)。`destroy()` は `createActors` が作ったメッシュ、ライト、エミッタだけを片付ける (World3D 自体は壊さない)。
- 実時間 `realDt` は 0.1 秒で頭打ちにして使っている。`paused` と `setPaused(true)` のどちらでも何も動かさない。

## 確認した範囲と、していない範囲

- 偽の World3D のテストで確認: エミッタ 13 本、ラウンドをまたいでメッシュ・ライト・エミッタが増えない、戦いの跡 40 枚以内と水没で破棄、デカールに `setGlow` なし、足元リングに `setAlpha` なし、リングの排他、id スロット、補間、一時停止、画質。
- 実ブラウザ (Chromium、ソフトウェア描画、画質「低」) で確認: `e2e/sandbox-actors.spec.ts` の 3 件。水中の状態で、輪の上の画素が朱に近い (最良の点 `(255, 96, 54)` と朱 `(255, 85, 51)`)。
- 未確認: 実 GPU のフレーム時間、画質「高」「中」での見た目、タイルドライト非対応 GPU でのフォールバック、濃霧の夜での見え方 (render-stage との結合後)、パッドや実際の SimEvent の列での通し (integration 後)。
- sandbox の島 (`makeTestIsland` の円錐) には平らな場所が無いので、回復の輪 (6u の平面) は斜面で一部が地面に隠れて弧に見える。本番の島ではかがり火の足元を平らにしてある前提。

## 対応済み (波3 ゲート)

- `fxRouter.ts`: 突風の `wisp` と衝撃波リングの高さを「地面か水面の高い方 + 1.2」にした (ヒトダマ本体と同じ基準)。テストを足した。
