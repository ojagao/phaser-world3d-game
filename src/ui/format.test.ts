import { describe, expect, it } from 'vitest';
import type { LobbySlot } from '../app/flowTypes';
import { UI_TEXT } from '../config/text';
import type { ScoreGain } from '../sim/types';
import {
  avoidRects, teamWinGain, clampBubble, clampTagToEdge, countHumans, hudRects, bottomBandWidth, panelSlots, formatGains, journeyNightState, labelWithSlot, lobbyCardLines, pickLabel, rankOf, resultOptions, sortByScore, tideGaugeSteps, wrapJa,
} from './format';

const gain = (id: 0 | 1 | 2 | 3, reason: ScoreGain['reason'], points: number): ScoreGain => ({ id, reason, points });

describe('formatGains', () => {
  it('同じ理由は点をまとめ、勝ち → KO の順に並べる', () => {
    const gains = [gain(0, 'ko', 1), gain(0, 'first', 3), gain(0, 'ko', 1), gain(1, 'second', 1)];
    expect(formatGains(gains, 0)).toBe('+3 1位  +2 KO');
    expect(formatGains(gains, 1)).toBe('+1 2位');
  });
  it('道連れは KO のあとに出す', () => {
    expect(formatGains([gain(2, 'assist', 1), gain(2, 'ko', 1)], 2)).toBe('+1 KO  +1 道連れ');
  });
  it('得点なしは空の文字列', () => {
    expect(formatGains([], 0)).toBe('');
    expect(formatGains([gain(1, 'first', 3)], 0)).toBe('');
    expect(formatGains([gain(0, 'ko', 0)], 0)).toBe('');
  });
});

describe('tideGaugeSteps', () => {
  it('到達した段は done、次の段は next、残りは todo', () => {
    expect(tideGaugeSteps(0, 6, false)).toEqual(['done', 'next', 'todo', 'todo', 'todo', 'todo']);
    expect(tideGaugeSteps(2, 6, true)).toEqual(['done', 'done', 'done', 'next', 'todo', 'todo']);
  });
  it('最後の段では next が無い', () => {
    expect(tideGaugeSteps(5, 6, false)).toEqual(['done', 'done', 'done', 'done', 'done', 'done']);
  });
  it('範囲外の段は端に丸める', () => {
    expect(tideGaugeSteps(-3, 3, false)).toEqual(['done', 'next', 'todo']);
    expect(tideGaugeSteps(99, 3, false)).toEqual(['done', 'done', 'done']);
    expect(tideGaugeSteps(0, 0, false)).toEqual([]);
  });
});

describe('clampTagToEdge', () => {
  const W = 1280;
  const H = 720;
  const M = 30;
  it('画面内のタグはそのまま (向きは edgeAngle)', () => {
    expect(clampTagToEdge(400, 300, 1, W, H, M)).toEqual({ x: 400, y: 300, rotation: 1 });
  });
  it('四辺: 中心から見た角度の先の縁に出る', () => {
    const right = clampTagToEdge(2000, 360, 0, W, H, M);
    expect(right.x).toBeCloseTo(W - M); expect(right.y).toBeCloseTo(H / 2); expect(right.rotation).toBe(0);
    const bottom = clampTagToEdge(640, 2000, Math.PI / 2, W, H, M);
    expect(bottom.x).toBeCloseTo(W / 2); expect(bottom.y).toBeCloseTo(H - M);
    const left = clampTagToEdge(-900, 360, Math.PI, W, H, M);
    expect(left.x).toBeCloseTo(M); expect(left.y).toBeCloseTo(H / 2);
    const top = clampTagToEdge(640, -900, -Math.PI / 2, W, H, M);
    expect(top.x).toBeCloseTo(W / 2); expect(top.y).toBeCloseTo(M);
  });
  it('四隅: 角へ向かう角度は角に出る', () => {
    const a = Math.atan2(H / 2 - M, W / 2 - M);
    const br = clampTagToEdge(5000, 5000, a, W, H, M);
    expect(br.x).toBeCloseTo(W - M); expect(br.y).toBeCloseTo(H - M);
    const tl = clampTagToEdge(-5000, -5000, a + Math.PI, W, H, M);
    expect(tl.x).toBeCloseTo(M); expect(tl.y).toBeCloseTo(M);
    const tr = clampTagToEdge(5000, -5000, -a, W, H, M);
    expect(tr.x).toBeCloseTo(W - M); expect(tr.y).toBeCloseTo(M);
    const bl = clampTagToEdge(-5000, 5000, Math.PI - a, W, H, M);
    expect(bl.x).toBeCloseTo(M); expect(bl.y).toBeCloseTo(H - M);
  });
  it('斜めの角度は縁の内側に収まる', () => {
    const p = clampTagToEdge(3000, 900, 0.3, W, H, M);
    expect(p.x).toBeGreaterThanOrEqual(M - 1e-6); expect(p.x).toBeLessThanOrEqual(W - M + 1e-6);
    expect(p.y).toBeGreaterThanOrEqual(M - 1e-6); expect(p.y).toBeLessThanOrEqual(H - M + 1e-6);
    expect(Math.atan2(p.y - H / 2, p.x - W / 2)).toBeCloseTo(0.3);
  });
});

const slot = (over: Partial<LobbySlot>): LobbySlot => ({
  kind: 'empty', device: null, ready: false, botLevel: 'normal', botStyle: 'rusher', team: 0, notice: null, ...over,
});
const KB1 = { move: 'WASD', dash: 'Q', burst: 'E' };

describe('lobbyCardLines', () => {
  it('人間: 状態の行と操作表 (移動 / ダッシュ / 爆ぜ)', () => {
    expect(lobbyCardLines(slot({ kind: 'human', device: 'kb1' }), KB1)).toEqual([UI_TEXT.lobby.joined, '移動 WASD', 'ダッシュ Q', '爆ぜ E']);
    expect(lobbyCardLines(slot({ kind: 'human', device: 'kb1', ready: true }), KB1)[0]).toBe('準備OK');
  });
  it('CPU: 性格と強さを出し、操作表は出さない', () => {
    expect(lobbyCardLines(slot({ kind: 'bot', botStyle: 'camper', botLevel: 'hard' }), null)).toEqual(['CPU', '待ち伏せ / つよい']);
  });
  it('未参加: 参加の案内だけ', () => {
    expect(lobbyCardLines(slot({}), null)).toEqual([UI_TEXT.lobby.empty]);
    expect(lobbyCardLines(slot({}), KB1)).toEqual([UI_TEXT.lobby.empty]);
  });
  it('パッド未接続: 認識の案内', () => {
    expect(lobbyCardLines(slot({ kind: 'human', device: 'pad1' }), null)).toEqual([UI_TEXT.lobby.joined, 'パッドのボタンを押すと認識します']);
  });
  it('矢印キー無効の注意は最後の行に移動キー付きで出る', () => {
    const lines = lobbyCardLines(slot({ kind: 'human', device: 'kb1', notice: 'arrowsOff' }), KB1);
    expect(lines[lines.length - 1]).toBe(`${UI_TEXT.lobby.arrowsOff} → WASD`);
    expect(lines).toHaveLength(5);
  });
});

describe('wrapJa', () => {
  it('幅に収まるように全角は1字 = 1em、半角は0.6em で折り返す', () => {
    expect(wrapJa('あいうえおかきくけこ', 100, 20)).toBe('あいうえお\nかきくけこ');
    expect(wrapJa('ABCDEFGHIJ', 60, 20)).toBe('ABCDE\nFGHIJ');
  });
  it('行頭に句読点や閉じ括弧を置かない', () => {
    expect(wrapJa('あいうえお、かき', 100, 20)).toBe('あいうえお、\nかき');
  });
  it('改行はそのまま、幅が無制限なら変えない', () => {
    expect(wrapJa('あ\nい', 100, 20)).toBe('あ\nい');
    expect(wrapJa('あいうえお', 0, 20)).toBe('あいうえお');
  });
});

describe('補助', () => {
  it('人間の枠を数える', () => {
    expect(countHumans([slot({ kind: 'human' }), slot({ kind: 'bot' }), slot({ kind: 'human' }), slot({})])).toBe(2);
  });
  it('旅の夜の状態: クリア済み / 選べる / まだ', () => {
    expect(journeyNightState(1, 0)).toBe('open');
    expect(journeyNightState(2, 0)).toBe('locked');
    expect(journeyNightState(2, 2)).toBe('cleared');
    expect(journeyNightState(3, 2)).toBe('open');
    expect(journeyNightState(6, 6)).toBe('cleared');
  });
  it('ラベル: CPU は CPU、人間は 1P〜4P', () => {
    expect(pickLabel(2, false)).toBe('3P');
    expect(pickLabel(1, true)).toBe('CPU');
  });
});

describe('labelWithSlot', () => {
  it('CPU には枠の番号を添え、人間はそのまま', () => {
    expect(labelWithSlot('CPU', 2)).toBe('CPU3');
    expect(labelWithSlot('1P', 0)).toBe('1P');
  });
});

describe('resultOptions', () => {
  it('対戦と今日の島は もう一度 / ロビーへ / タイトルへ', () => {
    expect(resultOptions('versus', null)).toEqual(['again', 'lobby', 'title']);
    expect(resultOptions('daily', null)).toEqual(['again', 'lobby', 'title']);
  });
  it('journey でも journey が null のときは 地図へ / タイトルへ (flow の resultOptions と同じ並び)', () => {
    expect(resultOptions('journey', null)).toEqual(['map', 'title']);
  });
  it('ひとり旅の勝ち: 次の夜へ (第6夜はなし)', () => {
    expect(resultOptions('journey', { night: 2, lives: 3, cleared: true })).toEqual(['nextNight', 'map', 'title']);
    expect(resultOptions('journey', { night: 6, lives: 3, cleared: true })).toEqual(['map', 'title']);
  });
  it('ひとり旅の負け: 残機があれば もう一度、0 なら出さない', () => {
    expect(resultOptions('journey', { night: 2, lives: 2, cleared: false })).toEqual(['again', 'map', 'title']);
    expect(resultOptions('journey', { night: 2, lives: 0, cleared: false })).toEqual(['map', 'title']);
  });
});

describe('rankOf / sortByScore', () => {
  it('同点は同じ順位、次は飛ばす', () => {
    const scores = [5, 9, 5, 0];
    const rank = rankOf([0, 1, 2, 3], scores);
    expect([rank.get(1), rank.get(0), rank.get(2), rank.get(3)]).toEqual([1, 2, 2, 4]);
    expect(sortByScore([3, 2, 1, 0], scores)).toEqual([1, 0, 2, 3]);
  });
});

describe('avoidRects / hudRects', () => {
  const rects = hudRects([0, 1, 2, 3].map((id) => ({ id, team: id as 0 | 1 | 2 | 3 })), 'ffa', false);
  const inside = (p: { x: number; y: number }, r: { x: number; y: number; w: number; h: number }): boolean => p.x > r.x - 8 && p.x < r.x + r.w + 8 && p.y > r.y - 8 && p.y < r.y + r.h + 8;

  it('左パネルの中の点は、パネルの外へ出る (画面の外側の辺は使わない)', () => {
    const p = avoidRects(34, 120, rects);
    expect(rects.some((r) => inside(p, r))).toBe(false);
    expect(p.x).toBeGreaterThanOrEqual(24);
    expect(p.y).toBeGreaterThanOrEqual(24);
  });
  it('潮ゲージの中の点は、ゲージの下へ出る', () => {
    const p = avoidRects(640, 40, rects);
    expect(p).toEqual({ x: 640, y: 98 });
  });
  it('矩形の外の点は変わらない。結果は何度通しても同じ', () => {
    expect(avoidRects(640, 400, rects)).toEqual({ x: 640, y: 400 });
    const p = avoidRects(300, 100, rects);
    expect(avoidRects(p.x, p.y, rects)).toEqual(p);
  });
  it('ヒント帯は表示中だけ矩形になる', () => {
    const on = hudRects([{ id: 0, team: 0 }], 'ffa', true);
    expect(avoidRects(640, 680, on).y).toBeLessThan(648);
    expect(avoidRects(640, 680, hudRects([{ id: 0, team: 0 }], 'ffa', false))).toEqual({ x: 640, y: 680 });
  });
  it('下中央の帯は幅を引数で受ける。カウントダウン中 (下中央の矩形) も避ける', () => {
    const one = [{ id: 0, team: 0 as const }];
    const narrow = hudRects(one, 'ffa', 300);
    expect(narrow[narrow.length - 1]).toEqual({ x: 490, y: 648, w: 300, h: 56 });
    const countdown = hudRects(one, 'ffa', 640);
    expect(avoidRects(640, 684, countdown).y).toBeLessThan(648);
    expect(avoidRects(640, 684, hudRects(one, 'ffa', null))).toEqual({ x: 640, y: 684 });
  });
  it('bottomBandWidth: 文字幅 + 48 で、画面幅 - 80 を超えない', () => {
    expect(bottomBandWidth('あ', 24)).toBeGreaterThan(24 + 48 - 1);
    expect(bottomBandWidth('あ'.repeat(100), 24)).toBe(1200);
  });
  it('パネルの行数: 1 人なら右は無い。チーム戦は左 = チーム 0', () => {
    expect(hudRects([{ id: 0, team: 0 }], 'ffa', false)).toHaveLength(2);
    const slots = panelSlots([{ id: 0, team: 0 }, { id: 1, team: 1 }, { id: 2, team: 0 }, { id: 3, team: 1 }], 'pairs');
    expect(slots).toEqual([{ col: 0, row: 0 }, { col: 1, row: 0 }, { col: 0, row: 1 }, { col: 1, row: 1 }]);
    const mixed = panelSlots([{ id: 0, team: 0 }, { id: 1, team: 0 }, { id: 2, team: 1 }, { id: 3, team: 1 }], 'pairs');
    expect(mixed.map((s) => s.col)).toEqual([0, 0, 1, 1]);
  });
});

describe('clampBubble', () => {
  it('左端のタグの吹き出しを画面の中へ。上端はパネルの下', () => {
    expect(clampBubble(80, 100, 300, 1280)).toEqual({ cx: 158, top: 190 });
    expect(clampBubble(1270, 400, 300, 1280)).toEqual({ cx: 1122, top: 400 });
    expect(clampBubble(640, 400, 300, 1280)).toEqual({ cx: 640, top: 400 });
  });
});

describe('チーム戦の得点表示', () => {
  const gains = [gain(0, 'first', 3), gain(1, 'first', 3), gain(0, 'ko', 1), gain(2, 'ko', 1)];
  it('メンバー行は 1位 / 2位 を除き、KO と道連れだけ', () => {
    expect(formatGains(gains, 0, false)).toBe('+1 KO');
    expect(formatGains(gains, 1, false)).toBe('');
    expect(formatGains(gains, 0)).toBe('+3 1位  +1 KO');
  });
  it('チームの勝ちは 1 回だけ。勝っていないチームは空', () => {
    expect(teamWinGain(gains, [0, 1])).toBe('+3 1位');
    expect(teamWinGain(gains, [2, 3])).toBe('');
  });
});
