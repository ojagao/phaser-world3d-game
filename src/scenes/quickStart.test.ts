import { describe, expect, it } from 'vitest';
import { buildQuickStart, normalizeQuickStart } from './quickStart';

const defaults = { dateKey: '2026-12-13', seed: 42 };

describe('normalizeQuickStart', () => {
  it('省略すると 人間1 + CPU3 の個人戦', () => {
    const { opts, warnings } = normalizeQuickStart(undefined);
    expect(warnings).toEqual([]);
    expect(opts).toMatchObject({ humans: 1, bots: 3, mode: 'versus', teamMode: 'ffa', botLevel: 'normal' });
  });

  it('範囲外の値は無視して警告する', () => {
    const { opts, warnings } = normalizeQuickStart({ humans: 9, goal: 7, island: 'moon', whim: 'rain', fixedRounds: 0, seed: -1 });
    expect(opts.humans).toBe(1);
    expect(opts.goal).toBe(10);
    expect(opts.island).toBe('random');
    expect(opts.whim).toBeNull();
    expect(opts.fixedRounds).toBeNull();
    expect(opts.seed).toBeNull();
    expect(warnings.length).toBe(6);
  });

  it('人間 + CPU が4を超えたら CPU を減らし、2未満なら足す', () => {
    const over = normalizeQuickStart({ humans: 3, bots: 4 });
    expect(over.opts).toMatchObject({ humans: 3, bots: 1 });
    expect(over.warnings).toHaveLength(1);
    const under = normalizeQuickStart({ humans: 1, bots: 0 });
    expect(under.opts).toMatchObject({ humans: 1, bots: 1 });
    expect(under.warnings).toHaveLength(1);
    expect(normalizeQuickStart({ humans: 0, bots: 1 }).opts).toMatchObject({ humans: 0, bots: 2 });
  });

  it('bots を省いた既定 (人間1 + CPU3) では warnings が空', () => {
    expect(normalizeQuickStart({}).warnings).toEqual([]);
    expect(normalizeQuickStart({ humans: 3 }).warnings).toEqual([]);
  });

  it('オブジェクトでない引数は既定値 + 警告', () => {
    const r = normalizeQuickStart('x');
    expect(r.opts.humans).toBe(1);
    expect(r.warnings).toHaveLength(1);
  });
});

describe('buildQuickStart', () => {
  it('humans 0 / bots 4: 全員 CPU、bindings は全部 null、fixedRounds と whim がそのまま入る', () => {
    const { opts } = normalizeQuickStart({ humans: 0, bots: 4, fixedRounds: 3, whim: 'fog', seed: 7 });
    const { config, bindings } = buildQuickStart(opts, defaults);
    expect(config.participants.map((p) => p.isBot)).toEqual([true, true, true, true]);
    expect(config.participants.map((p) => p.id)).toEqual([0, 1, 2, 3]);
    expect(bindings).toEqual([null, null, null, null]);
    expect(config.fixedRounds).toBe(3);
    expect(config.whimOverride).toBe('fog');
    expect(config.baseSeed).toBe(7);
    expect(config.mode).toBe('versus');
  });

  it('人間は kb1 から順に id 0 から割り当て、CPU は空いた席', () => {
    const { opts } = normalizeQuickStart({ humans: 2, bots: 2 });
    const { config, bindings } = buildQuickStart(opts, defaults);
    expect(bindings).toEqual(['kb1', 'kb2', null, null]);
    expect(config.participants.map((p) => p.isBot)).toEqual([false, false, true, true]);
    expect(config.baseSeed).toBe(42);
  });

  it('2対2 は A-4 の組み分け、CPU の性格は順に変わる', () => {
    const { opts } = normalizeQuickStart({ humans: 1, bots: 3, teamMode: 'pairs', botLevel: 'hard' });
    const { config } = buildQuickStart(opts, defaults);
    expect(config.teamMode).toBe('pairs');
    expect(new Set(config.participants.map((p) => p.team)).size).toBe(2);
    const bots = config.participants.filter((p) => p.isBot);
    expect(bots.every((p) => p.botLevel === 'hard')).toBe(true);
    expect(new Set(bots.map((p) => p.botStyle)).size).toBe(3);
  });

  it('協力で人間3人以上は個人戦に戻す', () => {
    const { opts } = normalizeQuickStart({ humans: 3, bots: 1, teamMode: 'humansVsCpu' });
    expect(buildQuickStart(opts, defaults).config.teamMode).toBe('ffa');
  });

  it('ひとり旅は第1夜、今日の島は dateKey の種', () => {
    const j = buildQuickStart(normalizeQuickStart({ mode: 'journey' }).opts, defaults);
    expect(j.config.mode).toBe('journey');
    expect(j.bindings[0]).toBe('kb1');
    const d = buildQuickStart(normalizeQuickStart({ mode: 'daily', humans: 1, bots: 3 }).opts, defaults);
    expect(d.config.mode).toBe('daily');
    expect(d.config.fixedRounds).toBe(3);
  });
});
