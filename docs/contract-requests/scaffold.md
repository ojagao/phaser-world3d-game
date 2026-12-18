# scaffold の契約メモ (波0)

共有ファイルの所有者は scaffold 自身なので「変更依頼」ではなく、設計書の曖昧な点を実装でどう決めたかの記録。波の切れ目でレビュー担当が設計書へ反映する。

## 実装で決めた点 (設計書に追記してほしい)

1. **カメラの角度の単位**: `CameraPose.{yaw,pitch,fov}` と `PlayCameraConfig.{pitch,fov}` はすべてラジアン。`config/feel/camera.ts` の `CAMERA.play` もラジアンで持つ。Phaser の `camera.fov` は度なので、render-stage は `pose.fov * 180 / Math.PI` に直して渡す。
2. **`fitPlayCamera` は二分探索ではなく解析解**: 条件 `|a_i − c_a| ≤ k (f_i − c_f)` を満たす最大の `c_f` は、2点ずつの条件 `c_f ≤ (f_i+f_j)/2 − (a_i−a_j)/(2k)` の最小値になる (i = j を含む)。12回の二分探索だと距離で約0.1u の誤差が残り「縁に当たる」テスト (許容 1e-3) を満たせないため。結果は設計書の定義 (全点が入る最大の c_f) と同じ。
3. **`desiredPlayPose` の「間なら変えない」**: 距離は d84〜d75 の間なら現在値のまま、注視点は m=0.75 の解。ただしその組み合わせで全員が内側 marginOut に入らない場合 (注視点の取り方の違い) は m=0.84 の解 (距離 d84) に切り替える。「z=+24 に1人、z=−5 に3人でも全員が内側84%」を常に保証するため。最後に距離を `minDistance`〜`maxDistance` に clamp する。戻り値は「目標の姿勢」で、rate (8 / 1.2 / 6) による平滑化は呼び出し側 (render-stage) が `CAMERA.playRates` を使って行う。
4. **`projectToNdc`**: depth ≤ 0 (カメラの後ろ) のとき x, y は 0 を返す。
5. **潮の段の意味**: `TideState.stage` は 0〜5 で、stage 0 は開始時の水位 (16% × 9)。5回の上昇で stage 5 (84% × 9) に達する。`tideLevelAt(stage)` は範囲外を端の段に丸める。
6. **`main.ts` が探すエクスポート名**: 本編 `app/boot.ts` は `startGame(params)`、sandbox は `start(params)`、プローブ (`probe/ProbeScene.ts`) は `startProbe(params)` または `start(params)` のどちらか。すべて `UrlParams` を受け取る。`?probe=1` のときは boot があってもプローブを起動する。
7. **`makeTestIsland`**: `kind: 'cone'` (既定。山頂高 `peak01` 既定0.9、裾の半径18u)、`'flat'` (全面 `peak01`、既定0.5)、`'ramp'` (x=0 で高さ0.5、+x へ `slopeDeg` (既定30°) で上る。範囲外は0/1で頭打ち)。`IslandData.kind` は 'twin' 固定。spawns は (±6, ±6)。
8. **`scripts/check-deps.mjs` の解釈**: 
   - 設計書 E-2 の表どおり。`config` はどの層からも import 可 (`contracts` を除く)。
   - bots から sim/terrain は `autoplay*.ts` だけ許可 (自動対戦が島を生成するため。F-7 の依存先に sim-terrain がある)。
   - テストファイル (`*.test.ts`) は層の向きを検査しない。ただし phaser の値 import は、テストから値 import で辿れる全ファイルで禁止 (E-2)。`import { type X } from 'phaser'` も値 import として扱う (`verbatimModuleSyntax` では副作用 import として残るため)。
   - 純粋な層 (shared / sim / bots / app の flow・match・app-logic) は `import type` を含め phaser を一切 import できない。
9. **`tsconfig`**: `verbatimModuleSyntax: true` のまま Phaser の型で衝突なく通る (`isolatedModules` へは変えていない)。TypeScript は 7.0.2、vite 8、vitest 5 (npm の最新)。

## 値の変更記録

なし (設計書の値をそのまま定数にした)。

## 対応済み (Wave 0 ゲート)

- check-deps: sandbox の sim/testing と textures の import を許可、sim-root と app-types の向きを検査、E-5 に無いファイルを違反に、テストを本体と同じ層に分類。スクラッチの木で (a)〜(e) を確認し、本物の作業ツリーは OK (43 ファイル)。
- controls.ts: MENU_ALIASES を confirm=Enter / pause=Escape,KeyP の1キー1ボタンに、MENU_PRESS_THRESHOLD=0.6 を追加。
- tuning (INPUT, WHIM)、palette (lantern.maxMeshes)、bots (BOT_INTENT)、text/ui (reasons, nextNight, map)、sim/testing.ts の直書きの置換を反映。config.test.ts にテスト追加。
- 結果: typecheck、check:deps、test (90 件)、build が成功。
