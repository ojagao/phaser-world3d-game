// HUD: 通常の 2D オブジェクト。World3D の上に重ねる。画面揺れの影響を受けない (A-9-1)。
import type Phaser from 'phaser';
import type { UiModel } from '../../contracts/ui';
import { DEPTH, VIEW_H, VIEW_W } from '../../config/world';
import { makeCornerShade, makeRoot, pinToScreen, setShown } from '../widgets';
import { createBanners } from './banners';
import { createDebugOverlay } from './debugOverlay';
import { createHeadTags } from './headTags';
import { createHints } from './hints';
import { createKoFeed } from './koFeed';
import { createPlayerPanels } from './playerPanels';
import { createTideGauge } from './tideGauge';

export interface HudLayer {
  readonly root: Phaser.GameObjects.Container;
  readonly debugRoot: Phaser.GameObjects.Container;
  update(model: UiModel): void;
}

export function createHud(scene: Phaser.Scene): HudLayer {
  const root = makeRoot(scene, DEPTH.hud);
  const debugRoot = makeRoot(scene, DEPTH.debug);
  // 四隅から中央へ薄くなる影 (全面 1 枚)。矩形の地は敷かず、四隅のまとまりと KO ログの文字を読ませる
  makeCornerShade(scene, root, VIEW_W, VIEW_H);
  // 潮と四隅のまとまり。決着 (roundEnd) の表と重ならないよう、まとめて隠せるようにする
  const top = scene.add.container(0, 0);
  root.add(top);
  const tide = createTideGauge(scene, top, VIEW_W);
  const panels = createPlayerPanels(scene, top, VIEW_W);
  const banners = createBanners(scene, root, VIEW_W);   // 帯は頭上タグの下に敷く
  const tags = createHeadTags(scene, root, VIEW_W, VIEW_H);
  const ko = createKoFeed(scene, root, VIEW_W, VIEW_H);
  const hints = createHints(scene, root, VIEW_W, VIEW_H);
  const debug = createDebugOverlay(scene, debugRoot);
  pinToScreen(root);
  pinToScreen(debugRoot);

  return {
    root,
    debugRoot,
    update(model: UiModel): void {
      const hud = model.hud;
      setShown(root, hud !== null);
      if (hud !== null) {
        setShown(top, model.flow.screen !== 'roundEnd');
        tide.update(hud, model.realTime);
        panels.update(model);
        // ラウンド開始のスイープ中 (見出しが出ている間) は頭上タグを出さない
        tags.update(hud, model.flow.screen === 'roundIntro' && model.flow.introCountdown === null);
        banners.update(hud, model.realTime);
        ko.update(hud);
        hints.update(hud);
      }
      debug.update(model.debug, model.realTime);
    },
  };
}
