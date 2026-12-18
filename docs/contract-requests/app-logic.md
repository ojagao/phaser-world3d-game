# app-logic の判断メモ (Wave 3)

共有ファイルは編集していない。F-14 の署名からの差分は、すべて自分の所有ファイルの中の追加 (後方互換)。

- `HudFeedState` に `bubbleAge` / `seen` / `bubblesEnabled` を足した (吹き出しの寿命と「初回のみ」の記録)。初期値は `createHudFeed(bubblesEnabled)`。`bubblesEnabled` は `!save.tutorialDone` で渡す。`EMPTY_HUD_FEED` は無効版。
- `stepHudFeed(feed, events, realDt, curr?)` に省略可の第4引数 `curr` を足した。CPU の判定 (「CPU 消灯!」、CPU に吹き出しを出さない) と「火力が50を切った」吹き出しに使う。integration は `curr` を渡すこと。
- `ComboState` に `victims` を足した (「同じ相手」の判定)。初期値は `EMPTY_COMBO`。
- `FeelCommand.slow.sec` は保持 + 戻しの合計実時間 (1.2 + 0.4)。`requestSlow(clock, scale, sec)` にそのまま渡す。simClock が最後の0.4秒で倍率を 1.0 へ戻す。
- `Session.running` は `curr.phase === 'fight'`。決着後も `stepSession` は進められる (ヒトダマ、水位の演出)。
- `routeFeel` の `state` は「イベントを出した直後の状態」。連続ヒットの時刻 (`state.time`) と、振動の対象 (全員 / 半径7u以内) に使う。
- 潮の上昇中の揺れの下限 0.10 (2.5秒) は `FeelCommand` に載らない。`tideRise` で trauma +0.10 を一度出すだけ。下限を保つなら render-stage 側の仕事。
- 溜め爆ぜと短押しの区別は `burst.charge < 0.001` (短押し)。0.18秒ちょうどで離した溜めは短押し扱いになる。
- ラウンド終了の「◯P の勝ち!」の帯は HUD に積まない (ui の roundEnd 画面が描くため)。HUD の帯は 満ち潮 / サドンデス / 消灯 だけ。
- `requestHitstop` の予算は「実際に増えた停止時間」を積む。直近の合計が 0.18 を超えない (毎秒 0.18 回復するので、長い時間で見れば 0.18 + 0.18 × 経過秒まで止まりうる)。
- `config/feel/impact.ts` と `config/text/hud.ts` の値は変更していない。

## 対応済み (波3 ゲート)

- `hudModel.ts`: 生きている席のヒトダマの吹き出しは `stepHudFeed` で消す (`seen` は残す)。`tagFor` はヒトダマの吹き出しを ghost のときだけ出す。
- `hudModel.ts`: KO ログの寿命を 2 秒 (A-9-1)。消灯の帯の CPU は枠の番号つき (`CPU3`)。`HudPlayer.label` / `HeadTag.label` は変えていない。
- `feelRouter.ts`: `FeelCommand.fovHoldSec` を足した (`EMPTY_FEEL` は 0、`add()` は最大、最後の KO は `FEEL.lastKo.fovHoldSec` = 1.2)。integration は `Stage.kickFov(fov, fovHoldSec)` に渡す。
- 各テストを足した。
