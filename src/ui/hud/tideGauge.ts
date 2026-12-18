// 上中央の潮 (枠なし): 波の 6 段、次の満ち潮までの秒、最初の満ち潮の前は「火種あつめ」、警告とサドンデス (REV9 2-3)。
// 到達した段は青、次に満ちる段は橙 (警告中は明滅)、残りは暗い青。矩形の地は敷かず、文字の縁取りと HUD の四隅の影で読ませる。
import type Phaser from 'phaser';
import type { HudModel } from '../../contracts/ui';
import { HUD_TEXT } from '../../config/text';
import { ceilSeconds, tideGaugeSteps, type TideStepState } from '../format';
import { COLOR } from '../theme';
import { blink, makeNote, makeWave, setAlphaIf, setShown, type Wave } from '../widgets';

/** 頭上タグが避ける矩形 (format.ts の hudRects) は 中央・y 12・420 x 78。この中に収める。 */
const TOP = 12;
const STEP_W = 56;
const STEP_GAP = 8;
const WAVE_H = 24;
const STATUS_Y = TOP + 40;
const GATHER_GAP = 14;

const STEP_COLOR: Readonly<Record<TideStepState, number>> = { done: COLOR.tideDone, next: COLOR.tideNext, todo: COLOR.tideTodo };
const STEP_ALPHA: Readonly<Record<TideStepState, number>> = { done: 1, next: 1, todo: 0.9 };

export interface TideGauge { update(hud: HudModel, realTime: number): void }

export function createTideGauge(scene: Phaser.Scene, parent: Phaser.GameObjects.Container, viewW: number): TideGauge {
  const cx = viewW / 2;
  const total = 6 * STEP_W + 5 * STEP_GAP;
  const waves: Wave[] = [];
  const states: string[] = [];
  const secs = makeNote(scene, parent, cx, STATUS_Y, '', { size: 22, bold: true, originX: 0.5 });
  const gather = makeNote(scene, parent, cx - GATHER_GAP, STATUS_Y, HUD_TEXT.gatherPhase, { size: 22, bold: true, originX: 1, color: COLOR.kin });
  const row = scene.add.container((viewW - total) / 2, TOP);
  parent.add(row);
  let built = 0;

  function ensureWaves(count: number): void {
    while (built < count) {
      waves.push(makeWave(scene, row, built * (STEP_W + STEP_GAP), 0, STEP_W, { height: WAVE_H }));
      built += 1;
    }
    waves.forEach((w, i) => setShown(w.obj, i < count));
  }

  return {
    update(hud: HudModel, realTime: number): void {
      const t = hud.tide;
      const steps = tideGaugeSteps(t.stage, t.stageCount, t.warning);
      ensureWaves(steps.length);
      const flash = t.warning && Math.floor(realTime * 4) % 2 === 0;
      steps.forEach((s, i) => {
        const w = waves[i];
        if (w === undefined) return;
        const next = `${s}|${flash ? 1 : 0}`;
        if (states[i] !== next) {
          states[i] = next;
          w.setColor(s === 'next' && flash ? COLOR.text : STEP_COLOR[s]);
          w.obj.setAlpha(STEP_ALPHA[s]);
        }
        w.update(realTime);
      });
      const gathering = hud.gatherPhase && !t.suddenDeath && !t.warning;
      setShown(gather.obj, gathering);
      if (t.suddenDeath) {
        secs.set(HUD_TEXT.banner.suddenDeath); secs.setColor(COLOR.danger); setAlphaIf(secs.obj, 1);
      } else if (t.warning) {
        secs.set(HUD_TEXT.banner.tideWarning); secs.setColor(COLOR.warn); setAlphaIf(secs.obj, 0.6 + 0.4 * blink(realTime, 3));
      } else {
        secs.set(t.secondsToNext === null ? '' : HUD_TEXT.tide.next(ceilSeconds(t.secondsToNext))); secs.setColor(COLOR.text); setAlphaIf(secs.obj, 1);
      }
      secs.obj.setOrigin(gathering ? 0 : 0.5, 0);
      secs.obj.setX(gathering ? cx + GATHER_GAP : cx);
    },
  };
}
