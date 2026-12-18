# textures からの申し送り (共有ファイルの変更依頼は無し)

設計書 F-10 の公開インターフェースはそのまま。判断した点:

- `tileableNoise2D` に省略可能な第5引数 `periodY` を足した (y 方向もつなぐとき。`tex-water` が使う)。第4引数までの呼び出しは設計どおり。周期は x だけ。
- `atlasLayout.ts` は定数 `ATLAS_SIZE` (1024)、`EXTRUDE_GUTTER` (8) も export する。フレーム同士と外周の間隔は 16px (塗り伸ばし同士がぶつからないため。受け入れ条件は8px以上)。
- 追加の export: `water.ts` の `paintWater()` / `WATER_SIZE`、`sky.ts` の `SKY_SPECS` / `moonUv()`、`terrainTexture.ts` の `tideLevels01()`。いずれも phaser を値 import しない (純粋にテストできる)。
- `paintTerrain` のピクセル中心は ((px+0.5)/size − 0.5) × island.size (設計の式 px/size に半画素のずれを足した、より正確な対応)。`tideLevels01` は島の最大高に対する 0〜1 の潮位。
- `pole` フレームは画像の上端が最も高い位置 (潮位の帯は y = (1 − level) × 256)。render-actors が柱の UV の向きを確認すること。
- `d-scorch` と `d-crack` は暗い色で描いてある (白基調ではない)。`d-splash` / `d-ring` / `ring-*` / パーティクルは白基調。
- 月の位置は `moonUv(NIGHT.moonDir)`、太陽は `moonUv(DAWN.sunDir)` で、どちらも「光の進む向きの逆」にある。u の向きの実機確認は PROBE_RESULTS.md の `sky-moon` が済み。
- 3枚の空は、地平線の手前 7% を地平線の色へ戻す仕上げ (`settleHorizon`) を掛け、地平線の色 = フォグの色を厳密に守っている。
