// 文字の 3 段 (REV9 2-1): 題 (明朝 56〜72) / 項目 (ゴシック太字 28〜34) / 補足 (ゴシック 20〜22、灰)。
// 枠で囲まない代わりに、すべて濃紺の縁取りと影を付けて背景の上で読ませる。色は 生成り (主) / 灰 (補足) / 朱 (選択と強調) の 3 つ。
//   const t = makeTitle(scene, root, colX(0), 56, 'ロビー', { seal: '灯' });   // 題。右肩に朱の落款
//   const i = makeItem(scene, root, colX(0), 200, 'ひとり旅');                   // 項目
//   const n = makeNote(scene, root, colX(0), 240, '3 つの星を集める', { maxWidth: 520 });   // 補足 (灰)
//   n.set('別の説明');            // 同じ値なら何もしない
// 文字の大きさは段の範囲に丸める (最小 20)。(x, y) は左上 (originX / originY で変えられる)。
import type Phaser from 'phaser';
import { COLOR, FONT, css } from '../theme';
import { wrapJa } from '../format';
import { makeSeal } from './seal';
import { tierSize, tierStroke, type Tier } from './typeScale';

export interface LabelOptions {
  /** 段の範囲に丸められる。 */
  readonly size?: number;
  readonly tier?: Tier;
  /** 既定は段ごと (題 / 項目 = 生成り、補足 = 灰)。 */
  readonly color?: number;
  readonly originX?: number;
  readonly originY?: number;
  readonly align?: 'left' | 'center' | 'right';
  /** この幅 (px) を超えないよう折り返す。0 または省略で折り返さない。 */
  readonly maxWidth?: number;
  /** 太字か。既定は 題 / 項目 = 太字、補足 = 細字。 */
  readonly bold?: boolean;
  /** 縁取りの太さ (px)。既定は大きさから決まる。 */
  readonly stroke?: number;
}

export interface LabelCell {
  readonly obj: Phaser.GameObjects.Text;
  set(value: string): void;
  setColor(hex: number): void;
}

const WRAP_SAFETY = 0.92;
const STROKE_COLOR = 0x05080f;

const DEFAULT_COLOR: Readonly<Record<Tier, number>> = { title: COLOR.text, item: COLOR.text, note: COLOR.ash };

export function makeLabel(scene: Phaser.Scene, parent: Phaser.GameObjects.Container, x: number, y: number, initial: string, opts: LabelOptions = {}): LabelCell {
  const tier = opts.tier ?? 'item';
  const size = tierSize(tier, opts.size);
  const stroke = opts.stroke ?? tierStroke(size);
  const maxWidth = opts.maxWidth ?? 0;
  const wrapWidth = maxWidth > 0 ? (maxWidth - stroke * 2) * WRAP_SAFETY : 0;
  let color = opts.color ?? DEFAULT_COLOR[tier];
  const obj = scene.add.text(x, y, wrapJa(initial, wrapWidth, size), {
    fontFamily: tier === 'title' ? FONT.serif : FONT.sans,
    fontSize: `${size}px`,
    fontStyle: (opts.bold ?? tier !== 'note') ? 'bold' : 'normal',
    color: css(color),
    stroke: css(STROKE_COLOR),
    strokeThickness: stroke,
    align: opts.align ?? 'left',
    lineSpacing: tier === 'title' ? 8 : 6,
    resolution: 2,
  });
  obj.setShadow(0, 2, '#05080f', 8, false, true);
  obj.setOrigin(opts.originX ?? 0, opts.originY ?? 0);
  if (maxWidth > 0) obj.setData('maxW', maxWidth);
  parent.add(obj);
  let value = initial;
  return {
    obj,
    set(next: string): void {
      if (next === value) return;
      value = next;
      obj.setText(wrapJa(next, wrapWidth, size));
    },
    setColor(hex: number): void {
      if (hex === color) return;
      color = hex;
      obj.setColor(css(hex));
    },
  };
}

/** 項目 (ゴシック太字、28〜34px)。 */
export function makeItem(scene: Phaser.Scene, parent: Phaser.GameObjects.Container, x: number, y: number, text: string, opts: Omit<LabelOptions, 'tier'> = {}): LabelCell {
  return makeLabel(scene, parent, x, y, text, { ...opts, tier: 'item' });
}

/** 補足 (ゴシック、20〜22px、灰)。 */
export function makeNote(scene: Phaser.Scene, parent: Phaser.GameObjects.Container, x: number, y: number, text: string, opts: Omit<LabelOptions, 'tier'> = {}): LabelCell {
  return makeLabel(scene, parent, x, y, text, { ...opts, tier: 'note' });
}

export interface TitleOptions extends Omit<LabelOptions, 'tier'> {
  /** 朱の落款 (角印) に入れる 1 文字。省略すると落款なし。題の右肩に付く。 */
  readonly seal?: string;
}

export interface Title {
  readonly root: Phaser.GameObjects.Container;
  readonly text: LabelCell;
  /** 文字の右端 + 落款までの幅 (px)。 */
  width(): number;
  set(value: string): void;
}

const SEAL_GAP = 14;

/** 題 (明朝の太字、56〜72px)。(x, y) は左上。落款は文字の右肩に添える。 */
export function makeTitle(scene: Phaser.Scene, parent: Phaser.GameObjects.Container, x: number, y: number, text: string, opts: TitleOptions = {}): Title {
  const root = scene.add.container(x, y);
  parent.add(root);
  const size = tierSize('title', opts.size);
  const cell = makeLabel(scene, root, 0, 0, text, { ...opts, tier: 'title', size, originX: 0, originY: 0 });
  const sealSize = Math.round(size * 0.62);
  const seal = opts.seal === undefined ? null : makeSeal(scene, root, 0, 0, opts.seal, { size: sealSize });
  const place = (): void => { if (seal !== null) seal.root.setPosition(cell.obj.width + SEAL_GAP + sealSize / 2, sealSize / 2 + 2); };
  place();
  return {
    root,
    text: cell,
    width: () => cell.obj.width + (seal === null ? 0 : SEAL_GAP + sealSize),
    set(value: string): void { cell.set(value); place(); },
  };
}
