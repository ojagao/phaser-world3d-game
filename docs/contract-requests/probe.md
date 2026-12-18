# probe の契約メモ (波1)

共有ファイルの変更依頼はなし。設計書 (E-5、F-2、G-9、H-2) への反映候補だけ。

1. **所有ファイルの追加**: `src/probe/probeChecks.test.ts` (probeChecks.ts の純関数のテスト。H-1 の表に probe の行が無いので追記してよい)。
2. **`ProbeScene.ts` と `probeChecks.ts` の分担**: probeChecks.ts は phaser を `import type` でしか参照せず、純関数と項目 (後半) を持つ。ProbeScene.ts は Game の生成、画素の読み出し、結果の表示、項目 (前半)。1ファイル800行を超えないよう、2ファイルに収めた。
3. **`window.__PROBE__` の拡張** (F-2 の `{ done, checks }` に追加): `renderer` (レンダラ名)、`consoleLog`、`images` (目視用の dataURL)、`holdPoints`、`glErrors`、`hold`。F-2 の形は崩していない。
4. **URL の補助パラメータ** (`UrlParams` には入れていない。プローブが `location.search` を直接読む): `hold=<id>[,<id>…]` は列挙した項目だけを実行し、最後の項目の World3D を画面に残す (E2E がスクリーンショットの PNG で画素色を再確認するため)。
5. **G-9 の表にない補助項目** `ring-decal-glow` (最後に実行。必須でも任意でもない) と、WebGL コンテキストの喪失を見る `gl-context` (失われたときだけ出る)。
6. **`e2e/helpers.ts` の `ALLOWED_CONSOLE_PATTERNS`**: SwiftShader の `GPU stall due to ReadPixels` だけ。出所は PROBE_RESULTS.md。他の spec の担当者は、自分の spec で別の定型文が出たら、プローブで出たものだけが許可リストに入るという F-2 の規則に従って、出た文言を PROBE_RESULTS.md に追記する依頼を出す。
7. **G-9 `ring-decal` の比較用 glow** はデカールに `setGlow` を付けた World3D を破棄すると、後続の World3D が描かなくなることがあった (PROBE_RESULTS.md の「落とし穴 1」)。G 章の G-8 に「デカールに glow を付けない」の理由として追記してよい。
8. **G-5/G-8 の補足**: アトラスのフレームに `setTextureRepeat` するとフレームの外 (アトラスの他の部分) まで巻き込む (`atlas-repeat`)。
