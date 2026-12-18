// 見本帳 6: 出入りの動き (180ms のスライド + フェード、項目を 30ms ずつずらす)。3 秒ごとに繰り返す。
import { VIEW_H, VIEW_W } from '../../config/world';
import { colX, enterItems, makeHintBar, makeMenuBackdrop, makeMenuList, makeNote, makeTitle, SLOT, spanW, type EnterRun } from '../widgets';
import { makeSampleScene } from './galleryBackdrop';
import type { GalleryFrame } from './shared';

const REPEAT = 3;

export const GALLERY_MOTION: GalleryFrame = {
  kind: 'gallery',
  name: 'gallery-motion',
  build(scene, root) {
    makeSampleScene(scene, root, false);
    makeMenuBackdrop(scene, root, VIEW_W, VIEW_H);
    const head = makeTitle(scene, root, colX(0), SLOT.titleY, '出入りの動き', { seal: '動' });
    const list = makeMenuList(scene, root, colX(0), 188, ['タイトル', 'モード選択', 'ロビー', '設定'].map((label) => ({ label })), { gap: 28 });
    const note = makeNote(scene, root, colX(0), 490, '180ms で右から滑り込みながら現れる。項目は 30ms ずつずれて出る。', { maxWidth: spanW(7) });
    const hint = makeHintBar(scene, root);
    hint.setItems([{ keys: ['Q'], label: '決定' }, { keys: ['E'], label: 'もどる' }]);
    const rows = [head.root, ...list.itemRoots, note.obj, hint.root];
    let run: EnterRun | null = null;
    let last = -1;
    return {
      update(realTime: number): void {
        list.update(realTime);
        const n = Math.floor(realTime / REPEAT);
        if (n === last) return;
        last = n;
        run?.cancel();
        run = enterItems(scene, rows);
      },
    };
  },
};
