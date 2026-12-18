// UI 層の入口 (E-8)。UiModel を受け取って描くだけ。入力は読まない。
// 画面 (flow.screen) ごとにコンテナを1つ持ち、切り替えは0.2秒のフェードとスライド (実時間の tween)。
import type Phaser from 'phaser';
import type { Screen } from '../app/flowTypes';
import type { UiLayer, UiModel } from '../contracts/ui';
import { SCREEN_FADE } from './theme';
import { createHud } from './hud/hud';
import { createHowtoScreen } from './screens/howto';
import { createJourneyMapScreen } from './screens/journeyMap';
import { createLobbyScreen } from './screens/lobby';
import { createModeSelectScreen } from './screens/modeSelect';
import { createPauseScreen } from './screens/pause';
import { createResultScreen } from './screens/result';
import { createRoundEndScreen } from './screens/roundEnd';
import { createRoundIntroScreen } from './screens/roundIntro';
import { createScoreboardScreen } from './screens/scoreboard';
import { createSettingsScreen } from './screens/settings';
import { createTitleScreen } from './screens/title';
import { setShown, type View } from './widgets';

type ScreenViews = Readonly<Partial<Record<Screen, View>>>;

function createScreens(scene: Phaser.Scene): ScreenViews {
  return {
    title: createTitleScreen(scene),
    modeSelect: createModeSelectScreen(scene),
    lobby: createLobbyScreen(scene),
    journeyMap: createJourneyMapScreen(scene),
    howto: createHowtoScreen(scene),
    settings: createSettingsScreen(scene),
    roundIntro: createRoundIntroScreen(scene),
    roundEnd: createRoundEndScreen(scene),
    scoreboard: createScoreboardScreen(scene),
    result: createResultScreen(scene),
  };
}

export function createUi(scene: Phaser.Scene): UiLayer {
  const views = createScreens(scene);
  const hud = createHud(scene);
  const pause = createPauseScreen(scene);
  const all: readonly View[] = Object.values(views);
  for (const v of all) v.root.setVisible(false);
  pause.root.setVisible(false);

  const fadeMs = SCREEN_FADE.duration * 1000;
  let current: Screen | null = null;

  function fadeIn(view: View): void {
    scene.tweens.killTweensOf(view.root);
    view.root.setVisible(true).setAlpha(0).setX(SCREEN_FADE.slide);
    view.onShow?.();
    scene.tweens.add({ targets: view.root, alpha: 1, x: 0, duration: fadeMs, ease: 'Sine.easeOut' });
  }
  function fadeOut(view: View): void {
    scene.tweens.killTweensOf(view.root);
    scene.tweens.add({ targets: view.root, alpha: 0, x: -SCREEN_FADE.slide, duration: fadeMs, ease: 'Sine.easeIn', onComplete: () => { view.root.setVisible(false); } });
  }
  function switchTo(next: Screen): void {
    const out = current === null ? undefined : views[current];
    const into = views[next];
    if (out !== undefined && out !== into) fadeOut(out);
    if (into !== undefined && into !== out) fadeIn(into);
    current = next;
  }

  return {
    render(model: UiModel): void {
      const screen = model.flow.screen;
      if (screen !== current) switchTo(screen);
      views[screen]?.update(model);
      hud.update(model);
      const paused = model.flow.pause !== null;
      if (paused) setShown(hud.root, false);   // ポーズ中は HUD を隠す (暗くした画面に四隅の文字を重ねない)
      setShown(pause.root, paused);
      if (paused) pause.update(model);
    },
    destroy(): void {
      for (const v of all) { scene.tweens.killTweensOf(v.root); v.root.destroy(); }
      scene.tweens.killTweensOf(pause.root);
      pause.root.destroy();
      hud.root.destroy();
      hud.debugRoot.destroy();
    },
  };
}
