import { describe, expect, it } from 'vitest';
import { GHOST } from '../../config/tuning';
import { inputs, makeRound, ofType, player, pulse, run } from './coreFixtures.test';
import type { PlayerState } from '../types';

const ghost = (x: number, z: number, o: Partial<PlayerState> = {}): Partial<PlayerState> => ({
  alive: false, isBot: false, x, z, flame: 50, eliminatedAt: 1, ghost: { x, z, vx: 0, vz: 0, gustCd: 0, assisted: false }, ...o,
});

/** id 2 がヒトダマ。id 0 と 1 が生存。 */
const haunted = (o: Parameters<typeof makeRound>[0] = {}, opts: Parameters<typeof makeRound>[1] = {}) =>
  makeRound({ 0: { x: 2, z: 0 }, 1: { x: 15, z: 15 }, 2: ghost(0, 0), ...o }, { ids: [0, 1, 2], ...opts });

describe('ヒトダマの移動', () => {
  it('速度9まで加速して飛べる。外周26uを超えない', () => {
    const r = run(haunted(), 30, () => inputs({ 2: { moveX: 1 } }));
    const g = player(r.state, 2).ghost;
    expect(g?.vx).toBeCloseTo(GHOST.speed, 5);
    const far = run(haunted(), 200, () => inputs({ 2: { moveX: 1 } }));
    expect(Math.hypot(player(far.state, 2).ghost?.x ?? 0, player(far.state, 2).ghost?.z ?? 0)).toBeLessThanOrEqual(26 + 1e-9);
  });

  it('ghost の位置が PlayerState の x / z にも反映される', () => {
    const r = run(haunted(), 20, () => inputs({ 2: { moveZ: -1 } }));
    const p = player(r.state, 2);
    expect(p.z).toBeCloseTo(p.ghost?.z ?? 99, 9);
    expect(p.z).toBeLessThan(-1);
  });

  it('入力がなければ止まる', () => {
    const r = run(haunted(), 60, (i) => inputs({ 2: { moveX: i < 10 ? 1 : 0 } }));
    expect(player(r.state, 2).ghost?.vx).toBe(0);
  });

  it('ヒトダマには当たり判定がなく、生存者は素通りできる', () => {
    const s0 = haunted({ 0: { x: 0.2, z: 0 } });
    const r = run(s0, 10);
    expect(player(r.state, 0).x).toBeCloseTo(0.2, 6);
  });
});

describe('突風', () => {
  const press = pulse({ 2: { dash: true } });

  it('半径3の生存者を外向きに9で押し、0.18秒操作不能、ダメージなし', () => {
    const r = run(haunted(), 1, press);
    const g = ofType(r.events, 'gust')[0];
    expect(g?.id).toBe(2);
    expect(g?.hits).toBe(1);
    expect(g?.radius).toBe(3);
    const p = player(r.state, 0);
    expect(p.vx).toBeCloseTo(9, 6);
    expect(p.flame).toBe(100);
    expect(p.action).toBe('hitstun');
    expect(p.hitstunT).toBeCloseTo(GHOST.GUST_STUN, 6);
    expect(p.lastGustBy).toBe(2);
    expect(p.gustImmune).toBeCloseTo(1.5, 6);
    expect(player(r.state, 1).vx).toBe(0);
  });

  it('約1.5u 押される (A でも B でも出る)', () => {
    for (const key of ['dash', 'burst'] as const) {
      const r = run(haunted(), 40, pulse({ 2: { [key]: true } }));
      const dx = player(r.state, 0).x - 2;
      expect(dx).toBeGreaterThan(1.2);
      expect(dx).toBeLessThan(2.2);
    }
  });

  it('KO の認定には数えない (lastHitBy は変わらない)', () => {
    const r = run(haunted(), 1, press);
    expect(player(r.state, 0).lastHitBy).toBeNull();
  });

  it('2.5秒ごと。人間は botGustInterval に関わらず2.5秒', () => {
    const at = (t: number) => (i: number) => inputs({ 2: { dash: i === 0 || i === t } });
    const s0 = haunted();
    const cfg = { ...s0, config: { ...s0.config, botGustInterval: 4 } };
    expect(ofType(run(cfg, 160, at(100)).events, 'gust')).toHaveLength(1);
    expect(ofType(run(cfg, 160, at(152)).events, 'gust')).toHaveLength(2);
  });

  it('CPU のヒトダマは botGustInterval ごと (ひとり旅は4秒)', () => {
    const s0 = haunted({ 2: ghost(0, 0, { isBot: true }) });
    const cfg = { ...s0, config: { ...s0.config, botGustInterval: 4 } };
    const at = (t: number) => (i: number) => inputs({ 2: { dash: i === 0 || i === t } });
    expect(ofType(run(cfg, 250, at(200)).events, 'gust')).toHaveLength(1);
    expect(ofType(run(cfg, 250, at(245)).events, 'gust')).toHaveLength(2);
  });

  it('受けた相手は1.5秒間、別の突風が効かない', () => {
    const s0 = haunted({ 3: ghost(3.5, 0) }, { ids: [0, 1, 2, 3] });
    const r = run(s0, 60, (i) => inputs({ 2: { dash: i === 0 }, 3: { dash: i === 40 } }));
    const gusts = ofType(r.events, 'gust');
    expect(gusts).toHaveLength(2);
    expect(gusts[0]?.hits).toBe(1);
    expect(gusts[1]?.hits).toBe(0);
    const later = run(s0, 120, (i) => inputs({ 2: { dash: i === 0 }, 3: { dash: i === 100 } }));
    expect(ofType(later.events, 'gust')[1]?.hits).toBe(1);
  });

  it('チームメイトは押さない', () => {
    const s0 = haunted({ 0: { x: 2, z: 0, team: 2 } });
    const r = run(s0, 1, press);
    expect(ofType(r.events, 'gust')[0]?.hits).toBe(0);
    expect(player(r.state, 0).vx).toBe(0);
  });

  it('半径3の外は押さない', () => {
    const r = run(haunted({ 0: { x: 3.5, z: 0 } }), 1, press);
    expect(ofType(r.events, 'gust')[0]?.hits).toBe(0);
  });

  it('押された相手が3秒以内に消灯すると道連れ (assistBy)。決着後は突風が効かない', () => {
    const s0 = haunted();
    const ended = { ...s0, phase: 'ended' as const, endedAt: 1 };
    const r = run(ended, 3, press);
    expect(player(r.state, 0).vx).toBe(0);
    expect(ofType(r.events, 'gust')).toHaveLength(0);
  });
});
