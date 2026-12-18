// ラウンド開始: 島の名前 (明朝、大きく) の下に細い罫と気まぐれの名前と 1 行の説明 (左寄せ。REV9 2-3)。カウントダウンの数字は HUD の中央 (hud.countdown) が出す。
// カウントダウン中 (キャラを探す時間) は題を出さず、ラウンド名の 1 行だけを下中央 (キャラがいるときは左下か右下) に出す。枠も帯も敷かない。
import type Phaser from 'phaser';
import type { UiModel } from '../../contracts/ui';
import { NAMES, UI_TEXT } from '../../config/text';
import { DEPTH, VIEW_H, VIEW_W } from '../../config/world';
import { COLOR } from '../theme';
import { COMPACT_CENTER_X, COMPACT_SIDE_MAX_W, COMPACT_SIDE_X, placeCompact } from './roundIntroLayout';
import { colX, makeItem, makeMenuBackdrop, makeNote, makeRoot, makeRule, makeTitle, pinToScreen, setShown, spanW, type View } from '../widgets';

const TITLE_Y = 214;
const TITLE_SIZE = 72;
const RULE_Y = 322;
const WHIM_Y = 338;
const DESC_Y = 386;
const BACKDROP_STRENGTH = 0.75;
/** カウントダウン中の 1 行は下中央 (頭上タグが避ける矩形 = 下中央の帯と同じ場所)。 */
const COMPACT_Y = 684;
const COMPACT_MAX_W = VIEW_W - 480;

function introLabel(model: UiModel): { readonly title: string; readonly whim: 'none' | 'fog' | 'meteor' } {
  const hud = model.hud;
  const cfg = model.flow.roundConfig;
  const index = hud?.roundIndex ?? cfg?.roundIndex ?? 0;
  const night = model.flow.journey?.night ?? index + 1;
  const island = hud?.islandName ?? (cfg === null ? '' : NAMES.island[cfg.islandKind]);
  return { title: UI_TEXT.roundIntro.night(night, island), whim: hud?.whim ?? cfg?.whim ?? 'none' };
}

export function createRoundIntroScreen(scene: Phaser.Scene): View {
  const root = makeRoot(scene, DEPTH.screens);
  const sweep = scene.add.container(0, 0);
  root.add(sweep);
  makeMenuBackdrop(scene, sweep, VIEW_W, VIEW_H, { strength: BACKDROP_STRENGTH, bottom: 0 });
  const title = makeTitle(scene, sweep, colX(0), TITLE_Y, '', { size: TITLE_SIZE, seal: UI_TEXT.menu.title.seal, maxWidth: spanW(11) });
  const whimBlock = scene.add.container(0, 0);
  sweep.add(whimBlock);
  makeRule(scene, whimBlock, colX(0), RULE_Y, spanW(5));
  const whim = makeItem(scene, whimBlock, colX(0), WHIM_Y, '', { size: 34, color: COLOR.shu });
  const desc = makeNote(scene, whimBlock, colX(0), DESC_Y, '', { maxWidth: spanW(6) });
  // カウントダウン中 (キャラを探す時間) は 1 行だけを下中央に出す。下中央にキャラがいるときは、空いている左下か右下へ逃がす
  const compact = makeItem(scene, root, VIEW_W / 2, COMPACT_Y, '', { size: 28, align: 'center', originX: 0.5, originY: 0.5, maxWidth: COMPACT_MAX_W });
  const compactSide = makeItem(scene, root, COMPACT_SIDE_X.left, COMPACT_Y, '', { size: 28, align: 'center', originX: 0.5, originY: 0.5, maxWidth: COMPACT_SIDE_MAX_W });
  pinToScreen(root);
  return {
    root,
    update(model): void {
      const info = introLabel(model);
      const counting = model.flow.introCountdown !== null;
      const hasWhim = info.whim !== 'none';
      setShown(sweep, !counting);
      setShown(whimBlock, hasWhim);
      title.set(info.title);
      whim.set(NAMES.whim[info.whim]);
      desc.set(NAMES.whimDescription[info.whim]);
      const compactText = UI_TEXT.roundIntro.compact(info.title, hasWhim ? NAMES.whim[info.whim] : '');
      compact.set(compactText);
      // 下中央にキャラがいるときは、空いている左下か右下へ逃がす
      const at = placeCompact(model.hud?.tags ?? [], COMPACT_MAX_W);
      const side = at.x !== COMPACT_CENTER_X;
      setShown(compact.obj, counting && !side);
      setShown(compactSide.obj, counting && side);
      compactSide.set(compactText);
      if (side && compactSide.obj.x !== at.x) compactSide.obj.setX(at.x);
    },
  };
}
