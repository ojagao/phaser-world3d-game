// 見本帳 1〜3: 部品だけで組んだ実例 (設定画面 / 一覧 / 表)。枠も札も使わない。後段の画面の手本。
//   設定画面: 題は左上、ラベルの列と値の列を揃える、選択中の行だけ朱 + 右へ寄る + 提灯、下端に操作の案内。
//   一覧: 項目名の下に補足 (選択中だけ生成り)。項目の間は余白だけ。右は島。
//   表: 列を格子に揃え、見出しの下に横罫 1 本。勝者の行だけ大きく、朱の「勝」の落款。
import { PLAYER_COLORS } from '../../config/palette';
import { VIEW_H, VIEW_W } from '../../config/world';
import { COLOR } from '../theme';
import { colX, makeHintBar, makeMenuBackdrop, makeMenuList, makeNote, makeRule, makeSettingsList, makeTable, makeTitle, SLOT, spanW } from '../widgets';
import { makeSampleScene } from './galleryBackdrop';
import type { GalleryFrame } from './shared';

const CYCLE = 1.8;

export const GALLERY_SETTINGS: GalleryFrame = {
  kind: 'gallery',
  name: 'gallery-settings',
  build(scene, root) {
    makeSampleScene(scene, root, false);
    makeMenuBackdrop(scene, root, VIEW_W, VIEW_H);
    makeTitle(scene, root, colX(0), SLOT.titleY, '設定', { seal: '調' });
    const list = makeSettingsList(scene, root, {
      top: 200, labelX: colX(0), valueX: colX(4), pitch: 72,
      rows: [
        { label: 'チーム分け', options: ['しない', 'ペア', '協力'], selected: 1 },
        { label: 'CPU の数', options: ['0', '1', '2', '3'], selected: 1, note: '人数が足りません' },
        { label: '強さ', options: ['やさしい', 'ふつう', 'つよい'], selected: 1 },
        { label: 'BGM', bar: { ratio: 0.6, text: '60' } },
        { label: '効果音', bar: { ratio: 0.8, text: '80' } },
      ],
    });
    makeRule(scene, root, colX(0), 200 + 72 * 5 + 6, spanW(8));
    makeNote(scene, root, colX(0), 200 + 72 * 5 + 24, '← → で値を変える。ラベルの列と値の列は、どの行も同じ x に揃う。', { maxWidth: spanW(10) });
    makeHintBar(scene, root).setItems([{ keys: ['Q'], label: '決定' }, { keys: ['E'], label: 'もどる' }, { keys: ['↑', '↓'], label: '行を選ぶ' }, { keys: ['←', '→'], label: '値を変える' }]);
    let last = -1;
    return {
      update(t: number): void {
        const i = Math.floor(t / CYCLE) % 5;
        if (i !== last) { list.setFocus(i, last < 0); last = i; }
        list.update(t);
      },
    };
  },
};

export const GALLERY_LIST: GalleryFrame = {
  kind: 'gallery',
  name: 'gallery-list',
  build(scene, root) {
    makeSampleScene(scene, root, false);
    makeMenuBackdrop(scene, root, VIEW_W, VIEW_H);
    makeTitle(scene, root, colX(0), SLOT.titleY, 'モード選択', { seal: '灯' });
    const list = makeMenuList(scene, root, colX(0), 176, [
      { label: 'ひとり旅', note: '6 つの夜を渡り、星を集める' },
      { label: 'ふたりで', note: '同じ画面で 2 人対戦' },
      { label: 'みんなで', note: '4 人まで。CPU も入れる' },
      { label: '日替わり', note: '毎日ちがう島で、最高点をきそう' },
      { label: 'あそびかた', note: '操作と勝ち方を見る' },
    ], { maxWidth: spanW(6), gap: 16 });
    makeHintBar(scene, root).setItems([{ keys: ['Q'], label: '決定' }, { keys: ['E'], label: 'もどる' }, { keys: ['↑', '↓'], label: '選ぶ' }]);
    let last = -1;
    return {
      update(t: number): void {
        const i = Math.floor(t / CYCLE) % 5;
        if (i !== last) { list.setSelected(i, last < 0); last = i; }
        list.update(t);
      },
    };
  },
};

export const GALLERY_TABLE: GalleryFrame = {
  kind: 'gallery',
  name: 'gallery-table',
  build(scene, root) {
    makeSampleScene(scene, root, false);
    makeMenuBackdrop(scene, root, VIEW_W, VIEW_H, { strength: 1.1 });
    makeTitle(scene, root, colX(0), SLOT.titleY, '結果', { seal: '勝' });
    const table = makeTable(scene, root, {
      top: 168,
      columns: [
        { title: '順位', col: 0, span: 1 },
        { title: '印', col: 1, span: 1 },
        { title: '名前', col: 2, span: 3 },
        { title: '内訳', col: 5, span: 4 },
        { title: '得点', col: 9, span: 3, align: 'right' },
      ],
    });
    table.set([
      { cells: ['1', { lantern: PLAYER_COLORS[1] }, 'ふたり目', '1位 +3 / 撃破 +2', '10'], emphasis: 'win', seal: { char: '勝' } },
      { cells: ['2', { lantern: PLAYER_COLORS[0] }, 'ひとり目', '2位 +1 / 援護 +1', '7'] },
      { cells: ['3', { lantern: PLAYER_COLORS[2] }, 'CPU 3', '', '3'], emphasis: 'dim' },
      { cells: ['4', { lantern: PLAYER_COLORS[3] }, 'CPU 4', '', '1'], emphasis: 'dim' },
    ]);
    const y = 168 + table.size().h + 28;
    makeRule(scene, root, colX(0), y, spanW(12));
    makeNote(scene, root, colX(0), y + 22, '称号', { color: COLOR.ash });
    makeNote(scene, root, colX(2), y + 22, 'ふたり目  最多撃破  /  ひとり目  粘りの火', { maxWidth: spanW(10), color: COLOR.text });
    makeHintBar(scene, root).setItems([{ keys: ['Q'], label: 'つぎへ' }]);
    return { update(): void {} };
  },
};
