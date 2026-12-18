# render-stage の契約依頼と判断 (波3)

共有ファイルの変更依頼は無い。設計書 F-11 への追記を希望する点と、設計が決めていなかったことの判断。

## 設計書への追記の希望
- F-11 の所有ファイルに `geometry.ts` (ジオメトリを World3D ごとに 1 度だけ作る補助) と、各純関数のテスト (`atmosphereMath` `lanternLayout` `shake` `cameraScript` `cameraRig` の `*.test.ts`) を足す。
- `cameraRig.ts` (純粋。Phaser に依存しない) は、設計に名前だけあった。中身は `stepRig` (play は `desiredPlayPose` + `smoothPose`、attract / scoreboard / dawn は前のモードから 0.8 秒かけてなめらかに移る) と、`cameraTargets` / `finishFocusPoint` (RenderFrame から枠に入れる点と finish の注視点を求める)。
- `shake.ts` に fov キックの純関数 (`kickFovState` `stepFovKick`) と、潮の上昇中の下限 (`holdFloor`) を置いた。
- `lanternLayout.ts` に `lanternPlacement` (流れ出し 1.5 秒込みの位置) と `lanternBob` を足した。
- `index.ts` は契約の `createStage` のほかに `createDebugStage` を export する (sandbox / E2E 用の `setDistanceOverride`、`waterY`)。`StageOptions` に省略可能な `allowTiledLights` (false でタイルドライト非対応の経路を再現)。
- sandbox: `?tiled=0` (タイルドライト非対応の再現)、`?quality=` (`UrlParams.quality`)。`window.__STAGE_SANDBOX__` に E2E 用の口。

## 設計が決めていなかったことの判断
- 潮の上昇中の揺れの下限 (B-6) は、stage が `tideRise` イベントまたは `tide.riseT` が負から 0 以上になった瞬間に自分で `holdFloor(0.10, 2.5秒)` する。integration は `addTrauma` で下限を送らなくてよい (送っても害はない)。
- 夜明けのフラッシュは `frame.dawn` が 0 から正になった瞬間に始め、半分 (0.25 秒) で空を夜明けの空に替える。`dawn` が 0 に戻ったら空を元に戻す。補間そのものは `frame.dawn` (0〜1) をそのまま使い、3 秒の進め方は integration が持つ。
- 流し灯籠の「増えた分」の判定は、前フレームの台帳の長さとの差。最初のフレームは流さない (すでにある分として並べる)。プールの割り当ては `ledgerIndex % 72`、ライトは `ledgerIndex % 24`。
- 周回するモード (attract / scoreboard / dawn) の注視点は島の中心 (0, 2, 0)。
- 遠景の岩柱 5 本は IslandData に位置が無いので `island.seed` から決める (原点から 45〜70u、スケール 3〜5、足元を y = −2 に沈める)。
- かがり火は `lit` が false か、水位が台の足元 + 0.9u を超えたら炎とライトを隠す。葦は水位が地面以上になったら隠す。
- 予告の水面は設計どおり 60×60 の ADD の板なので、カメラを引くと板の縁が見える。気になるなら F-11 で板を大きくするか縁をぼかす (波5)。

## 検証でわかったこと
- 濃霧の夜の地面は、灯りが無いところでは元から暗い (環境光 0x161a2a、月光 0.4)。画面中央の「地面の画素」とフォグ色の色差は、霧の影響ではなくライト不足で 16〜25 になる。そのため sandbox の E2E は注視点にプレイヤーの代わりの目印 (発光する箱 + 半径 5 のライト) を置いて測る。本編ではプレイヤーのライトがあるので同じ確認ができる (integration の E2E で再確認すること)。
- `drawCalls` は画質「高」、流し灯籠 80 (表示 72)、かがり火 6、actors 抜きで 30 (影パス、glow パス込み)。`lightsDrawn` 12、`lightsDropped` 0 (SwiftShader)。
