import { afterEach, describe, expect, it, vi } from 'vitest';
import type { SfxId } from '../contracts/audio';
import { panFromScreenX } from './engine';
import { createAudioEngine } from './index';
import { SFX, maxSecFor } from './sfx';
import { FakeContext, type FakeNode, asAudioContext } from './fakeContext.testutil';

const ALL_SFX = Object.keys(SFX) as SfxId[];

function setup(behavior: FakeContext['resumeBehavior'] = 'resolve') {
  const ctx = new FakeContext();
  ctx.resumeBehavior = behavior;
  const create = vi.fn(() => asAudioContext(ctx));
  return { ctx, create, engine: createAudioEngine({ createContext: create }) };
}

afterEach(() => { vi.useRealTimers(); });

describe('ダミーエンジン (createContext: null)', () => {
  it('全メソッドが例外なく呼べ、isRunning は false', () => {
    const e = createAudioEngine({ createContext: null });
    expect(() => {
      e.unlock(); e.unlock();
      e.setVolumes(0.5, 0.5); e.setSfxGain(0.25);
      for (const id of ALL_SFX) e.playSfx(id, { pan: 0.3, intensity: 2, pitchStep: 3 });
      e.startWater('p1', 0); e.stopWater('p1'); e.stopWater('none');
      e.setMusic('battle', 5);
      e.setMusicIntensity({ tideStage: 2, suddenDeath: false, fog: true, humansInWater01: 0.5, roundOver: false, preFight: false });
      e.setPaused(true); e.setSuspended(true); e.setSuspended(false);
      e.dispose();
    }).not.toThrow();
    expect(e.isRunning()).toBe(false);
  });
  it('既定の依存 (window が無い node) でも例外なし', () => {
    const e = createAudioEngine();
    expect(() => { e.unlock(); e.playSfx('hit'); }).not.toThrow();
    expect(e.isRunning()).toBe(false);
  });
});

describe('unlock', () => {
  it('unlock() まで createContext は呼ばれない', () => {
    const { create, engine } = setup();
    engine.setVolumes(0.3, 0.4);
    engine.playSfx('hit');
    engine.setMusic('battle', 1);
    engine.setMusicIntensity({ tideStage: 1, suddenDeath: false, fog: false, humansInWater01: 0, roundOver: false, preFight: false });
    engine.setPaused(true);
    expect(create).not.toHaveBeenCalled();
    expect(engine.isRunning()).toBe(false);
    engine.unlock();
    expect(create).toHaveBeenCalledTimes(1);
  });
  it('unlock() を2回呼んでも生成は1回', () => {
    const { create, engine, ctx } = setup();
    engine.unlock();
    engine.unlock();
    expect(create).toHaveBeenCalledTimes(1);
    expect(engine.isRunning()).toBe(true);
    expect(ctx.state).toBe('running');
  });
  it('resume() が reject しても例外は出ず、次の unlock で再試行する', async () => {
    const { ctx, engine } = setup('reject');
    expect(() => engine.unlock()).not.toThrow();
    await Promise.resolve();
    expect(engine.isRunning()).toBe(false);
    ctx.resumeBehavior = 'resolve';
    engine.unlock();
    expect(ctx.resumeCalls).toBe(2);
    expect(engine.isRunning()).toBe(true);
  });
  it('resume() が同期例外でも握る', () => {
    const { engine } = setup('throw');
    expect(() => engine.unlock()).not.toThrow();
    expect(engine.isRunning()).toBe(false);
  });
  it('createContext が例外でも握り、次の unlock で再試行する', () => {
    let fail = true;
    const ctx = new FakeContext();
    const create = vi.fn(() => { if (fail) throw new Error('no'); return asAudioContext(ctx); });
    const e = createAudioEngine({ createContext: create });
    expect(() => e.unlock()).not.toThrow();
    fail = false;
    e.unlock();
    expect(e.isRunning()).toBe(true);
  });
  it('コンソールに何も出さない', () => {
    const spies = (['log', 'warn', 'error'] as const).map((k) => vi.spyOn(console, k).mockImplementation(() => undefined));
    const { engine } = setup('reject');
    engine.unlock();
    engine.unlock();
    for (const s of spies) expect(s).not.toHaveBeenCalled();
    spies.forEach((s) => s.mockRestore());
  });
});

describe('効果音', () => {
  it('全 SfxId が鳴らせ、すべてのソースが 2 秒 (bell と tideRise は 3 秒) 以内に止まる', () => {
    for (const id of ALL_SFX) {
      const { ctx, engine } = setup();
      engine.unlock();
      engine.playSfx(id, { pitchStep: 2, intensity: 1.5 });
      const sources = ctx.sources();
      expect(sources.length, id).toBeGreaterThan(0);
      const limit = maxSecFor(id);
      for (const s of sources) {
        expect(s.startedAt, id).not.toBeNull();
        expect(s.stoppedAt, id).not.toBeNull();
        expect(s.stoppedAt!, id).toBeLessThanOrEqual(limit + 1e-9);
        expect(s.stoppedAt!, id).toBeGreaterThan(s.startedAt!);
      }
    }
  });
  it('maxSecFor は bell と tideRise が 3 秒、meteorWarn が 2.2 秒', () => {
    expect(ALL_SFX.filter((id) => maxSecFor(id) === 3).sort()).toEqual(['bell', 'tideRise']);
    expect(maxSecFor('meteorWarn')).toBe(2.2);
  });
  it('鳴り終えたノードは切り離される', () => {
    const { ctx, engine } = setup();
    engine.unlock();
    engine.playSfx('uiConfirm');
    const sources = ctx.sources();
    const gains = ctx.nodes.filter((n) => n.kind === 'gain').slice(2);
    sources.forEach((s) => s.end());
    expect(sources.every((s) => s.disconnected)).toBe(true);
    expect(gains.some((g) => g.disconnected)).toBe(true);
    expect(ctx.nodes.filter((n) => n.kind === 'panner').every((p) => p.disconnected)).toBe(true);
  });
  it('30ms 以内の同 ID は鳴らさない', () => {
    const { ctx, engine } = setup();
    engine.unlock();
    engine.playSfx('hit');
    const n = ctx.sources().length;
    ctx.currentTime = 0.02;
    engine.playSfx('hit');
    expect(ctx.sources().length).toBe(n);
    ctx.currentTime = 0.04;
    engine.playSfx('hit');
    expect(ctx.sources().length).toBeGreaterThan(n);
  });
  it('同じ ID は4つまで。5つ目で最も古いものを止める', () => {
    const { ctx, engine } = setup();
    engine.unlock();
    for (let i = 0; i < 4; i++) { ctx.currentTime = i * 0.05; engine.playSfx('bell'); }
    const before = ctx.sources().filter((s) => s.stoppedAt !== null).length;
    ctx.currentTime = 0.3;
    engine.playSfx('bell');
    expect(ctx.sources().length).toBeGreaterThan(before);
    // 最初の鐘の最初のソースが奪われて、今 (0.3) 以降に止まるよう更新されている
    const first = ctx.sources()[0]!;
    expect(first.stoppedAt!).toBeLessThanOrEqual(0.3 + 0.1);
  });
  it('定位が StereoPanner に入る (範囲は -1〜1)', () => {
    const { ctx, engine } = setup();
    engine.unlock();
    engine.playSfx('dash', { pan: 5 });
    const panner = ctx.nodes.find((n) => n.kind === 'panner')!;
    expect(panner.pan.value).toBe(1);
  });
  it('タブ非表示の間は鳴らさない', () => {
    const { ctx, engine } = setup();
    engine.unlock();
    engine.setSuspended(true);
    expect(ctx.suspendCalls).toBe(1);
    engine.playSfx('hit');
    expect(ctx.sources()).toHaveLength(0);
    engine.setSuspended(false);
    expect(ctx.resumeCalls).toBeGreaterThanOrEqual(2);
  });
});

describe('playSfx の gain (1発の音量倍率)', () => {
  const gainNodes = (ctx: FakeContext) => ctx.nodes.filter((n) => n.kind === 'gain');
  it('gain 0.25 なら値 0.25 の gain ノードが1つ増え、省略時は増えない', () => {
    const a = setup();
    a.engine.unlock();
    const baseA = gainNodes(a.ctx).length;
    a.engine.playSfx('dash');
    const plain = gainNodes(a.ctx).length - baseA;
    const b = setup();
    b.engine.unlock();
    const baseB = gainNodes(b.ctx).length;
    b.engine.playSfx('dash', { gain: 0.25 });
    const quiet = gainNodes(b.ctx).filter((n) => n.gain.value === 0.25);
    expect(gainNodes(b.ctx).length - baseB).toBe(plain + 1);
    expect(quiet.length).toBeGreaterThanOrEqual(1);
  });
});

describe('水中のループ音', () => {
  it('startWater は同じ key で重ならず、stopWater で止まる。ハイパス 3kHz のノイズを含む', () => {
    const { ctx, engine } = setup();
    engine.unlock();
    engine.startWater('p1', -0.4);
    const count = ctx.sources().length;
    expect(ctx.nodes.some((n) => n.kind === 'filter' && n.type === 'highpass' && n.frequency.calls[0]?.v === 3000)).toBe(true);
    engine.startWater('p1', -0.4);
    expect(ctx.sources().length).toBe(count);
    ctx.currentTime = 1;
    engine.stopWater('p1');
    engine.stopWater('none');
    for (const s of ctx.sources()) expect(s.stoppedAt!).toBeLessThan(1.3);
    engine.startWater('p1', 0);
    expect(ctx.sources().length).toBeGreaterThan(count);
  });
  it('止め忘れても 10 秒で止まる', () => {
    const { ctx, engine } = setup();
    engine.unlock();
    engine.startWater('p1', 0);
    for (const s of ctx.sources()) expect(s.stoppedAt!).toBeLessThanOrEqual(10);
  });
});

describe('ポーズ中の世界バス', () => {
  const buses = (ctx: FakeContext) => {
    const gains = ctx.nodes.filter((n) => n.kind === 'gain');
    return { se: gains[0]!, world: gains[3]!, ui: gains[4]! };
  };
  it('世界バスと UI バスは SE バスへ繋がる', () => {
    const { ctx, engine } = setup();
    engine.unlock();
    const { se, world, ui } = buses(ctx);
    expect(world.connections).toContain(se);
    expect(ui.connections).toContain(se);
    expect(world.gain.value).toBe(1);
  });
  it('setPaused(true) で世界バスが 0.05 秒で 0 へ、false で 1 へ戻る。UI バスは触らない', () => {
    const { ctx, engine } = setup();
    engine.unlock();
    ctx.currentTime = 2;
    const { world, ui } = buses(ctx);
    engine.setPaused(true);
    expect(world.gain.calls.at(-1)).toMatchObject({ kind: 'lin', v: 0 });
    expect(world.gain.calls.at(-1)!.t).toBeCloseTo(2.05);
    engine.setPaused(false);
    expect(world.gain.calls.at(-1)).toMatchObject({ kind: 'lin', v: 1 });
    expect(ui.gain.calls).toHaveLength(0);
  });
  it('ポーズを解禁前に入れていても、解禁後は世界バスが 0', () => {
    const { ctx, engine } = setup();
    engine.setPaused(true);
    engine.unlock();
    expect(buses(ctx).world.gain.value).toBe(0);
  });
  it('メニューの音は UI バス、ゲーム内の音は世界バスへ繋がる', () => {
    const { ctx, engine } = setup();
    engine.unlock();
    const { world, ui } = buses(ctx);
    const panners = (): FakeNode[] => ctx.nodes.filter((n) => n.kind === 'panner');
    engine.playSfx('uiConfirm');
    engine.playSfx('roundLose');
    engine.playSfx('hit');
    const targets = panners().map((p) => p.connections[0]);
    expect(targets.filter((t) => t === ui)).toHaveLength(2);
    expect(targets.filter((t) => t === world)).toHaveLength(1);
  });
});

describe('音量と BGM', () => {
  it('同じ mode と seed での setMusic の呼び直しはベッドを作り直さない。変われば作り直す', () => {
    vi.useFakeTimers();
    const { ctx, engine } = setup();
    engine.unlock();
    engine.setMusic('battle', 1);
    const count = (): number => ctx.nodes.filter((n) => n.kind === 'gain').length;
    const before = count();
    engine.setMusic('battle', 1);
    engine.setMusic('battle');
    expect(count()).toBe(before);
    engine.setMusic('battle', 2);
    const afterSeed = count();
    expect(afterSeed).toBe(before + 1);
    engine.setMusic('menu', 2);
    expect(count()).toBe(afterSeed + 1);
    engine.dispose();
  });
  it('解禁前の音量・モードは覚えておき、解禁後に反映する', () => {
    vi.useFakeTimers();
    const { ctx, engine } = setup();
    engine.setVolumes(0.5, 0.25);
    engine.setSfxGain(0.5);
    engine.setMusic('menu', 3);
    engine.unlock();
    const gains = ctx.nodes.filter((n) => n.kind === 'gain');
    const se = gains[0]!;
    const bgm = gains[1]!;
    expect(se.gain.value).toBeCloseTo(0.25 * 0.5 * 0.8, 9);
    expect(bgm.gain.value).toBeCloseTo(0.5 * 0.8, 9);
    vi.advanceTimersByTime(60);
    expect(ctx.sources().length).toBeGreaterThan(0);   // メニューの BGM が予約された
    engine.dispose();
  });
  it('BGM はタイマーで先読み予約され、非表示で止まる', () => {
    vi.useFakeTimers();
    const { ctx, engine } = setup();
    engine.unlock();
    engine.setMusic('battle', 1);
    ctx.currentTime = 1;
    vi.advanceTimersByTime(30);
    const n = ctx.sources().length;
    expect(n).toBeGreaterThan(0);
    engine.setSuspended(true);
    ctx.currentTime = 2;
    vi.advanceTimersByTime(200);
    expect(ctx.sources().length).toBe(n);
    engine.setSuspended(false);
    for (let i = 0; i < 8; i++) { ctx.currentTime += 0.1; vi.advanceTimersByTime(30); }
    expect(ctx.sources().length).toBeGreaterThan(n);
    engine.dispose();
  });
  it('モード切替は 0.3 秒のクロスフェード、ポーズは 300Hz、水中・霧でローパスが変わる', () => {
    vi.useFakeTimers();
    const { ctx, engine } = setup();
    engine.unlock();
    engine.setMusic('battle', 1);
    const lowpass = ctx.nodes.find((n) => n.kind === 'filter')!;
    const lastTarget = (): number => lowpass.frequency.calls.filter((c) => c.kind === 'target').at(-1)!.v;
    expect(lastTarget()).toBe(12000);
    engine.setPaused(true);
    expect(lastTarget()).toBe(300);
    engine.setPaused(false);
    engine.setMusicIntensity({ tideStage: 0, suddenDeath: false, fog: false, humansInWater01: 1, roundOver: false, preFight: false });
    expect(lastTarget()).toBeCloseTo(300, 6);
    engine.setMusicIntensity({ tideStage: 0, suddenDeath: false, fog: true, humansInWater01: 0, roundOver: false, preFight: false });
    expect(lastTarget()).toBe(3000);
    ctx.currentTime = 5;
    engine.setMusic('result', 2);
    const beds = ctx.nodes.filter((n) => n.kind === 'gain' && n.gain.calls.some((c) => c.kind === 'lin' && c.t === 5.3));
    expect(beds.length).toBeGreaterThanOrEqual(2);  // 入る側と出る側の両方が 0.3 秒後に目標へ
    engine.dispose();
    vi.advanceTimersByTime(1000);
  });
  it('マスターは SE バス 0.8 / BGM バス 0.8 を基準にコンプレッサーへ繋ぐ', () => {
    const { ctx, engine } = setup();
    engine.setVolumes(1, 1);
    engine.unlock();
    const gains = ctx.nodes.filter((n) => n.kind === 'gain');
    expect(gains[0]!.gain.value).toBeCloseTo(0.8, 9);
    expect(gains[1]!.gain.value).toBeCloseTo(0.8, 9);
    const comp = ctx.nodes.find((n) => n.kind === 'comp')!;
    const limiter = ctx.nodes.filter((n) => n.kind === 'comp')[1]!;
    expect(limiter.connections[0]!.connections).toContain(ctx.destination);
    expect(gains[0]!.connections).toContain(comp);
  });
});

describe('panFromScreenX', () => {
  it('画面中央は 0、端は ±0.8、範囲外は ±1 に丸める', () => {
    expect(panFromScreenX(640)).toBeCloseTo(0, 9);
    expect(panFromScreenX(0)).toBeCloseTo(-0.8, 9);
    expect(panFromScreenX(1280)).toBeCloseTo(0.8, 9);
    expect(panFromScreenX(-5000)).toBe(-1);
    expect(panFromScreenX(9000)).toBe(1);
  });
});
