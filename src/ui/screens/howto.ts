// あそびかた (REV9 2-3): 左に題と頁の番号 (1/5)、中央に図、下に 2〜3 行の短文。図は線と印とキーキャップで描き、枠で囲まない。
// 5 枚: 移動と攻撃 / 潮 / 灯気と奥義 / 2つの倒し方 / 脱落後。頁は手動でめくる (左右、決定で次、最後の頁の決定で戻る。flow.howtoPage)。
// ポーズの「操作を見る」も同じ中身を使う (頁は pause.howtoPage)。画面のどこかをクリックすると次の頁、頁の灯りをクリックするとその頁へ。
import type Phaser from 'phaser';
import type { DeviceId, FlowState } from '../../app/flowTypes';
import { HOWTO_PAGE_COUNT } from '../../app/flowTypes';
import { UI_TEXT } from '../../config/text';
import { DEPTH, VIEW_H, VIEW_W } from '../../config/world';
import { COLOR } from '../theme';
import {
  colX, enterItems, makeHintBar, makeHotspot, makeItem, makeLabel, makeLanternIcon, makeMenuBackdrop, makeNote, makeRoot, makeTitle, pinToScreen, pointerDevice,
  sendMenuPress, setShown, SLOT, spanW, stepButtons,
  type LanternIcon, type View,
} from '../widgets';
import { buildChargePage, buildMovePage, buildTidePage, type PageRuntime } from './menu/howtoPages';
import { buildGhostPage, buildKillPage } from './menu/howtoPages2';
import { HINT_BACK, HINT_FLIP, HINT_NEXT } from './menu/hints';

const H = UI_TEXT.menu.howto;
const BUILDERS = [buildMovePage, buildTidePage, buildChargePage, buildKillPage, buildGhostPage] as const;
const CAPTION_Y = 516;
const OTHERS_Y = 428;
/** 図の数と flow の頁の数が違うとここで型エラーになる。 */
const PAGE_COUNT_MATCHES: typeof BUILDERS.length = HOWTO_PAGE_COUNT;

export type HowtoSource = 'screen' | 'pause';

/** いまの頁 (0 始まり)。画面は flow.howtoPage、ポーズの「操作を見る」は pause.howtoPage。 */
export function howtoPageOf(flow: Pick<FlowState, 'howtoPage' | 'pause'>, source: HowtoSource): number {
  const raw = source === 'pause' ? flow.pause?.howtoPage : flow.howtoPage;
  return Math.min(PAGE_COUNT_MATCHES - 1, Math.max(0, Math.round(raw ?? 0)));
}

export function createHowtoScreen(scene: Phaser.Scene, depth: number = DEPTH.screens, withBackdrop = true, source: HowtoSource = 'screen'): View {
  const root = makeRoot(scene, depth);
  if (withBackdrop) makeMenuBackdrop(scene, root, VIEW_W, VIEW_H);
  let device: DeviceId = 'kb1';
  let current = -1;
  // クリックで次の頁 (最後の頁なら戻る)。flow へは「決定」の押下で流す
  makeHotspot(scene, root, { x: 0, y: 0, w: VIEW_W, h: VIEW_H }, { onClick: () => { sendMenuPress(device, 'confirm'); } });
  makeTitle(scene, root, colX(0), SLOT.titleY, UI_TEXT.howto.header, { seal: H.seal, size: 56 });
  const pageNo = makeNote(scene, root, colX(0), 148, H.pageOf(1, BUILDERS.length));
  const dots: LanternIcon[] = BUILDERS.map((_, i) => {
    const x = colX(0) + 104 + i * 32;
    makeHotspot(scene, root, { x: x - 16, y: 144, w: 32, h: 32 }, {
      onClick: () => { for (const b of stepButtons(current, i, 'left', 'right')) sendMenuPress(device, b); },
    });
    return makeLanternIcon(scene, root, x, 160, { size: 28, color: i === 0 ? COLOR.shu : COLOR.ash, lit: i === 0 });
  });
  const heading = makeItem(scene, root, colX(0), 176, H.titles[0], { size: 34, color: COLOR.shu });
  const pages = BUILDERS.map((build, i) => {
    const page = scene.add.container(0, 0);
    root.add(page);
    const runtime: PageRuntime = build(scene, page);
    makeLabel(scene, page, colX(0), CAPTION_Y, (H.captions[i] ?? []).join('\n'), { tier: 'note', color: COLOR.text, maxWidth: spanW(9) });
    if (i === 0) makeNote(scene, page, colX(0), OTHERS_Y, H.others.join('\n'), { maxWidth: spanW(10) });
    page.setVisible(false);
    return { page, runtime };
  });
  const hint = makeHintBar(scene, root);
  pinToScreen(root);

  return {
    root,
    update(model): void {
      device = pointerDevice(model.flow);
      const t = model.realTime;
      const next = howtoPageOf(model.flow, source);
      if (next !== current) {
        current = next;
        pages.forEach((p, i) => setShown(p.page, i === next));
        const shownPage = pages[next]?.page;
        if (shownPage !== undefined) enterItems(scene, [shownPage], { dx: 28 });
        pageNo.set(H.pageOf(next + 1, BUILDERS.length));
        heading.set(H.titles[next] ?? '');
        dots.forEach((d, i) => { d.setLit(i === next); d.setColor(i === next ? COLOR.shu : COLOR.ash); });
        // 最後の頁の決定は戻る。下端の案内も、決定の行き先に合わせる
        hint.setItems([next >= HOWTO_PAGE_COUNT - 1 ? { ...HINT_NEXT, label: UI_TEXT.menu.hint.back } : HINT_NEXT, HINT_FLIP, HINT_BACK]);
      }
      pages[current]?.runtime.update(t);
      dots.forEach((d) => d.update(t));
    },
  };
}
