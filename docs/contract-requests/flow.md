# flow の契約依頼と判断メモ (Wave 2)

共有ファイルは編集していない。手元は E-9 の契約どおりで通る。

## 契約への依頼

1. **`FlowState.seed: number` を足してほしい (E-9)。**
   `createFlow(save, dateKey, seed)` の seed は、ひとり旅の開始、対戦の「もう一度」など、後から試合を作るときにも要る。
   FlowState に置き場が無いので、手元では `createFlow` が返す状態に実行時だけ `seed` を載せ (`flowMenus.ts` の `SeededFlowState`)、
   `seedOf(state)` が `hash2(seed, save.totals.matches)` で試合ごとの種を作る。`seed` が無い状態 (テストが手で組んだ状態) では `dailySeed(dateKey)` を使う。
   契約に足してもらえれば `SeededFlowState` を消せる。
2. **`HintState` にタイマーのフィールドがほしい (例 `warnT: number`)。**
   A-11 の4つ目のヒントは「最初の満ち潮の警告から4秒」。手元では段 3 のあいだだけ `movedDist` を秒のタイマーに流用している
   (0 = 警告待ち、0 より大きい = 警告後の経過秒)。段 3 では距離を使わないので動作に問題は無いが、読みにくい。

## 設計書にあいまいで、手元で決めた点 (採用してほしい)

- `simProgress.movedDist` は「前回のイベントからの移動距離 (差分)」として足し込む。累計を送る実装だと過大になるので、integration は差分を送る。
- `journeyMap` の `cursor` = 選んでいる夜 − 1 (0〜5)。ui はこれに合わせて描く。
- モード選択の項目順は `['versus', 'journey', 'daily', 'howto', 'settings']`、cursor はその添字。
- ポーズメニューの項目順は `['resume', 'howto', 'settings', 'lobby', 'title']` (`PAUSE_ITEMS`)。サブ画面 (`view: 'howto' | 'settings'`) では `pause.cursor` が設定の行。
- 結果画面の選択肢は `resultOptions(state)` (flowMatch.ts) の順。cursor はその添字。
  対戦・今日の島 = もう一度 / ロビーへ / タイトルへ。ひとり旅の勝ち = 次の夜へ (第6夜は無し) / 地図へ / タイトルへ。負け = もう一度 (残機があるとき) / 地図へ / タイトルへ。
  結果で「戻る」(B、Escape) は、地図があれば地図、無ければロビー。
- ロビー設定の行 (cursor): 0 チーム分け、1 CPU の数、2 CPU の強さ、3 目標点、4 島。協力・2対2では CPU の数の行を飛ばし、今日の島では目標点と島の行を飛ばす。
  値は端で止まる (回らない)。行は上下で回る。協力は人間3人以上のとき値の選択肢から外す。
- ロビーで人間1人のとき、CPU の数に 0 を選んでも CPU が1体残る (`planTeams` が合計2体以上にするため)。`options.botCount` は希望数のまま残る。
- ロビーの Escape (キーボードの `pause`) は、他の人が参加していてもモード選択へ戻る。B は1段ずつ戻る。
- ロビーに入った直後は誰も参加していない (モード選択の決定を押したデバイスも自動では参加しない)。
- 参加したデバイスは空いている (または CPU の) 最小の席に入る。以後の CPU は `planTeams` どおり空いている最小の id に再配置される。
- 設定を変える、参加する、準備OKを押す、取り消すたびに、カウントダウンは `lobbyCountdown` からやり直し。準備OKでなくなれば止まる。
- `soloKeyboard` effect は、画面が変わったときか、値が変わったときだけ出す (同じ値のまま同じ画面なら出さない)。
- ポーズ: パッドが外れた人が同じ index で戻ってきて、決定か Start を押すと復帰する (再接続のイベントは契約に無いため、押下で判断)。
  ポーズ中の切断やタブ非表示は無視する。`roundIntro` / `scoreboard` ではポーズしない。
- ひとり旅の `skipRound` は無視する (自動の早送りだけ)。
- 星と最高夜は、勝ったとき (最高夜) と、夜ごとの最高値を超えたとき (星) だけ更新する。累計の `totals.matches` と `totals.kos` は、全モードで result に入るときに1回だけ足す。
- 今日のベストは、人間が1人のときだけ更新する。同じ日付で点が上回るか、その日の記録が無いときに `newDailyBest: true`。
- 気まぐれ `debugSetWhim` は `setNextWhim` を呼ぶだけ。`scoreRound` で解除されるので、効くのは「ラウンド終了の後 (roundEnd / scoreboard) に送ったとき」の次のラウンド。
- ヒントの状況フラグ (`shownWater` など) は、条件が初めて起きたときに true にする (表示の長さの管理は ui 側)。`tutorialDone` が true の保存データでは最初から全部 true / 4段。
- 試合の音楽 `battle` は試合の最初の roundIntro で一度だけ出す (2ラウンド目以降は出さない)。`fastIntro` のときは `go` の効果音も出さない。

## 値の変更記録

`config/flow.ts` の値は変更していない。


## 対応済み (Wave 2 ゲート)

- 依頼1 (`FlowState.seed`): 対応済み。`FlowState` に `seed` を追加し、`SeededFlowState` と `dailySeed` へのフォールバックを削除した。
- 依頼2 (`HintState.warnT`): 対応済み。段3のタイマーを `warnT` に替え、`movedDist` の流用をやめた。`simProgress.movedDist` は差分であることをコメントに明記。
- 結果: `npm run typecheck` エラー0、`npm test` 全体が通過 (58ファイル 674テスト)。
