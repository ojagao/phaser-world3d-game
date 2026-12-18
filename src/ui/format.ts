// 表示用の純粋関数 (phaser を import しない)。F-13。
import type { DeviceId, LobbySlot } from '../app/flowTypes';
import { NAMES, UI_TEXT } from '../config/text';
import type { PlayerId, ScoreGain, TeamId, TeamMode } from '../sim/types';
import { PANEL } from './theme';

const GAIN_ORDER: readonly ScoreGain['reason'][] = ['first', 'second', 'ko', 'assist'];

/** 「+3 1位  +1 KO」のような内訳。同じ理由はまとめる。得点なしは空の文字列。placement = false なら 1位 / 2位 を除く (チーム戦のメンバー行)。 */
export function formatGains(gains: readonly ScoreGain[], id: PlayerId, placement = true): string {
  const totals = new Map<ScoreGain['reason'], number>();
  for (const g of gains) {
    if (g.id !== id || g.points === 0) continue;
    if (!placement && (g.reason === 'first' || g.reason === 'second')) continue;
    totals.set(g.reason, (totals.get(g.reason) ?? 0) + g.points);
  }
  return GAIN_ORDER.filter((r) => totals.has(r))
    .map((r) => `+${totals.get(r) ?? 0} ${UI_TEXT.scoreboard.reasons[r]}`)
    .join('  ');
}

/** チームの勝ちの得点 (「+3 1位」)。メンバーそれぞれに同じ得点が付くが、チームの合計には 1 回だけ入るので 1 回だけ出す。無ければ空。 */
export function teamWinGain(gains: readonly ScoreGain[], members: readonly PlayerId[]): string {
  const pts = gains.filter((g) => g.reason === 'first' && members.includes(g.id)).map((g) => g.points);
  return pts.length === 0 ? '' : `+${Math.max(...pts)} ${UI_TEXT.scoreboard.reasons.first}`;
}

export type TideStepState = 'done' | 'next' | 'todo';

/**
 * 潮ゲージの目盛り。stage は到達した段 (0 始まり)。到達済みは done、次に満ちる段は next、残りは todo。
 * warning は点滅の指示で、段の分類は変えない (点滅は描画側が行う)。
 */
export function tideGaugeSteps(stage: number, stageCount: number, _warning: boolean): readonly TideStepState[] {
  const count = Math.max(0, Math.trunc(stageCount));
  const reached = Math.min(Math.max(Math.trunc(stage), 0), Math.max(count - 1, 0));
  return Array.from({ length: count }, (_, i): TideStepState => (i <= reached ? 'done' : i === reached + 1 ? 'next' : 'todo'));
}

/**
 * 画面外のタグを縁の矢印の位置へ。(x, y) が縁の内側 (margin を引いた長方形) にあればそのまま。
 * 外にあるときは、画面の中心から edgeAngle の向きへ進んで縁に当たる点を返す。rotation は矢印の向き (= edgeAngle)。
 */
export function clampTagToEdge(
  x: number, y: number, edgeAngle: number, viewW: number, viewH: number, margin: number,
): { readonly x: number; readonly y: number; readonly rotation: number } {
  const cx = viewW / 2;
  const cy = viewH / 2;
  const hw = cx - margin;
  const hh = cy - margin;
  if (Math.abs(x - cx) <= hw && Math.abs(y - cy) <= hh) return { x, y, rotation: edgeAngle };
  const dx = Math.cos(edgeAngle);
  const dy = Math.sin(edgeAngle);
  const tx = Math.abs(dx) < 1e-9 ? Infinity : hw / Math.abs(dx);
  const ty = Math.abs(dy) < 1e-9 ? Infinity : hh / Math.abs(dy);
  const t = Math.min(tx, ty);
  return { x: cx + dx * t, y: cy + dy * t, rotation: edgeAngle };
}

export interface ControlLabels { readonly move: string; readonly dash: string; readonly burst: string }

/** ロビーの1枠のカードに出す行。labels は枠のデバイスの操作表。パッドが未接続のときは null。 */
export function lobbyCardLines(slot: LobbySlot, labels: ControlLabels | null): readonly string[] {
  const L = UI_TEXT.lobby;
  if (slot.kind === 'empty') return [L.empty];
  if (slot.kind === 'bot') return [L.cpu, `${NAMES.botStyle[slot.botStyle]} / ${NAMES.botLevel[slot.botLevel]}`];
  const state = slot.ready ? L.ready : L.joined;
  const body = labels === null
    ? [L.padHint]
    : [`移動 ${labels.move}`, `ダッシュ ${labels.dash}`, `爆ぜ ${labels.burst}`];
  const notice = slot.notice === 'arrowsOff' ? [labels === null ? L.arrowsOff : `${L.arrowsOff} → ${labels.move}`] : [];
  return [state, ...body, ...notice];
}

const CLOSING = '、。，．」』）!?！？ー・';

/** 全角は 1em、それ以外は 0.6em とみなして maxWidth (px) で折り返す。maxWidth が 0 以下なら変えない。 */
export function wrapJa(text: string, maxWidth: number, fontPx: number): string {
  if (maxWidth <= 0) return text;
  const widthOf = (ch: string): number => (ch.charCodeAt(0) >= 0x2e80 ? fontPx : fontPx * 0.6);
  const out: string[] = [];
  let line = '';
  let w = 0;
  for (const ch of text) {
    if (ch === '\n') { out.push(line); line = ''; w = 0; continue; }
    const cw = widthOf(ch);
    if (w + cw > maxWidth + 1e-6 && line.length > 0 && !CLOSING.includes(ch)) { out.push(line); line = ''; w = 0; }
    line += ch;
    w += cw;
  }
  out.push(line);
  return out.join('\n');
}

export const countHumans = (slots: readonly LobbySlot[]): number => slots.filter((s) => s.kind === 'human').length;

export type JourneyNightState = 'cleared' | 'open' | 'locked';

/** 旅の夜の状態。クリア済み (1〜best)、選べる (best + 1)、まだ (それ以外)。 */
export function journeyNightState(night: number, bestNight: number, nightCount = 6): JourneyNightState {
  if (night <= bestNight) return 'cleared';
  return night === bestNight + 1 && night <= nightCount ? 'open' : 'locked';
}

/** プレイヤーのラベル。CPU は 'CPU'、人間は 1P〜4P。 */
export function pickLabel(id: PlayerId, isBot: boolean): string {
  return isBot ? NAMES.cpu : (NAMES.player[id] ?? '');
}

/** デバイスの操作表のキー。キーボードは kb1〜kb4、パッドは pad。 */
export function controlKey(device: DeviceId): 'kb1' | 'kb2' | 'kb3' | 'kb4' | 'pad' {
  return device.startsWith('pad') ? 'pad' : (device as 'kb1' | 'kb2' | 'kb3' | 'kb4');
}

export const clamp01 = (v: number): number => (v < 0 ? 0 : v > 1 ? 1 : v);

/** 秒数を切り上げた整数 (潮までの秒数)。 */
export const ceilSeconds = (sec: number): number => Math.max(0, Math.ceil(sec));

/** CPU が複数いても見分けられるよう、CPU には枠の番号を添える (CPU3)。 */
export function labelWithSlot(label: string, id: PlayerId): string {
  return label === NAMES.cpu ? `${label}${id + 1}` : label;
}

/** 秒を 0.01 刻みで丸めずに、表示用に 1 桁の小数にする。 */
export const fixed1 = (v: number): string => (Math.round(v * 10) / 10).toFixed(1);

export type ResultOptionId = 'again' | 'nextNight' | 'map' | 'lobby' | 'title';

/**
 * 結果画面の選択肢 (F-6)。ひとり旅の勝ちは「次の夜へ (第6夜をのぞく) / 地図へ / タイトルへ」、
 * 負けは「もう一度 (残機があるとき) / 地図へ / タイトルへ」。それ以外は「もう一度 / ロビーへ / タイトルへ」。
 */
export function resultOptions(
  mode: 'versus' | 'journey' | 'daily' | null, journey: { readonly night: number; readonly lives: number; readonly cleared: boolean } | null, nightCount = 6,
): readonly ResultOptionId[] {
  if (mode !== 'journey') return ['again', 'lobby', 'title'];
  if (journey === null) return ['map', 'title'];
  if (journey.cleared) return journey.night < nightCount ? ['nextNight', 'map', 'title'] : ['map', 'title'];
  return journey.lives > 0 ? ['again', 'map', 'title'] : ['map', 'title'];
}

/** 順位 (同点は同じ順位。1 始まり)。scores は添字 = PlayerId。 */
export function rankOf(ids: readonly PlayerId[], scores: readonly number[]): ReadonlyMap<PlayerId, number> {
  const sorted = [...ids].sort((a, b) => (scores[b] ?? 0) - (scores[a] ?? 0) || a - b);
  const out = new Map<PlayerId, number>();
  sorted.forEach((id, i) => {
    const prev = sorted[i - 1];
    out.set(id, prev !== undefined && (scores[prev] ?? 0) === (scores[id] ?? 0) ? (out.get(prev) ?? i + 1) : i + 1);
  });
  return out;
}

/** 得点順 (同点は id の昇順) に並べた id。 */
export function sortByScore(ids: readonly PlayerId[], scores: readonly number[]): readonly PlayerId[] {
  return [...ids].sort((a, b) => (scores[b] ?? 0) - (scores[a] ?? 0) || a - b);
}

export interface Rect { readonly x: number; readonly y: number; readonly w: number; readonly h: number }

/** 画面の縁から、押し出し先として使える最小の距離 (これより縁に近くなる辺は使わない)。 */
const PUSH_EDGE_MIN = 24;

/**
 * 点 (x, y) が矩形 (余白 margin 込み) の中に入っていたら、矩形の辺のうち最も近い辺へ押し出す。
 * 押し出し先が画面の縁に近すぎる辺 (= 画面の外側の辺) は使わない。外にある点は変えない。
 * 押し出した先が別の矩形に入ったら、そちらも避ける (矩形の数だけ繰り返す)。
 */
export function avoidRects(
  x: number, y: number, rects: readonly Rect[], viewW = 1280, viewH = 720, margin = 8,
): { readonly x: number; readonly y: number } {
  let px = x;
  let py = y;
  for (let pass = 0; pass <= rects.length; pass++) {
    const r = rects.find((q) => px > q.x - margin && px < q.x + q.w + margin && py > q.y - margin && py < q.y + q.h + margin);
    if (r === undefined) break;
    const edges = [
      { d: px - (r.x - margin), nx: r.x - margin, ny: py },
      { d: r.x + r.w + margin - px, nx: r.x + r.w + margin, ny: py },
      { d: py - (r.y - margin), nx: px, ny: r.y - margin },
      { d: r.y + r.h + margin - py, nx: px, ny: r.y + r.h + margin },
    ].filter((e) => e.nx >= PUSH_EDGE_MIN && e.nx <= viewW - PUSH_EDGE_MIN && e.ny >= PUSH_EDGE_MIN && e.ny <= viewH - PUSH_EDGE_MIN);
    const best = edges.reduce<(typeof edges)[number] | null>((a, e) => (a === null || e.d < a.d ? e : a), null);
    if (best === null) break;
    px = best.nx;
    py = best.ny;
  }
  return { x: px, y: py };
}

/** パネルの置き場所。col 0 = 左、1 = 右。row は上から。チーム戦は左 = チーム 0、右 = それ以外 (チーム内は id 順)。個人戦は i % 2 で左右に振る。 */
export function panelSlots(
  players: readonly { readonly id: number; readonly team: TeamId }[], teamMode: TeamMode,
): readonly { readonly col: 0 | 1; readonly row: number }[] {
  const counts = [0, 0];
  return players.map((p, i) => {
    const col: 0 | 1 = teamMode === 'ffa' ? (i % 2 === 1 ? 1 : 0) : (p.team === 0 ? 0 : 1);
    const row = counts[col] ?? 0;
    counts[col] = row + 1;
    return { col, row };
  });
}

/** 下中央の帯 (ヒント / スキップ案内 / カウントダウン中のラウンド名) の既定の寸法。 */
export const BOTTOM_BAND = { h: 56, pad: 48, countdownW: 640, bottom: 16 } as const;

/** 文字の幅の見積もり (全角 1em、それ以外 0.6em)。 */
export function textWidthPx(text: string, fontPx: number): number {
  let w = 0;
  for (const ch of text) w += ch.charCodeAt(0) >= 0x2e80 ? fontPx : fontPx * 0.6;
  return w;
}

/** 下中央の帯の幅 = 文字幅 + 48px (画面の幅 - 80 まで)。描画と頭上タグの避ける矩形で同じ値を使う。 */
export function bottomBandWidth(text: string, fontPx: number, viewW = 1280): number {
  return Math.min(viewW - 80, Math.ceil(textWidthPx(text, fontPx) * 1.05) + BOTTOM_BAND.pad);
}

/**
 * 画面の上に常に出ている HUD の矩形 (左右のパネル群、潮ゲージ、表示中の下中央の帯)。
 * bottomBand = 下中央の帯の幅 (null / false = 出ていない。true = 既定の幅 880)。bandH はその高さ。
 */
export function hudRects(
  players: readonly { readonly id: number; readonly team: TeamId }[], teamMode: TeamMode, bottomBand: boolean | number | null, viewW = 1280, viewH = 720,
  bandH: number = BOTTOM_BAND.h,
): readonly Rect[] {
  const rows = [0, 0];
  for (const s of panelSlots(players, teamMode)) rows[s.col] = Math.max(rows[s.col] ?? 0, s.row + 1);
  const rects: Rect[] = [{ x: (viewW - 420) / 2, y: 12, w: 420, h: 78 }];
  rows.forEach((n, col) => {
    if (n > 0) rects.push({ x: col === 0 ? PANEL.edge : viewW - PANEL.edge - PANEL.w, y: PANEL.edge, w: PANEL.w, h: n * PANEL.h + (n - 1) * PANEL.gap });
  });
  const bandW = bottomBand === true ? 880 : typeof bottomBand === 'number' ? bottomBand : 0;
  if (bandW > 0) rects.push({ x: (viewW - bandW) / 2, y: viewH - BOTTOM_BAND.bottom - bandH, w: bandW, h: bandH });
  return rects;
}

/** 吹き出しの中心 x を [w/2+pad, viewW-w/2-pad] に、上端 y を minTop (パネルの下) 以上に収める。 */
export function clampBubble(cx: number, top: number, w: number, viewW: number, minTop = 190, pad = 8): { readonly cx: number; readonly top: number } {
  return { cx: Math.min(Math.max(cx, w / 2 + pad), viewW - w / 2 - pad), top: Math.max(top, minTop) };
}
