// 見本帳 5: 試合中の HUD の四隅 (枠なし)。四隅から中央へ薄くなる影 + 文字の縁取りで読ませる。
// 四隅のまとまり: 提灯の印 (プレイヤー色)、名前、得点を 1 行、その下に火力バー、その下に灯気バー。
import { PLAYER_COLORS } from '../../config/palette';
import { VIEW_H, VIEW_W } from '../../config/world';
import { COLOR } from '../theme';
import { makeChargeBar, makeCornerShade, makeFlameBar, makeItem, makeKeycaps, makeLanternIcon, makeTitle, makeWave, makeNote } from '../widgets';
import { makeSampleScene } from './galleryBackdrop';
import type { GalleryFrame } from './shared';

const EDGE = 28;
const BAR_W = 250;
const NAMES = ['ひとり目', 'ふたり目', 'CPU 3', 'CPU 4'] as const;
const SCORES = [7, 10, 3, 1] as const;
const FLAME = [100, 62, 18, 80] as const;
const CHARGE = [100, 50, 12, 70] as const;

export const GALLERY_HUD: GalleryFrame = {
  kind: 'gallery',
  name: 'gallery-hud',
  build(scene, root) {
    makeSampleScene(scene, root, false, 640);
    makeCornerShade(scene, root, VIEW_W, VIEW_H);
    const flames: ReturnType<typeof makeFlameBar>[] = [];
    const charges: ReturnType<typeof makeChargeBar>[] = [];
    NAMES.forEach((name, i) => {
      const right = i % 2 === 1;
      const x = right ? VIEW_W - EDGE - BAR_W : EDGE;
      const y = i < 2 ? EDGE : VIEW_H - EDGE - 112;
      const color = PLAYER_COLORS[i] ?? COLOR.text;
      makeLanternIcon(scene, root, x + 16, y + 18, { size: 34, color });
      makeItem(scene, root, x + 40, y, name, { size: 28, color });
      makeItem(scene, root, x + BAR_W, y, `${SCORES[i]}`, { size: 28, originX: 1 });
      flames.push(makeFlameBar(scene, root, x, y + 52, BAR_W));
      charges.push(makeChargeBar(scene, root, x, y + 82, BAR_W));
    });
    makeKeycaps(scene, root, EDGE + BAR_W + 16, EDGE + 18 + 82, ['Q', 'E'], { join: '+', height: 32 });
    makeTitle(scene, root, VIEW_W / 2, 92, '火種あつめ', { size: 56, originX: 0.5 });
    const waves = [0, 1, 2, 3, 4, 5].map((i) => makeWave(scene, root, VIEW_W / 2 - 180 + i * 62, 30, 56, { color: i < 2 ? COLOR.tideDone : i === 2 ? COLOR.tideNext : COLOR.tideTodo, height: 24 }));
    makeNote(scene, root, VIEW_W / 2 + 200, 36, '42 秒');
    return {
      update(t: number): void {
        waves.forEach((w) => w.update(t));
        flames.forEach((f, i) => f.set(FLAME[i] ?? 0, t));
        charges.forEach((c, i) => c.set(CHARGE[i] ?? 0, t));
      },
    };
  },
};
