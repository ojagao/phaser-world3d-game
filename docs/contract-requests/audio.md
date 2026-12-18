# audio への契約要望と判断メモ

1. D-2 の `meteorWarn` は 2.2 秒だが、F-9 の受け入れ条件は「効果音は 2 秒以内 (bell と tideRise だけ 3 秒)」。
   後者を優先して 1.95 秒で実装した。2.2 秒にしたい場合は F-9 の例外に meteorWarn を足す (`src/audio/sfx.ts` の `maxSecFor` と `sfxWorld.ts` を直す)。
2. `limiter.ts` の `allowVoice` の `steal` は「奪う発音の endsAt」(呼び出し側が id と endsAt で止める対象を特定する)。F-9 のシグネチャ (`number | null`) のまま。
3. テスト用の偽コンテキスト `src/audio/fakeContext.testutil.ts` を追加した (本番からは import しない)。
4. `playSfx` の `pan` は呼び出し側が計算した値 (-1〜1)。画面 x からの変換 `panFromScreenX(sx)` を `src/audio/engine.ts` に export している。integration が使ってよい。


## 対応済み (Wave 1 ゲート)

レビュー指摘 (audio) を反映した。該当モジュールのテストと `npm run typecheck`、`npm run check:deps`、`npm run build`、全体テスト (terrain.test.ts を除く 30 ファイル / 326 件) が通っている。
