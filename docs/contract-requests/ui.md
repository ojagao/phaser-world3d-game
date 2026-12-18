# ui の契約依頼と判断メモ (Wave 2)

共有ファイルは編集していない。以下は波の切れ目でレビュー担当が反映するか判断するもの。

## 1. flow への前提 (ui が FlowState をどう読むか)

設計書に書かれていないため、次のように読んでいる。flow の実装と食い違うなら flow か ui のどちらかを直す。

- `modeSelect`: `flow.cursor` は A-9 の表の順 (0 = みんなで対戦、1 = ひとり旅、2 = 今日の島、3 = あそびかた、4 = 設定)。
- `journeyMap`: `flow.cursor` は選んだ夜の 0 始まりの添字 (0 = 第1夜)。ui は 0〜5 に丸めて描く。
- `result`: `flow.cursor` は選択肢の添字。選択肢の並びは `format.ts` の `resultOptions` (ひとり旅の勝ち = 次の夜へ(第6夜を除く) / 地図へ / タイトルへ、負け = もう一度(`journey.lives > 0` のとき) / 地図へ / タイトルへ、それ以外 = もう一度 / ロビーへ / タイトルへ)。`JourneyRun.cleared` は「その夜に勝った」、`lives` は負けの減算後の残機として読む。
- `settings` (画面): `flow.cursor` は行の添字 (0 = BGM、1 = SE、2 = 画質、3 = 揺れ、4 = 振動)。ポーズの設定 (`pause.view === 'settings'`) は `pause.cursor` を同じ行の添字として読む。
- `lobby`: `lobby.cursor` は設定行の添字 (0 = チーム分け、1 = CPU の数、2 = CPU の強さ、3 = 目標点、4 = 島)。スロット i の見出しは人間・未参加が `NAMES.player[i]`、CPU が `CPU{i+1}` (スロットの添字 = PlayerId とみなす)。
- `roundIntro` の夜の番号: `flow.journey?.night`、なければ `hud.roundIndex + 1` (hud が無ければ `roundConfig.roundIndex + 1`)。
- `HudModel` は `roundIntro` の間も非 null で渡してほしい (カウントダウンの帯は HUD が描く)。

## 2. UI_TEXT に足したい文言 (キーの追加は共有ファイルと同じ手順のため、いまは `src/ui/theme.ts` の `EXTRA_TEXT` に置いている)

`config/text/ui.ts` の `UI_TEXT` へ移すなら `EXTRA_TEXT` の同名の節を移し、`theme.ts` から消す。

- `modeSelect.howtoDesc` / `settingsDesc` / `hint`
- `lobby.optionHint` / `teamChoice` (個人戦 / 協力 / 2対2) / `cpuAuto`
- `journeyMap.*` (夜の見出し、星、残機の表示、気まぐれ・島・CPU 数の行、大潮の注記、操作ヒント)
- `howto.panelTitles` / `controlsHeader` / `controlRow` など
- `settings.hint` / `back`
- `scoreboard.round` / `fixed` / `teamLine` / `noGain`
- `result.scoreLine` / `best` / `winnerMark` / `awardsHeader` / `noAwards` / `awardLine`
- `pause.hidden` / `owner` / `anyone`

`UI_TEXT` の既存の値は変えていない。

## 3. 判断したこと (設計が決めていない点)

- 得点の内訳の表記は `UI_TEXT.scoreboard.reasons` のまま (`+3 1位  +2 KO`)。設計の例の「+3 勝ち」にしたければ `reasons.first` を「勝ち」に変える (ui の所有値)。
- `tideGaugeSteps(stage, stageCount, warning)` の `warning` は段の分類を変えない (点滅は描画側が行う)。到達した段 (0〜stage) が done、`stage + 1` が next、残りが todo。
- `clampTagToEdge` は (x, y) が縁の内側 (margin を引いた長方形) にあればそのまま返し、外にあるときは画面中心から `edgeAngle` の向きに進んで縁に当たる点を返す。
- `lobbyCardLines` の人間の枠の行: 状態 (もう一度 A で準備OK / 準備OK)、移動、ダッシュ、爆ぜ、(`notice` があれば) 矢印キー無効の注意が最後。CPU は「CPU」と「性格 / 強さ」。未参加は「A で参加」だけ。パッド未接続の人間は状態とパッドの案内。
- 同じ「CPU」が複数いても見分けられるよう、パネル・タグ・KO ログ・結果ではラベルを `CPU3` のように枠の番号つきで出す (`labelWithSlot`)。
- デバッグ表示は左のパネルの下 (y = 196) に置く。ヒント帯と重ならないようにするため。
- `sandbox.ts` は `window.__UI_SANDBOX__` ({ ready, names, index, audit() }) を出す。`audit()` は見えている文字の最小サイズ、折り返し幅の超過、画面外を返す。E2E (`e2e/sandbox-ui.spec.ts`) がこれを使う。
- `format.ts` に設計の4関数のほか、`wrapJa` (日本語の折り返し)、`resultOptions`、`rankOf`、`sortByScore`、`labelWithSlot`、`journeyNightState`、`countHumans`、`pickLabel`、`controlKey` などを置いた (すべて純粋で `format.test.ts` で試験)。

## 4. 値の変更記録

なし (`config/text/ui.ts` は変更していない)。

## 5. 未確認

- 実機のフォントでの見た目 (E2E は Chromium ヘッドレスの既定の日本語フォント)。折り返しは 1 字 = 1em (半角 0.6em) の見積もりに 0.96 の余裕を掛けているので、字幅の広いフォントでは `maxWidth` 付きの文が溢れる可能性がある。
- World3D の画面揺れの上での重ね合わせ (統合は integration の仕事。ui のオブジェクトはすべて `setScrollFactor(0)` で、World3D の中のものを持たない)。


## 対応済み (Wave 2 ゲート)

- `EXTRA_TEXT` の各節を `src/config/text/ui.ts` の `UI_TEXT` へ移した (`hud` は `UI_TEXT.hudExtra`)。中身が空の `lobby.bonfire` と `lobby.padNone` は削除し、使用箇所は `UI_TEXT.lobby.padHint`。`grep -rn EXTRA_TEXT src` は0件。
- `resultOptions('journey', null)` を ['map', 'title'] にして flow と揃え、format.test.ts に1件追加。
- 結果: `npm run typecheck` エラー0、`npm test` 通過、`PW_PORT=5182 npx playwright test e2e/sandbox-ui.spec.ts` 2テスト通過。
