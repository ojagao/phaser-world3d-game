# integration の契約依頼と判断メモ (Wave 4)

共有ファイル (契約、型、設定) は編集していない。手元は設計書どおりの契約で通る。

## 契約・設計書への依頼

1. **E-5 に追加ファイルを足してほしい。** 設計書の所有ファイルだけでは配線を 1 ファイル 400 行以内に収められなかったので、`src/scenes/` に次を足した (`check:deps` は scenes の中のファイル名を検査しない)。
   `runtime.ts` (配線の状態 `Runtime` と `dispatch`)、`sessionControl.ts` (島の生成、黒フェード、タイトル背景の試合、早送り、花火、画質、保存)、`simStep.ts` (sim の1ステップ、演出の振り分け、ヒント用の集計、全員消灯の通知)、`frame.ts` (毎フレームの順序と `advance`)、`debugDeps.ts` (H-3 の口)、`quickStart.ts` と `quickStart.test.ts` (`quickStart` の引数の検証と `MatchConfig` の組み立て。純粋関数)。
2. **花火の定数 `FIREWORK` (6発、0.35秒おき、y 14〜20、広がり 12u) は `src/app/effects.ts` に置いた。** 本来は `config/flow.ts` (flow の所有) か `config/feel/` に置く値。移してもらえれば import を直すだけ。
3. **タイトル背景の効果音の小ささは `setSfxGain(0.25)` ではなく、sim 由来の効果音の `intensity` を 0.25 倍にして実現した。** `setSfxGain` は全体の音量なので、メニューの決定音まで小さくなってしまうため。`?e2e=1` では背景の効果音を出さない (F-15)。
   これを設計書の F-15 の文言に合わせるなら「`setSfxGain` ではなく intensity を下げる」と書き換えてほしい。
4. **`getPerf().meshes` は World3D の `meshes.length` の生の値。** 流し灯籠のメッシュ (プールに最大 72 個、遅延作成) を含む。fullmatch は「増えた分が灯籠の増加 × 3 以内」で検査している。H-2 の「流し灯籠の分を除く」はこの形で満たした、と読んでほしい。

## 設計書にあいまいで、手元で決めた点 (採用してほしい)

- **黒フェードと島の生成**: `startRound` を受けたら黒フェードを `FLOW_TIMING.fade` 秒で閉じ、閉じ切ったフレームで `generateIsland` → `createSession` → `stage.buildIsland` → `actors.buildRound` を実行し、同じ秒数で開ける。`beginFight` と `advance` と `fastForward` はフェードを待たずに予約をすぐ実行する。起動時のタイトル背景はフェードなし。
- **sim を進める条件**: タイトル背景は常に。本編は `beginFight` の後で、画面が `playing` か `roundEnd` の間 (決着後のヒトダマと水位の演出)。ポーズ中、予約の実行待ち、`scoreboard` / `result` では進めない。
- **HUD**: `roundIntro` / `playing` / `roundEnd` で、予約の実行待ちでなく、タイトル背景でないときに `buildHudModel` を呼ぶ。それ以外は `hud: null`。マッチの最初のラウンド (`roundIndex === 0`) で `createHudFeed(!save.tutorialDone)` を作り、以後は使い続ける。
- **灯籠の発表**: `lanternFloat` の `pitchStep` は、その発表の中で何個目か (発表の画面を出ると0に戻る)。タイトル背景は台帳を全部見せる。
- **全員消灯の通知**: 生存中の人間が0人になったフレームに `humansOut` を1回 (ラウンドごと)。`roundEnd` イベントを見たステップで `roundEnded` を1回。早送りで決着した場合も `roundEnded` を1回。
- **ヒントの進行**: 0.25 秒ごとに最初の人間の状態から `simProgress` を流す (`movedDist` は差分)。ヒントが4段まで進んだら流さない。`gusted` は `gustImmune > 0` で判定する。
- **ヒットストップ**: `routeFeel` の結果が `hitstopMs > 0` のステップで、残りのステップ数を `accumulator` に戻して次のフレームへ回す。
- **`?quality=` と `?e2e=1`**: 指定が設定より優先で、画質の自動調整は止まる。`__GAME__.setQuality()` だけは URL の指定を無視して切り替える (shots が高画質を明示できる)。
- **`__GAME__.quickStart`**: 人間は kb1 から順、CPU は `planTeams` の空き席。人間 + CPU が 2 未満なら CPU を足し、4 を超えたら CPU を減らして `console.warn`。人間 0 人でも使える (`planTeams` を通さず全員 CPU の席を作る)。`mode: 'journey'` は第1夜 (`bindings[0] = 'kb1'`)、`'daily'` は `dateKey` の種。
- **`__GAME__.getRound()`** はタイトル背景の試合や予約の実行待ちの間は `null` を返す (本編のラウンドだけ見せる)。
- **島の生成結果のキャッシュ**: 同じ (種類, 種) の島は 6 個まで使い回す (E-4 の例外1と同じ読み取り専用)。
- **日付と種**: `Date` と `Math.random` は `GameScene.create` だけで使う (今日の日付、`?seed=` が無いときの種)。
- **errorTrap**: `console.error` を包んで記録し、元の `console.error` も呼ぶ。記録は100件まで。

## 変更した値

なし (`config/` は編集していない)。

---

## 対応済み (Wave 4 ゲート)

- 依頼 2 (FIREWORK を config へ): 採用。`src/config/integration.ts` へ移動済み (SHAKE_SCALE、ATTRACT、LOOP も同じファイル。effects.ts は再 export しない)。
- 依頼 3 (F-15 の背景の効果音): 設計書の改訂6に合わせ、`SfxOptions.gain` (1発の音量倍率) で下げる形に直した。`src/scenes/simStep.ts` は `gain: ATTRACT.sfxGain` を渡す。`?e2e=1` では背景の効果音を出さない分岐は残した。
- 依頼 1 / 依頼 4: 設計書側の追記事項 (コード変更なし)。
- `simProgress.gusted` は「本人が突風を出したか」(`gust` イベントの `id`) に直した。`quickStart` は bots を直したとき `console.warn` 用の警告を積む。
- 結果: typecheck、check:deps、vitest 全件、build、e2e を実行。詳細は Wave 4 ゲートの報告を参照。
