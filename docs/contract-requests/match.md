# match: 判断の記録 (共有ファイルの変更依頼はなし)

設計書が数値や挙動を決めていなかった点の判断。レビューで違うなら match の所有ファイル側で直す。

1. チーム戦の得点: `scores` (添字 = PlayerId) は勝ちチームの全員に +3、KO・道連れは本人に +1。`teamScores` は勝ちチームに +3 を1回だけ、KO・道連れはその人のチームに +1。目標点の判定は `teamScores`。流し灯籠 (`lanternLedger`) は `gains` から作るので、2人チームの勝ちは灯籠6個になる。
2. `leaders`: 得点が0のうちは空。チーム戦は首位チームの全員。同点は全員。
3. 気まぐれの抽選: ラウンド1の「なし」も「同じものは連続しない」に数えるので、ラウンド2は「なし」にならない。抽選は `match.rng` を消費せず `hash2(baseSeed, roundIndex)` で決める (`nextRoundConfig` が MatchState を返さないため)。
4. `fixedRounds` の終了時の `winners` は、同点首位の全員 (得点0なら空)。
5. 称号は同数なら id の小さい方。`survivor` は合計が0より大きいとき。
6. `planTeams`: 人間が0人または5人以上は `ok: false, reason: null`。個人戦のチーム ID は席の ID。
7. `src/sim/match/matchFixtures.test.ts` は他のテストが使う共有データ。`sim/testing.ts` を使うため `*.test.ts` の名前にした (`check:deps` の規則)。
8. `parseSave` は1項目でも不正なら全体を `DEFAULT_SAVE` に戻す (一部だけ救済しない)。


## 対応済み (Wave 1 ゲート)

レビュー指摘 (match) を反映した。該当モジュールのテストと `npm run typecheck`、`npm run check:deps`、`npm run build`、全体テスト (terrain.test.ts を除く 30 ファイル / 326 件) が通っている。
