import { describe, expect, it } from 'vitest';
import { BURST } from '../../config/tuning';
import { inputs, makeRound, ofType, player, pulse, run, speedOf } from './coreFixtures.test';

const base = (o: Parameters<typeof makeRound>[0] = {}, opts: Parameters<typeof makeRound>[1] = {}) =>
  makeRound({ 0: { x: 0, z: 0 }, 1: { x: 2, z: 0 }, ...o }, { ids: [0, 1], ...opts });

describe('爆ぜ: 押した瞬間に出る', () => {
  it('B を押すと、押下から約0.08秒後に半径2.6で発動する', () => {
    let s = base();
    let burstStep = -1;
    let releaseStep = -1;
    for (let i = 0; i < 20 && burstStep < 0; i++) {
      const r = run(s, 1, () => inputs({ 0: { burst: i === 0 } }));
      s = r.state;
      if (releaseStep < 0 && player(s, 0).action === 'burstStartup') releaseStep = i;
      const e = ofType(r.events, 'burst')[0];
      if (e !== undefined) {
        burstStep = i;
        expect(e.radius).toBeCloseTo(2.6, 9);
        expect(e.id).toBe(0);
      }
    }
    expect(releaseStep).toBeGreaterThanOrEqual(0);
    // 押下 (step 0) から約 0.08 秒で発動する
    expect((burstStep + 1) / 60).toBeGreaterThanOrEqual(0.08 - 1e-9);
    expect((burstStep + 1) / 60).toBeLessThan(0.08 + 2 / 60);
  });

  it('半径内の相手に火力−8、後隙0.22、クールダウン0.7。半径外には当たらない', () => {
    const s0 = base({ 1: { x: 2, z: 0 }, 2: { x: 0, z: 3 } }, { ids: [0, 1, 2] });
    const r = run(s0, 10, pulse({ 0: { burst: true } }));
    expect(ofType(r.events, 'burstHit').map((e) => e.victim)).toEqual([1]);
    expect(player(r.state, 1).flame).toBe(100 - BURST.flameDamage);
    expect(player(r.state, 2).flame).toBe(100);
    expect(player(r.state, 0).action).toBe('recover');
    expect(player(r.state, 0).burstCd).toBeGreaterThan(0.6);
    expect(player(r.state, 0).stats.hitsDealt).toBe(1);
  });

  it('中心で100%、半径の端で edgeFalloff (80%) に減衰する', () => {
    const speedAt = (d: number) => {
      let s = base({ 1: { x: d, z: 0 } });
      for (let i = 0; i < 20; i++) {
        s = run(s, 1, () => inputs({ 0: { burst: i === 0 } })).state;
        if (player(s, 1).action === 'hitstun') return speedOf(player(s, 1));
      }
      return 0;
    };
    expect(speedAt(1.4) / speedAt(2.5)).toBeCloseTo((1 - (1 - BURST.edgeFalloff) * (1.4 / 2.6)) / (1 - (1 - BURST.edgeFalloff) * (2.5 / 2.6)), 3);
  });

  it('クールダウン中は新しく出ない', () => {
    const r = run(base(), 20, (i) => inputs({ 0: { burst: i === 0 || i === 12 } }));
    expect(ofType(r.events, 'burst')).toHaveLength(1);
  });
});

describe('爆ぜ: 長押ししても変わらない (改訂9b)', () => {
  /** 押下 (step 0) から burst イベントまでのステップ数。 */
  const pressToBurst = (holdSteps: number): number => {
    let s = base({ 1: { x: 15, z: 15 } });
    for (let i = 0; i < 120; i++) {
      const r = run(s, 1, () => inputs({ 0: { burst: i < holdSteps } }));
      s = r.state;
      if (ofType(r.events, 'burst').length > 0) return i + 1;
    }
    return -1;
  };

  it('押す長さによらず、押下から同じステップ数で発動する', () => {
    const tap = pressToBurst(1);
    expect(tap).toBeGreaterThanOrEqual(5);
    expect(tap).toBeLessThanOrEqual(6);
    for (const steps of [2, 10, 30, 60, 100]) expect(pressToBurst(steps)).toBe(tap);
  });

  it('2 秒押し続けても爆ぜは 1 回だけで、半径も火力も吹き飛びも短押しと同じ', () => {
    const fire = (holdSteps: number) => {
      const r = run(base({ 1: { x: 1.5, z: 0 } }), 120, (i) => inputs({ 0: { burst: i < holdSteps } }));
      return { bursts: ofType(r.events, 'burst'), victim: player(r.state, 1), me: player(r.state, 0) };
    };
    const tap = fire(1);
    const held = fire(120);
    expect(held.bursts).toHaveLength(1);
    expect(held.bursts[0]?.radius).toBe(BURST.radius);
    expect(held.victim.flame).toBe(100 - BURST.flameDamage);
    expect(held.victim.flame).toBe(tap.victim.flame);
    expect(speedOf(held.victim)).toBeCloseTo(speedOf(tap.victim), 9);
    expect(held.me.stats.hitsDealt).toBe(tap.me.stats.hitsDealt);
  });

  it('押し続けていても、爆ぜのあとは通常の速さで動ける', () => {
    const s = run(base({ 1: { x: 15, z: 15 } }), 120, () => inputs({ 0: { burst: true, moveX: 1 } }));
    expect(speedOf(player(s.state, 0))).toBeGreaterThan(6);
  });

  it('クールダウンが明けても、押しっぱなしでは次の爆ぜが出ない (押し直しが要る)', () => {
    const r = run(base(), 240, () => inputs({ 0: { burst: true } }));
    expect(ofType(r.events, 'burst')).toHaveLength(1);
  });

  it('爆ぜを押し直せばクールダウン明けにもう一度出る', () => {
    const r = run(base(), 120, (i) => inputs({ 0: { burst: i % 60 < 30 } }));
    expect(ofType(r.events, 'burst')).toHaveLength(2);
  });

  it('溜めに関する状態もイベントも存在しない', () => {
    const r = run(base(), 120, () => inputs({ 0: { burst: true } }));
    const types = new Set(r.events.map((e) => e.type as string));
    expect(types.has('chargeStart')).toBe(false);
    expect(types.has('chargeEnd')).toBe(false);
    expect('chargeT' in player(r.state, 0)).toBe(false);
    expect(Object.keys(BURST).sort()).toEqual(['airInvulnLift', 'cooldown', 'edgeFalloff', 'flameDamage', 'hitstun', 'knockback', 'lift', 'radius', 'recovery', 'startup']);
  });

  it('水中では爆ぜもダッシュも出ない', () => {
    const s0 = base({ 0: { inWater: true, waterSkipReady: false, drown: 0.5 } }, { peak01: 0.05 });
    const r = run(s0, 20, (i) => inputs({ 0: { burst: i === 0, dash: i === 0 } }));
    expect(ofType(r.events, 'dashStart')).toHaveLength(0);
    expect(ofType(r.events, 'burst')).toHaveLength(0);
  });
});
