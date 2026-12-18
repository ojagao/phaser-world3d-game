# プローブの確認結果 (G-9)

実行: `PW_PORT=5181 npx playwright test e2e/probe.spec.ts` (Chromium ヘッドレス、1280×720)。画面でも見られる: `/?probe=1`。
結果は `window.__PROBE__` (`done` / `checks` / `renderer` / `consoleLog` / `images` / `holdPoints` / `glErrors`) と `artifacts/probe-result.json`、`artifacts/probe.png` に出る。

## 実行環境 (重要: 実 GPU の値ではない)

- WebGL レンダラ (`WEBGL_debug_renderer_info`): `ANGLE (Google, Vulkan 1.3.0 (SwiftShader Device (LLVM 10.0.0) (0x0000C0DE)), SwiftShader driver) / Google Inc. (Google)`
- つまりソフトウェア描画。**フレーム時間は実機の目安にならない**。C-2 の「高 1.5倍」を 1.25倍に下げるかどうかの判断は、実機の GPU で `/?probe=1` を開いて `perf` の行を読んで決める (未実施)。
- `setTiledLights(16)` の後 `world.tiledLights === true` (この環境ではタイルドライトが使える)。

## 描画倍率ごとのフレーム時間 (perf。記録のみ)

`all-on` の構成 (影 2048 + glow + タイルドライト + 半透明の水面 + 空 + フォグ + デカール + エミッタ13本 + ライト24灯) で、10フレーム捨てたあとの平均。

| 描画倍率 | 平均フレーム時間 | 測ったフレーム数 | drawCalls |
|---|---|---|---|
| 1.0 | 155.7 ms | 40 | 37 |
| 1.5 | 265.9 ms | 40 | 37 |
| 2.0 | 415.8 ms | 29 (12秒の上限で打ち切り) | 37 |

- SwiftShader の値。実機では桁が違う。`drawCalls` は倍率に依らず 37 (設計の目標「合計130以下」の範囲内。ただしプローブの構成は本番より小さい: メッシュ25、ライト24、エミッタ13)。
- このときの `lightsDropped` は 0、`world.lights.length` は 24、`world.emitters.length` は 13。

## 項目ごとの結果

画素の許容は RGB の距離 60 (E2E の PNG 照合も同じ)。ページ内の判定は WebGL の既定フレームバッファを `readPixels` で読み、E2E は別経路 (スクリーンショットの PNG) で `canvas-frames` / `terrain-uv` / `project-map` を再確認する (`?probe=1&e2e=1&hold=<id>` でその項目の画面を残す)。

| 項目 | 結果 | 設計との差 | 回避策 |
|---|---|---|---|
| `boot-clean` (必須) | ok。起動から30フレームの間、`console.error` / `console.warn` と pageerror は 0 件。Playwright 側で見えた警告は GPU ドライバの `GPU stall due to ReadPixels` 4件だけ (下の「許可リスト」) | なし | なし |
| `canvas-frames` (必須) | ok。`createCanvas` のフレームが、メッシュ (box)、ビルボード、デカール、パーティクルのすべてで期待どおりの色 (色差 0) | なし | なし |
| `height-match` (必須) | ok。500点 (地形の外 330点を含む) の最大誤差 0 (許容 1e-4)。ランダムな高さ配列 (97×97、一様乱数) で `terrain.getHeightAt` と `heightAt` を比べた | なし | なし |
| `terrain-uv` (必須) | ok。Canvas の左上の赤が (−20, −20)、右下の青が (+20, +20) に出た | なし (G-3 のとおり、Canvas の上端が奥 = −z、左端が −x) | なし |
| `project-map` (必須) | ok。描画倍率 1.0 / 1.5 / 0.75 (作成後に `resize` → `setDisplaySize`、World3D の位置を (+7, −5) ずらして揺れの分も含めた) の3通りで、`textureToScreen` で換算した位置の画素が箱の色。さらに `projectToNdc` + `textureToScreen` の結果が `camera.project` の結果と 1px 以内 (差 0.00px) | `Camera3D` の縦横比は World3D のテクスチャの比 (1332/750 = 1.776) で、`CAMERA.play.aspect` の 16/9 (1.7778) とは 0.1% ずれる。この項目では `projectToNdc` に `world.width / world.height` を渡して一致を確認した | 本番の `desiredPlayPose` は 16/9 のままでよい (marginOut 0.84 に対して誤差は無視できる。`graybox` も通った) |
| `emit-at` (必須) | ok。`emitParticle(12, x, y, z)` で指定位置にだけ粒が出て (別の位置は色差 124)、`emitting: false` のエミッタは false のまま、`emitting: true` のエミッタは true のまま | なし | なし |
| `tiled-lights` (必須) | ok。`world.tiledLights === true`、半径4のライト40個を半径18の輪に並べて `lightsDrawn` 40、`lightsDropped` 0 | なし | タイルドライト非対応の GPU では `tiledLights` が false になる (C-4 の代替: `maxLights = 12`、流し灯籠とアイテムのライトなし)。この環境では非対応は再現していない |
| `fog-read` (必須) | ok。濃霧 (C-4 の式 `setFog(0x1c2438, d − 10, d + 28)`、環境光 0x161a2a、月光 0.4) で、距離 22 / 40 / 52 / 64 のどれでも、注視点の unlit のプレイヤー色の箱 (P1 朱) の色差 (フォグ色との) は 175〜176、輝度は 98。通常のフォグでは元の色との色差 0〜1 | なし。フォグ率は式どおり距離に依らず約26%で、判定の基準 (色差60以上、輝度40以上) に対する余裕は大きい | なし |
| `water-order` (必須) | ok。水面の中心をカメラ前方250uに置くと、島の奥側の水上 (水位 + 0.03) の ADD リングの輝度は、水面を消したときの 100% (207.6 / 207.2)。比較として水面を島の中心に置くと 23% に落ちる (リングが水に上書きされる)。`setTextureScroll(+x/8)` で模様が止まる | 符号は設計のとおり (+)。判定は、板を 2u 動かしたときに +0.25 / −0.25 のどちらのスクロールで同じ画素色に戻るかで行った (半周期ずらすと区別できないため) | なし |
| `ring-decal` (必須) | ok。30°の斜面 (`makeTestIsland({ kind: 'ramp', slopeDeg: 30 })`) の上で、glow なし・unlit のリングを毎フレーム `setPosition` + `lookAt(x − nx, y − ny, z − nz)` で動かしても、30フレーム連続で帯の上の点がリングの色 (最大色差 0)。`lookAt` で法線の向きに寝る、という G-8 の手順で正しい | なし | なし |
| `all-on` (必須) | ok。影 2048 + glow + タイルドライト + 半透明の水面 + 空 + フォグ + デカール + エミッタ13本を、描画倍率 1.5 で30フレーム同時に使って console 出力 0 件、`lightsDropped` 0 | なし | なし |
| `graybox` (必須) | ok。円錐の島の四隅 (±16u) の箱4つが、`desiredPlayPose` のカメラ (距離 45.0) で全部画面内に映り、箱の色が見え、頭上のラベル (Text) が箱の真上に接する。「z = +24 に1つ、z = −5 に3つ」(x は 0 / −12 / 0 / 12、足元の y は島の高さ) でも全部映る (距離 47.0) | 設計は箱の足元の高さを指定していない。島の中に埋まらないよう、足元の y は `heightAt` にした (z = −5 の3つは島の上) | なし |
| `perf` (必須。記録のみ) | 上の表。実機の値は未取得 | — | — |
| `sky-moon` (任意) | ok。C-5 の式 (`u = 0.5 + a/2π`、`v = 0.5 − e/π`) の位置に描いた印の方向へカメラを向けると、画面中央に印が来る (u の向きは式のとおり)。影の側と反対側の輝度比 0.15 で、月光 (−0.5, −0.62, 0.6) の影は光の進む向き (−x、+z) に落ちる | なし | なし |
| `sky-swap` (任意) | ok。`setSky` を別のテクスチャへ替えると、空の色差 163、水面の反射 (`setReflection(1)`) の色差 163 | なし | なし |
| `water-look` (任意。目視) | 数値は ok (水位 + 1.2u・半径4のライト直下の水面の輝度 63.8、離れた水面 19.6)。画像は `artifacts/probe-water-look.png` | なし | 見え方の最終判断は目視 (render-stage が確認する) |
| `depth-near` (任意) | ok。`camera.near = 1`、距離60u、高さ差 0.05u の2つの面 (胴と目に相当) が、カメラを ±0.04u 揺らした20フレームでちらつかない | なし | なし |
| `atlas-bleed` (任意) | ok。縁を8px 塗り伸ばしたフレームの球 (距離60u) は縁の欠けなし (16/16)、lathe の継ぎ目 (−z 側をカメラへ向けた) に線なし (5/5)。比較: 塗り伸ばさない場合も 15/16 で、この構成では差が小さい | 塗り伸ばさない場合の欠けは、この条件ではほとんど再現しなかった (表示が小さいほどミップの下位が効くので、実機の遠景では差が出るかもしれない) | 設計どおり、面の模様のフレームは縁を塗り伸ばす (差が小さくても害はない) |
| `atlas-repeat` (任意) | **アトラスのフレームに `setTextureRepeat` するとフレームの外まで巻き込む**。左赤・右青のフレームに `setTextureRepeat(2)` して x = −3, −1, 1, 3 の色を読むと、赤青赤青ではなくアトラス内の他の部分の色 (#36183b など) が出た | 設計は「参考」としていた | アトラスのフレームには repeat を使わない。繰り返す模様 (水面) は単独テクスチャ (`tex-water`) にする (設計どおり) |
| `mipmap` (任意) | ok。1px の市松の平面を遠くから見た輝度の標準偏差が 0.0 (平均輝度 128)。`refresh()` の後も同じ | なし | なし |
| `audio-unlock` (任意) | ok。プローブは `AudioContext` を作らず、AudioContext の警告は 0 件 | パッドのボタンだけで `resume()` が通るかは**未確認** (本プローブは `AudioContext` を作らない。実機で手動確認が必要) | audio モジュールは最初のキー/クリックの中で生成する (D-1 のとおり) |
| `ring-decal-glow` (補助。G-9 の表にない) | glow なしのリング #40ff80、`setGlow(0.4)` のリング #42ff86 (色はほぼ同じ)。ただし下の「落とし穴 1」が出た | 「付けない」という設計の判断を裏づける | デカールに `setGlow` を付けない |

## 落とし穴と設計との差

1. **デカールに `setGlow` を付けた World3D を破棄した後、後から作った World3D が何も描かなくなることがある。** 再現手順 (この環境): `water-order` → `ring-decal` → (デカールに `setGlow(0.4)` を付けた World3D を作って破棄) → 以降に作った World3D は、`camera.project` も `readPixels` も正常に見えるのに、描画結果が背景色だけになる。GL エラーは出ず、コンテキストも失われない。glow の比較 (World3D の `setGlow` とデカールの `setGlow`) を省くと再現しない (どちらが引き金かは切り分けていない)。`ring-decal` だけ、または `ring-decal` → 他の項目、では再現せず、`water-order` が先に走ったときだけ再現した。原因は特定できていない (World3D の描画文脈の再利用の疑い)。設計どおりデカールに glow を付けなければ問題にならない。プローブは `ring-decal-glow` を最後に実行して影響を避けている。**render-actors は、デカールに `setGlow` を付けないこと。また World3D を何度も作り直す設計は避けて、1つを使い回すこと (E-10 のとおり)。**
2. **`readPixels` を使うと、ソフトウェア WebGL で `GL Driver Message (OpenGL, Performance, GL_CLOSE_PATH_NV, High): GPU stall due to ReadPixels` という警告が出る** (最初の3回と「これ以降は出さない」の1回の計4件)。出るのはプローブの画素の読み出しが原因で、本編のゲームループは `readPixels` を呼ばないので出ない。`e2e/helpers.ts` の `ALLOWED_CONSOLE_PATTERNS` には、この文言だけを狭い正規表現で入れた。
3. プローブは `renderer` の `POST_RENDER` の中で、既定のフレームバッファを束ねてから `readPixels` している (予防。別のバッファを読む問題は確認していない)。E2E で画素を調べるなら、`preserveDrawingBuffer: true` (`?e2e=1`) にしてスクリーンショットの PNG を読むのが確実 (`probe.spec.ts` の `hold` の再確認がその例)。
4. `Camera3D` の縦横比は World3D のテクスチャの比 (1332/750)。`desiredPlayPose` の 16/9 との違いは 0.1% で問題にならないが、`projectToNdc` を直接使うコードは `world.width / world.height` を渡すと `camera.project` と一致する (差 0.00px)。
5. 空 (`setSky`) の u の向きと月の位置は C-5 の式のままでよい。水面の `setTextureScroll(+x/8)` の符号も設計のままでよい。

## 許可リスト (`e2e/helpers.ts` の `ALLOWED_CONSOLE_PATTERNS`)

プローブで実際に出た文言だけ。

| 正規表現が当たる文言 | 出所 |
|---|---|
| `[.WebGL-0x…]GL Driver Message (OpenGL, Performance, GL_CLOSE_PATH_NV, High): GPU stall due to ReadPixels` (と末尾に ` (this message will no longer repeat)` が付く版) | SwiftShader 上で、プローブが `readPixels` したとき |

## 実行しなかったもの

- 実 GPU でのフレーム時間 (上記)。
- パッドのボタンだけでの `AudioContext.resume()`。
- Chromium 以外のブラウザ。
- `?e2e=1` を付けない `/?probe=1` は、全項目 ok になることまで手元で確認したが、E2E の spec には入れていない。
