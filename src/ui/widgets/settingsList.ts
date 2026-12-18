// 設定の行の一覧: ラベルの列と値の列を同じ x に揃える。値は選択肢を横に並べ、選ばれているものだけ生成り、ほかは灰。
// 数値は細いバーと数字。注意書きは行の右端に朱の小さい字。選択中の行は ラベルが朱 + 16px 右へ + 提灯の印 (値の列は動かさない)。
//   const list = makeSettingsList(scene, root, { top: 200, labelX: colX(0), valueX: colX(4), rows: [
//     { label: 'チーム分け', options: ['しない', 'ペア', '協力'], selected: 0 },
//     { label: 'BGM', bar: { ratio: 0.6, text: '60' } },
//   ] });
//   list.setFocus(1);                 // 行を選ぶ (120ms)。-1 で誰も選ばない (印が消える)
//   list.row(0).setSelected(2);       // 値の選択肢を変える
//   list.row(0).setNote('2 人以上');  // 右端の注意書き ('' で消す)
//   list.row(1).setBar(0.8, '80');
import type Phaser from 'phaser';
import { COLOR } from '../theme';
import { makeItem, makeNote, type LabelCell } from './label';
import { SLOT } from './grid';
import { layoutOptions, optionWidth } from './keyLabels';
import { makeVolumeBar, type VolumeBar } from './meters';
import { makeHotspot } from './pointer';
import { SELECT, textLineHeight } from './rowLayout';
import { makeSelectMark, slideX, type SelectMark } from './selectMark';
import { tierSize } from './typeScale';

export interface SettingRowSpec {
  readonly label: string;
  /** 値の選択肢 (横に並べる)。 */
  readonly options?: readonly string[];
  readonly selected?: number;
  /** 数値のバー。options と同時には使わない。 */
  readonly bar?: { readonly ratio: number; readonly text: string };
  readonly note?: string;
}

export interface SettingRow {
  setSelected(index: number): void;
  setOptions(labels: readonly string[]): void;
  setBar(ratio01: number, text: string): void;
  setNote(text: string): void;
  /** 使えない選択肢 (添字)。薄い灰で出し、クリックも受けない。 */
  setDisabledOptions(indices: readonly number[]): void;
  /** 行ごと使えないとき false (マウスで選ばない。見た目は変えない)。 */
  setEnabled(enabled: boolean): void;
}

export interface SettingsListOptions {
  readonly top: number;
  readonly labelX: number;
  readonly valueX: number;
  readonly rows: readonly SettingRowSpec[];
  /** 行の間隔 (px)。既定 64。 */
  readonly pitch?: number;
  readonly selected?: number;
  /** 値の列の右端 (これを超える選択肢は折り返す)。既定は右の余白の端。 */
  readonly valueRight?: number;
  readonly barWidth?: number;
  /** マウス: 行に乗せた / 値の選択肢をクリックした / 音量のバーをクリックした (位置 0〜1)。 */
  readonly pointer?: {
    readonly onRow: (row: number) => void;
    readonly onOption: (row: number, option: number) => void;
    readonly onBar: (row: number, ratio01: number) => void;
  };
}

export interface SettingsList {
  readonly root: Phaser.GameObjects.Container;
  readonly mark: SelectMark;
  /** 行ごとの入れ物 (出入りの動きで 1 行ずつずらすとき)。 */
  readonly rowRoots: readonly Phaser.GameObjects.Container[];
  setFocus(index: number, instant?: boolean): void;
  row(index: number): SettingRow;
  update(realTime: number): void;
  /** 行の縦中央 y。 */
  rowCenterY(index: number): number;
}

const VALUE_PX = 28;
const GAP = 28;
const DISABLED_ALPHA = 0.4;
const HIT_PAD = 6;

export function makeSettingsList(scene: Phaser.Scene, parent: Phaser.GameObjects.Container, opts: SettingsListOptions): SettingsList {
  const root = scene.add.container(0, 0);
  parent.add(root);
  const pitch = opts.pitch ?? 64;
  const itemPx = tierSize('item', VALUE_PX);
  const lineH = textLineHeight(itemPx);
  const valueRight = opts.valueRight ?? SLOT.right - 220;
  const labels: LabelCell[] = [];

  const hosts: Phaser.GameObjects.Container[] = [];
  const rows = opts.rows.map((spec, i): SettingRow => {
    const y = opts.top + i * pitch;
    const host = scene.add.container(0, 0);
    root.add(host);
    hosts.push(host);
    labels.push(makeItem(scene, host, opts.labelX, y, spec.label, { size: itemPx }));
    const holder = scene.add.container(opts.valueX, y);
    host.add(holder);
    let options = spec.options ?? [];
    let selected = spec.selected ?? 0;
    let disabled: readonly number[] = [];
    let enabled = true;
    let cells: LabelCell[] = [];
    const paint = (): void => cells.forEach((c, k) => {
      const off = disabled.includes(k);
      c.setColor(k === selected && !off ? COLOR.text : COLOR.ash);
      c.obj.setFontStyle(k === selected && !off ? 'bold' : 'normal');
      c.obj.setAlpha(off ? DISABLED_ALPHA : 1);
    });
    const pointer = opts.pointer;
    const build = (): void => {
      holder.removeAll(true);
      const widths = options.map((o) => optionWidth(o, itemPx));
      const lay = layoutOptions(widths, GAP, valueRight - opts.valueX);
      cells = options.map((o, k) => {
        const p = lay.placements[k] ?? { x: 0, row: 0 };
        const cell = makeItem(scene, holder, p.x, p.row * (lineH + 4), o, { size: itemPx });
        if (pointer !== undefined) {
          const rect = { x: p.x - GAP / 2, y: p.row * (lineH + 4) - HIT_PAD, w: (widths[k] ?? 0) + GAP, h: lineH + HIT_PAD * 2 };
          makeHotspot(scene, holder, rect, {
            onOver: () => { if (enabled) pointer.onRow(i); },
            onClick: () => { if (enabled && !disabled.includes(k)) pointer.onOption(i, k); },
          });
        }
        return cell;
      });
      paint();
    };
    build();
    let bar: VolumeBar | null = null;
    let barText: LabelCell | null = null;
    if (spec.bar !== undefined) {
      const bw = opts.barWidth ?? 300;
      bar = makeVolumeBar(scene, host, opts.valueX, y + lineH / 2, bw);
      bar.set(spec.bar.ratio);
      barText = makeItem(scene, host, opts.valueX + bw + 24, y, spec.bar.text, { size: itemPx });
      if (pointer !== undefined) {
        makeHotspot(scene, host, { x: opts.valueX - HIT_PAD, y: y - HIT_PAD, w: bw + HIT_PAD * 2, h: lineH + HIT_PAD * 2 }, {
          onOver: () => { pointer.onRow(i); },
          onClick: (localX) => { pointer.onBar(i, Math.min(1, Math.max(0, (localX - HIT_PAD) / bw))); },
        });
      }
    }
    if (pointer !== undefined) {
      makeHotspot(scene, host, { x: opts.labelX - 40, y: y - HIT_PAD, w: opts.valueX - opts.labelX + 32, h: lineH + HIT_PAD * 2 }, {
        onOver: () => { if (enabled) pointer.onRow(i); },
        onClick: () => { if (enabled) pointer.onRow(i); },
      });
    }
    const note = makeNote(scene, host, SLOT.right, y + (lineH - textLineHeight(22)) / 2 + 2, spec.note ?? '', { originX: 1, color: COLOR.shu });
    return {
      setSelected(index: number): void { if (index !== selected) { selected = index; paint(); } },
      setOptions(next: readonly string[]): void {
        if (next.length === options.length && next.every((o, k) => o === options[k])) return;
        options = next;
        build();
      },
      setBar(ratio: number, text: string): void { bar?.set(ratio); barText?.set(text); },
      setDisabledOptions(indices: readonly number[]): void {
        if (indices.length === disabled.length && indices.every((v, k) => v === disabled[k])) return;
        disabled = indices;
        paint();
      },
      setEnabled(on: boolean): void { enabled = on; },
      setNote(text: string): void { note.set(text); },
    };
  });

  const mark = makeSelectMark(scene, root);
  let focus = -1;
  const centerY = (i: number): number => opts.top + i * pitch + lineH / 2;
  function setFocus(index: number, instant = false): void {
    if (index === focus && !instant) return;
    focus = index;
    mark.setVisible(index >= 0);
    labels.forEach((l, i) => {
      const on = i === index;
      l.setColor(on ? COLOR.shu : COLOR.text);
      slideX(scene, l.obj, opts.labelX + (on ? SELECT.shiftPx : 0), instant);
    });
    if (index >= 0) mark.moveTo(opts.labelX, centerY(index), instant);
  }
  setFocus(opts.selected ?? 0, true);

  return { root, mark, rowRoots: hosts, setFocus, row: (i) => rows[i] as SettingRow, update: (t) => { mark.update(t); }, rowCenterY: centerY };
}
