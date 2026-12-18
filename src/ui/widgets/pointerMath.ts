// マウス操作の計算 (純粋)。ui は「どの項目の上か」だけを知っていて、flow へは既存の「選択を動かす / 決定」の押下で伝える。
// 選択の動かし方 (端で止まる、回る、使えない行を飛ばす) は flow が決めるので、ここでは持たない。
import type { Button, DeviceId, FlowState } from '../../app/flowTypes';

/** 1 回の操作で流す押下の上限 (取りこぼしや暴走を防ぐ)。 */
export const MAX_STEPS = 12;

/** from から to へ選択を動かす押下の並び。prev = 減る向き、next = 増える向き。同じなら空。 */
export function stepButtons(from: number, to: number, prev: Button, next: Button): readonly Button[] {
  if (!Number.isFinite(from) || !Number.isFinite(to)) return [];
  const diff = Math.round(to - from);
  return Array.from({ length: Math.min(MAX_STEPS, Math.abs(diff)) }, () => (diff < 0 ? prev : next));
}

/**
 * 押下の持ち主 (デバイス)。ポーズは押した人 (誰でも操作できるポーズなら kb1)、ロビーの設定は先頭の参加者、ほかは kb1。
 * flow が「その人の押下だけ受ける」画面でも通るようにする。
 */
export function pointerDevice(flow: Pick<FlowState, 'screen' | 'pause' | 'lobby'>): DeviceId {
  if (flow.pause !== null) return flow.pause.owner ?? 'kb1';
  if (flow.screen === 'lobby') return flow.lobby.slots.find((s) => s.kind === 'human')?.device ?? 'kb1';
  return 'kb1';
}

/** 音量のバーをクリックした位置 (0〜1) を、0.1 刻みの目標値にする。 */
export function volumeTarget(ratio: number): number {
  return Math.round(Math.min(1, Math.max(0, ratio)) * 10) / 10;
}

/** 音量を from から to (どちらも 0.1 刻み) へ動かす押下 (左 = 下げる、右 = 上げる)。 */
export function volumeButtons(from: number, to: number): readonly Button[] {
  return stepButtons(Math.round(from * 10), Math.round(to * 10), 'left', 'right');
}
