import { describe, expect, it } from 'vitest';
import { FEEL } from '../config/feel/impact';
import { makeTestPlayer, makeTestRound } from '../sim/testing';
import type { SimEvent } from '../sim/types';
import { EMPTY_COMBO, routeFeel } from './feelRouter';

const state = makeTestRound({ time: 10 });
const at = { x: 1, y: 2, z: 3 };

function dashHit(over: Partial<Extract<SimEvent, { type: 'dashHit' }>> = {}): SimEvent {
  return { type: 'dashHit', attacker: 0, victim: 1, ...at, dirX: 1, dirZ: 0, power: 0.5, ...over };
}

describe('routeFeel: B-6 の表', () => {
  it('ダッシュ命中', () => {
    const { command: c } = routeFeel([dashHit()], state, EMPTY_COMBO);
    expect(c).toMatchObject({ hitstopMs: 70, trauma: 0.30, fov: 1.0 });
    expect(c.rumbles).toEqual([{ id: 0, strong: 0.5, weak: 0.3, ms: 90 }, { id: 1, strong: 0.8, weak: 0.5, ms: 140 }]);
    expect(c.sfx[0]).toMatchObject({ id: 'hit', x: 1, y: 2, z: 3, pitchStep: 0 });
  });
  it('相殺: 両者が振動する', () => {
    const { command: c } = routeFeel([{ type: 'clash', a: 0, b: 3, ...at }], state, EMPTY_COMBO);
    expect(c).toMatchObject({ hitstopMs: 110, trauma: 0.5, fov: 1.5 });
    expect(c.rumbles.map((r) => r.id).sort()).toEqual([0, 3]);
    expect(c.rumbles[0]).toMatchObject({ strong: 0.8, weak: 0.8, ms: 150 });
  });
  it('爆ぜ: 空振りは揺れだけ、命中でヒットストップ 40 と揺れ +0.10', () => {
    const burst = routeFeel([{ type: 'burst', id: 1, ...at, radius: 2.6 }], state, EMPTY_COMBO).command;
    expect(burst).toMatchObject({ hitstopMs: 0, trauma: 0.15, fov: 0 });
    expect(burst.rumbles).toEqual([{ id: 1, strong: 0.3, weak: 0.3, ms: 80 }]);
    const hit = routeFeel([{ type: 'burstHit', attacker: 0, victim: 2, ...at, power: 0.4 }], state, EMPTY_COMBO).command;
    expect(hit).toMatchObject({ hitstopMs: 40, trauma: 0.10 });
    expect(hit.rumbles).toEqual([]);
  });
  it('花火の爆発: 半径7u以内の全員だけ振動する', () => {
    const s = makeTestRound({ players: [makeTestPlayer({ id: 0, x: 2, z: 0 }), makeTestPlayer({ id: 1, x: 20, z: 0 }), makeTestPlayer({ id: 3, x: 0, z: 6 })] });
    const e: SimEvent = { type: 'explosion', source: 'firework', by: 0, x: 0, y: 0, z: 0, radius: 4, inWater: false };
    const { command: c } = routeFeel([e], s, EMPTY_COMBO);
    expect(c).toMatchObject({ hitstopMs: 90, trauma: 0.6, fov: 2.0 });
    expect(c.rumbles.map((r) => r.id).sort()).toEqual([0, 3]);
    expect(c.rumbles[0]).toMatchObject({ strong: 0.7, weak: 0.6, ms: 200 });
  });
  it('流星の着弾: 全員が振動する', () => {
    const e: SimEvent = { type: 'explosion', source: 'meteor', by: null, ...at, radius: 3.6, inWater: false };
    const { command: c } = routeFeel([e], state, EMPTY_COMBO);
    expect(c).toMatchObject({ hitstopMs: 80, trauma: 0.7, fov: 2.5 });
    expect(c.rumbles).toHaveLength(4);
  });
  it('入水と消灯', () => {
    const splash = routeFeel([{ type: 'splash', id: 2, x: 0, z: 0, waterY: 1 }], state, EMPTY_COMBO).command;
    expect(splash).toMatchObject({ hitstopMs: 0, trauma: 0.08 });
    expect(splash.rumbles).toEqual([{ id: 2, strong: 0.2, weak: 0.4, ms: 100 }]);
    const out = routeFeel([{ type: 'extinguish', id: 3, x: 0, z: 0, waterY: 1, by: 0, assistBy: null, landX: 0, landZ: 0, last: false, cause: 'water' }], state, EMPTY_COMBO).command;
    expect(out).toMatchObject({ hitstopMs: 60, trauma: 0.5, fov: 1.5, slow: null });   // 攻撃側が人間 (0P) なので表の値
    expect(out.rumbles).toEqual([{ id: 3, strong: 1, weak: 1, ms: 300 }]);
  });
  it('最後の KO でスロー (0.3 倍、保持 + 戻しの合計秒) と全員の振動', () => {
    const e: SimEvent = { type: 'extinguish', id: 3, x: 0, z: 0, waterY: 1, by: 0, assistBy: null, landX: 0, landZ: 0, last: true, cause: 'water' };
    const { command: c } = routeFeel([e], state, EMPTY_COMBO);
    expect(c.slow).toEqual({ scale: 0.3, sec: FEEL.lastKo.slowSec + FEEL.lastKo.slowReturnSec });
    expect(c).toMatchObject({ hitstopMs: 0, trauma: 0.6, fov: 3.0 });
    expect(c.rumbles).toHaveLength(4);
  });
  it('最後の KO だけ fovHoldSec が 1.2。通常の消灯・ダッシュ命中は 0。他の出来事と混ざっても 1.2', () => {
    const base = { x: 0, z: 0, waterY: 1, assistBy: null, landX: 0, landZ: 0, by: 0 as const, cause: 'water' as const };
    const last: SimEvent = { type: 'extinguish', id: 3, ...base, last: true };
    const normal: SimEvent = { type: 'extinguish', id: 3, ...base, last: false };
    expect(routeFeel([last], state, EMPTY_COMBO).command.fovHoldSec).toBe(1.2);
    expect(routeFeel([normal], state, EMPTY_COMBO).command.fovHoldSec).toBe(0);
    expect(routeFeel([dashHit()], state, EMPTY_COMBO).command.fovHoldSec).toBe(0);
    expect(routeFeel([dashHit(), last, normal, dashHit()], state, EMPTY_COMBO).command.fovHoldSec).toBe(1.2);
  });
  it('潮の上昇、アイテム取得、そのほかの音', () => {
    const rise = routeFeel([{ type: 'tideRise', stage: 1, toLevel: 3 }], state, EMPTY_COMBO).command;
    expect(rise).toMatchObject({ trauma: 0.1, hitstopMs: 0 });
    expect(rise.sfx[0]?.id).toBe('tideRise');
    const pick = routeFeel([{ type: 'itemPickup', id: 1, kind: 'oil', by: 2, ...at }], state, EMPTY_COMBO).command;
    expect(pick.rumbles).toEqual([{ id: 2, strong: 0.2, weak: 0.2, ms: 60 }]);
    expect(pick.sfx[0]?.id).toBe('pickup');
    const ids = routeFeel([
      { type: 'dashStart', id: 0, ...at, dirX: 1, dirZ: 0, firework: false },
      { type: 'tideWarning', stage: 1, toLevel: 3 },
      { type: 'gust', id: 1, x: 0, z: 0, radius: 3, hits: 0 },
    ], state, EMPTY_COMBO).command.sfx.map((s) => s.id);
    expect(ids).toEqual(['dash', 'bell', 'gust']);
  });
  it('出来事のないフレームは空の指示', () => {
    const { command, combo } = routeFeel([], state, EMPTY_COMBO);
    expect(command).toMatchObject({ hitstopMs: 0, trauma: 0, fov: 0, fovHoldSec: 0, slow: null, rumbles: [], sfx: [] });
    expect(combo).toBe(EMPTY_COMBO);
  });
  it('複数の出来事は、ヒットストップが最大、揺れが合計 (上限1)、振動は同じ人でまとめる', () => {
    const { command: c } = routeFeel([dashHit(), dashHit({ attacker: 2, victim: 1 }), { type: 'clash', a: 0, b: 1, ...at }], state, EMPTY_COMBO);
    expect(c.hitstopMs).toBe(110);
    expect(c.trauma).toBe(1);
    expect(new Set(c.rumbles.map((r) => r.id)).size).toBe(c.rumbles.length);
  });
});

describe('routeFeel: 連続ヒットの段上げ', () => {
  it('同じ相手に2.5秒以内に当て続けると pitchStep が上がり、最大 5', () => {
    let combo = EMPTY_COMBO;
    const steps: number[] = [];
    for (let i = 0; i < 8; i++) {
      const r = routeFeel([dashHit()], makeTestRound({ time: 10 + i * 0.3 }), combo);
      combo = r.combo;
      steps.push(r.command.sfx[0]?.pitchStep ?? -1);
    }
    expect(steps).toEqual([0, 1, 2, 3, 4, 5, 5, 5]);
  });
  it('2.5秒あくと0に戻る。相手が変わっても戻る', () => {
    const first = routeFeel([dashHit()], makeTestRound({ time: 10 }), EMPTY_COMBO);
    const second = routeFeel([dashHit()], makeTestRound({ time: 11 }), first.combo);
    expect(second.command.sfx[0]?.pitchStep).toBe(1);
    const late = routeFeel([dashHit()], makeTestRound({ time: 13.6 }), second.combo);
    expect(late.command.sfx[0]?.pitchStep).toBe(0);
    const other = routeFeel([dashHit({ victim: 2 })], makeTestRound({ time: 11.1 }), second.combo);
    expect(other.command.sfx[0]?.pitchStep).toBe(0);
  });
  it('攻撃側ごとに別々に数え、引数を書き換えない', () => {
    const a = routeFeel([dashHit()], state, EMPTY_COMBO);
    const b = routeFeel([dashHit({ attacker: 2 })], makeTestRound({ time: 10.1 }), a.combo);
    expect(b.command.sfx[0]?.pitchStep).toBe(0);
    expect(EMPTY_COMBO.steps).toEqual([0, 0, 0, 0]);
    expect(b.combo.steps).toEqual([0, 0, 0, 0]);
    expect(b.combo.victims[0]).toBe(1);
  });
  it('爆ぜの命中も連続ヒットに数える', () => {
    const a = routeFeel([dashHit()], state, EMPTY_COMBO);
    const b = routeFeel([{ type: 'burstHit', attacker: 0, victim: 1, ...at, power: 0.4 }], makeTestRound({ time: 11 }), a.combo);
    expect(b.command.sfx[0]?.pitchStep).toBe(1);
  });
});

describe('routeFeel: 振動の対象', () => {
  it('チームや bot に関係なく、イベントの id に対して出る', () => {
    const s = makeTestRound({ time: 5 }, { ids: [0, 2] });
    const { command: c } = routeFeel([dashHit({ attacker: 2, victim: 0 })], s, EMPTY_COMBO);
    expect(c.rumbles.map((r) => r.id)).toEqual([2, 0]);
    const all = routeFeel([{ type: 'tideRise', stage: 1, toLevel: 3 }], s, EMPTY_COMBO).command;
    expect(all.rumbles.map((r) => r.id)).toEqual([0, 2]);
  });
});

describe('routeFeel: CPU 同士の当たりのヒットストップ', () => {
  // 既定の state は 0P だけが人間 (1〜3P は CPU)
  const botClash: SimEvent = { type: 'clash', a: 2, b: 3, ...at };
  const burstHit = (attacker: 0 | 1 | 2 | 3, victim: 0 | 1 | 2 | 3): SimEvent => ({ type: 'burstHit', attacker, victim, ...at, power: 0.5 } as SimEvent);
  const noHuman = makeTestRound({ time: 10, players: state.players.map((p) => ({ ...p, alive: p.isBot })) });

  it('CPU 同士 + 人間が生存 → 0ms (揺れ・音・振動は出る)', () => {
    for (const e of [dashHit({ attacker: 2, victim: 1 }), botClash, burstHit(2, 1)]) {
      const c = routeFeel([e], state, EMPTY_COMBO).command;
      expect(c.hitstopMs).toBe(0);
      expect(c.sfx.length).toBeGreaterThan(0);
    }
    const dash = routeFeel([dashHit({ attacker: 2, victim: 1 })], state, EMPTY_COMBO).command;
    expect(dash.trauma).toBe(0.3);
    expect(dash.rumbles).toHaveLength(2);
  });
  it('人間が当事者 (攻撃側でも被弾側でも) なら表の値', () => {
    expect(routeFeel([dashHit({ attacker: 0, victim: 1 })], state, EMPTY_COMBO).command.hitstopMs).toBe(70);
    expect(routeFeel([dashHit({ attacker: 2, victim: 0 })], state, EMPTY_COMBO).command.hitstopMs).toBe(70);
    expect(routeFeel([{ type: 'clash', a: 0, b: 3, ...at }], state, EMPTY_COMBO).command.hitstopMs).toBe(110);
  });
  it('生存中の人間がいない (観戦・デモ) ときは今のまま', () => {
    expect(routeFeel([dashHit({ attacker: 2, victim: 1 })], noHuman, EMPTY_COMBO).command.hitstopMs).toBe(70);
    expect(routeFeel([botClash], noHuman, EMPTY_COMBO).command.hitstopMs).toBe(110);
  });
  it('当事者が全員 CPU の消灯は、人間が生存中なら 0ms、人間が当事者・観戦中・最後の KO は今のまま', () => {
    const out = (id: 0 | 1 | 2 | 3, by: 0 | 1 | 2 | 3 | null, last = false): SimEvent =>
      ({ type: 'extinguish', id, x: 0, z: 0, waterY: 1, by, assistBy: null, landX: 0, landZ: 0, last, cause: 'water' });
    const ms = (e: SimEvent, s = state): number => routeFeel([e], s, EMPTY_COMBO).command.hitstopMs;
    expect(ms(out(3, 2))).toBe(0);
    expect(ms(out(3, null))).toBe(0);
    expect(ms(out(0, 2))).toBe(60);
    expect(ms(out(3, 0))).toBe(60);
    expect(ms(out(3, 2), noHuman)).toBe(60);
    expect(routeFeel([out(3, 2, true)], state, EMPTY_COMBO).command.slow).not.toBeNull();
  });
  it('流星の爆発のヒットストップは残る', () => {
    const e: SimEvent = { type: 'explosion', source: 'meteor', ...at } as SimEvent;
    expect(routeFeel([e], state, EMPTY_COMBO).command.hitstopMs).toBe(FEEL.explosionMeteor.hitstopMs);
  });
  it('explosionHit は被弾側の位置の hit、itemLost は小さい splash を出す', () => {
    const hit = routeFeel([{ type: 'explosionHit', victim: 1, by: 0, power: 0.5 }], state, EMPTY_COMBO).command;
    expect(hit.sfx.map((f) => f.id)).toEqual(['hit']);
    const lost = routeFeel([{ type: 'itemLost', id: 1, ...at }], state, EMPTY_COMBO).command;
    expect(lost.sfx).toMatchObject([{ id: 'splash', gain: 0.5 }]);
  });
  it('CPU 同士の当たりと人間の当たりが同じフレームにあれば、人間の分だけ残る', () => {
    expect(routeFeel([botClash, dashHit({ attacker: 0, victim: 1 })], state, EMPTY_COMBO).command.hitstopMs).toBe(70);
  });
});

describe('routeFeel: 改訂9 (灯気と奥義)', () => {
  const p0 = makeTestPlayer({ id: 0, x: 4, y: 1, z: 5 });
  const st = makeTestRound({ time: 10, players: [p0, makeTestPlayer({ id: 1 })] }, { ids: [0, 1] });

  it('奥義の発動: ヒットストップ 90ms、スロー 0.25 秒、強い揺れ、全員の振動、音', () => {
    const c = routeFeel([{ type: 'superRelease', id: 0, ...at, radius: 7.5 }], st, EMPTY_COMBO).command;
    expect(c.hitstopMs).toBe(90);
    expect(c.slow).toEqual({ scale: 0.3, sec: 0.25 });
    expect(c.trauma).toBeGreaterThanOrEqual(0.8);
    expect(c.rumbles).toHaveLength(2);
    expect(c.sfx.map((x) => x.id)).toEqual(['superRelease']);
  });

  it('奥義の構え、中断は音。構えは軽く揺れる', () => {
    const w = routeFeel([{ type: 'superWindup', id: 0, ...at, radius: 7.5 }], st, EMPTY_COMBO).command;
    expect(w.sfx.map((x) => x.id)).toEqual(['superWindup']);
    expect(w.hitstopMs).toBe(0);
    const c = routeFeel([{ type: 'superCancel', id: 0 }], st, EMPTY_COMBO).command;
    expect(c.sfx[0]).toMatchObject({ id: 'superCancel', x: 4, y: 1, z: 5 });
  });

  it('奥義の命中は hit の音と被弾者の振動', () => {
    const c = routeFeel([{ type: 'superHit', attacker: 0, victim: 1, ...at, power: 0.5 }], st, EMPTY_COMBO).command;
    expect(c.sfx[0]?.id).toBe('hit');
    expect(c.rumbles.map((r) => r.id)).toEqual([1]);
  });

  it('火種を拾う音は灯気が高いほど高い (pitchStep)。大火種は別の音', () => {
    const pick = (charge: number, big = false) =>
      routeFeel([{ type: 'emberPickup', id: 3, by: 0, value: 12, big, ...at, charge }], st, EMPTY_COMBO).command.sfx[0]!;
    expect(pick(12)).toMatchObject({ id: 'emberPickup', pitchStep: 1 });
    expect(pick(100).pitchStep).toBeGreaterThan(pick(12).pitchStep);
    expect(pick(50, true).id).toBe('emberBig');
  });

  it('大火種の予告の音。水没した火種は小さい水音', () => {
    expect(routeFeel([{ type: 'emberWarn', id: 3, ...at }], st, EMPTY_COMBO).command.sfx[0]?.id).toBe('emberWarn');
    const lost = routeFeel([{ type: 'emberLost', id: 3, ...at }], st, EMPTY_COMBO).command.sfx[0];
    expect(lost).toMatchObject({ id: 'splash', gain: 0.5 });
  });

  it('段が上がる音 (段 3 は superReady)。下がるときは鳴らさない', () => {
    const up = (level: 1 | 2 | 3) => routeFeel([{ type: 'chargeLevel', id: 0, level, up: true }], st, EMPTY_COMBO).command.sfx[0]!;
    expect(up(1)).toMatchObject({ id: 'chargeLevelUp', x: 4 });
    expect(up(2).id).toBe('chargeLevelUp');
    expect(up(3).id).toBe('superReady');
    expect(routeFeel([{ type: 'chargeLevel', id: 0, level: 0, up: false }], st, EMPTY_COMBO).command.sfx).toEqual([]);
  });

  it('風前の灯に入った瞬間の音', () => {
    expect(routeFeel([{ type: 'lowFlame', id: 0 }], st, EMPTY_COMBO).command.sfx[0]).toMatchObject({ id: 'lowFlame', x: 4 });
  });

  it('吹き消しは snuff の音。押し出しは今までどおり extinguish', () => {
    const e = (cause: 'water' | 'snuffed'): SimEvent => ({ type: 'extinguish', id: 1, x: 0, z: 0, waterY: 1, by: 0, assistBy: null, landX: 0, landZ: 0, last: false, cause });
    expect(routeFeel([e('snuffed')], st, EMPTY_COMBO).command.sfx[0]?.id).toBe('snuff');
    expect(routeFeel([e('water')], st, EMPTY_COMBO).command.sfx[0]?.id).toBe('extinguish');
  });

  it('いない席の chargeLevel / lowFlame でも落ちない', () => {
    expect(() => routeFeel([{ type: 'lowFlame', id: 3 }, { type: 'chargeLevel', id: 3, level: 3, up: true }], st, EMPTY_COMBO)).not.toThrow();
  });
});
