// 見本帳 4: 部品の一覧 (文字の 3 段、横罫、キーキャップ、バー、印)。3D の島の上に重ねて、枠が無くても読めるかを確かめる。
import { PLAYER_COLORS } from '../../config/palette';
import { VIEW_H, VIEW_W } from '../../config/world';
import { COLOR } from '../theme';
import {
  colX, makeChargeBar, makeFlameBar, makeHintBar, makeIcon, makeItem, makeKeyCross, makeKeycaps, makeLanternIcon, makeMenuBackdrop, makeNote,
  makeRule, makeSeal, makeTitle, makeVolumeBar, makeWave, SLOT, spanW, UI_TEX,
} from '../widgets';
import { makeSampleScene } from './galleryBackdrop';
import type { GalleryFrame } from './shared';

export const GALLERY_PARTS: GalleryFrame = {
  kind: 'gallery',
  name: 'gallery-parts',
  build(scene, root) {
    makeSampleScene(scene, root, false);
    makeMenuBackdrop(scene, root, VIEW_W, VIEW_H, { strength: 1.1 });
    makeTitle(scene, root, colX(0), SLOT.titleY, '部品', { seal: '灯' });

    // 左: 文字の 3 段、横罫、印
    makeNote(scene, root, colX(0), 152, '文字の 3 段');
    makeItem(scene, root, colX(0), 184, '項目は ゴシック太字');
    makeNote(scene, root, colX(0), 226, '補足は 20〜22px の灰。選ばれたときだけ生成りになる');
    makeRule(scene, root, colX(0), 276, spanW(6));
    makeNote(scene, root, colX(0), 296, '灯りの印');
    PLAYER_COLORS.forEach((c, i) => {
      makeLanternIcon(scene, root, colX(0) + 24 + i * 56, 366, { size: 44, color: c, lit: true });
      makeLanternIcon(scene, root, colX(0) + 24 + i * 56, 424, { size: 44, color: c, lit: false });
    });
    makeNote(scene, root, colX(0) + 250, 366, '灯り', { originY: 0.5 });
    makeNote(scene, root, colX(0) + 250, 424, '消灯', { originY: 0.5 });
    makeSeal(scene, root, colX(0) + 24, 500, '灯', { size: 48 });
    makeSeal(scene, root, colX(0) + 84, 500, '勝', { size: 48, rotation: -0.05 });
    makeIcon(scene, root, UI_TEX.flame, colX(0) + 160, 500, 28, 36, COLOR.flame);
    makeIcon(scene, root, UI_TEX.ember, colX(0) + 210, 500, 30, 30, COLOR.kin);
    const waves = [COLOR.tideDone, COLOR.tideNext, COLOR.tideTodo].map((c, i) => makeWave(scene, root, colX(0) + 250 + i * 66, 486, 58, { color: c }));

    // 右: キーキャップとバー
    const rx = colX(7);
    makeNote(scene, root, rx, 152, 'キーキャップ');
    makeKeyCross(scene, root, rx, 190, ['W', 'A', 'S', 'D']);
    makeKeyCross(scene, root, rx + 170, 190, ['↑', '←', '↓', '→']);
    makeKeycaps(scene, root, rx + 350, 210, ['Q']);
    makeKeycaps(scene, root, rx + 350, 270, ['E']);
    makeKeycaps(scene, root, rx, 322, ['Q', 'E'], { join: '+' });
    makeKeycaps(scene, root, rx + 170, 322, ['Space', 'Enter']);
    makeKeycaps(scene, root, rx, 384, [{ pad: 'A' }, { pad: 'B' }, { pad: 'X' }, { pad: 'Y' }]);
    makeKeycaps(scene, root, rx + 230, 384, ['Q', 'E'], { tint: COLOR.ash });
    makeNote(scene, root, rx + 330, 384, '灰 = 使えない', { originY: 0.5 });

    makeNote(scene, root, rx, 440, 'バー (火力 / 灯気 / 音量)');
    const flames = [100, 60, 18].map((_, i) => makeFlameBar(scene, root, rx, 484 + i * 24, 300));
    const charges = [100, 50].map((_, i) => makeChargeBar(scene, root, rx, 568 + i * 24, 300));
    makeVolumeBar(scene, root, rx + 8, 640, 260).set(0.6);
    makeNote(scene, root, rx + 290, 640, '音量', { originY: 0.5 });
    makeHintBar(scene, root).setItems([{ keys: ['Q'], label: '決定' }, { keys: ['E'], label: 'もどる' }]);
    const fv = [100, 60, 18];
    const cv = [100, 50];
    return {
      update(t: number): void {
        waves.forEach((w) => w.update(t));
        flames.forEach((f, i) => f.set(fv[i] ?? 0, t));
        charges.forEach((c, i) => c.set(cv[i] ?? 0, t));
      },
    };
  },
};
