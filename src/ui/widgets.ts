// 画面から共通で使う小さな部品。値が変わったときだけ描き直す (F-13)。
// 文字、バー、キーキャップなどの新しい部品は widgets/ にあり、末尾で再 export する。
import type Phaser from 'phaser';
import type { UiModel } from '../contracts/ui';

/** 画面やオーバーレイ。update は毎フレーム呼ばれる。 */
export interface View {
  readonly root: Phaser.GameObjects.Container;
  update(model: UiModel): void;
  /** 画面が出るたびに呼ばれる (index.ts)。次の update で、画面の中の項目を 30ms ずつずらして出す。 */
  onShow?(): void;
}

/** 空のコンテナ。depth と scrollFactor は呼び出し側で決める。 */
export function makeRoot(scene: Phaser.Scene, depth: number): Phaser.GameObjects.Container {
  const c = scene.add.container(0, 0);
  c.setDepth(depth);
  return c;
}

/** 描き終えたあとに子ごと scrollFactor を 0 にする (画面揺れやカメラの影響を受けない)。 */
export function pinToScreen(c: Phaser.GameObjects.Container): void {
  c.setScrollFactor(0, 0, true);
}

/** 変わったときだけ可視を切り替える。 */
export function setShown(obj: { visible: boolean; setVisible(v: boolean): unknown }, shown: boolean): void {
  if (obj.visible !== shown) obj.setVisible(shown);
}

/** 変わったときだけ alpha を切り替える (0.01 刻み)。 */
export function setAlphaIf(obj: { alpha: number; setAlpha(a: number): unknown }, alpha: number): void {
  if (Math.abs(obj.alpha - alpha) > 0.01) obj.setAlpha(alpha);
}

/** 点滅の位相 (0〜1)。realTime は実時間 (秒)。 */
export function blink(realTime: number, hz = 2): number {
  return 0.5 + 0.5 * Math.sin(realTime * Math.PI * 2 * hz);
}

export * from './widgets/index';
