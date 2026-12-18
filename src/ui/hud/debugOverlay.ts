// デバッグ表示 (?debug=1 または F3): fps、frame ms、drawCalls、lights、画質、sim tick (A-9-1)。0.25秒ごとに更新する。
import type Phaser from 'phaser';
import type { DebugInfo } from '../../contracts/ui';
import { COLOR } from '../theme';
import { makeNote, setShown } from '../widgets';

const REFRESH_SEC = 0.25;
/** 左のプレイヤーパネル (2段) の下。 */
const TOP = 196;

export interface DebugOverlay { update(debug: DebugInfo | null, realTime: number): void }

export function createDebugOverlay(scene: Phaser.Scene, parent: Phaser.GameObjects.Container): DebugOverlay {
  const text = makeNote(scene, parent, 22, TOP + 6, '', { size: 20, color: COLOR.gain, stroke: 4 });
  let last = -Infinity;

  return {
    update(debug: DebugInfo | null, realTime: number): void {
      setShown(text.obj, debug !== null);
      if (debug === null || realTime - last < REFRESH_SEC) return;
      last = realTime;
      const s = debug.stage;
      text.set(
        `fps ${Math.round(debug.fps)}  frame ${debug.frameMs.toFixed(1)}ms  tick ${debug.simTick}\n` +
        `draw ${s.drawCalls}  lights ${s.lightsDrawn}/${s.lightsDropped}  ${s.quality}${s.tiledLights ? '  tiled' : ''}`,
      );
    },
  };
}
