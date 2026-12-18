// 発音の部品。オシレータとノイズに包絡線を付け、鳴り終えたら切り離す。
// 1つの Voice (効果音1回分) が作ったノードは、すべて stop 時刻を持ち、終わると disconnect される。

export interface FilterSpec {
  readonly type: BiquadFilterType;
  readonly from: number;
  readonly to?: number;
  readonly q?: number;
}

interface EnvSpec {
  /** Voice 先頭からの開始秒。 */
  readonly start?: number;
  readonly dur: number;
  readonly gain: number;
  readonly attack?: number;
  /** 指定すると、末尾の release 秒だけで減衰する (それまでは保つ)。無指定は attack のあと全体で減衰。 */
  readonly release?: number;
  /** 減衰の終点 = peak × floor01 (そのあと最後の 15ms で 0 へ)。無指定は絶対値 0.0001 まで。 */
  readonly floor01?: number;
  readonly filter?: FilterSpec;
  /** 周波数とフィルタの掃引にかける秒。無指定は dur 全体。 */
  readonly sweepSec?: number;
}

export interface ToneSpec extends EnvSpec {
  readonly type: OscillatorType;
  readonly from: number;
  readonly to?: number;
  readonly detuneCents?: number;
  readonly vibHz?: number;
  readonly vibDepth?: number;
}

export type NoiseSpec = EnvSpec;

export interface FmSpec extends EnvSpec {
  readonly carrier: number;
  readonly ratio: number;
  readonly indexFrom: number;
  readonly indexTo: number;
}

export interface Voice {
  readonly t0: number;
  tone(spec: ToneSpec): void;
  noise(spec: NoiseSpec): void;
  fm(spec: FmSpec): void;
  /** 短く (fadeSec) 絞ってから止める。 */
  kill(fadeSec?: number): void;
  /** 作り終えたことを知らせる。ノードが1つも無いときの後始末もここで行う。 */
  seal(): void;
}

export interface VoiceHost {
  readonly ctx: AudioContext;
  readonly noise: AudioBuffer;
}

const FLOOR = 0.0001;
const STOP_MARGIN = 0;
const FADE_TAIL_SEC = 0.015;

function safeDisconnect(node: AudioNode): void {
  try { node.disconnect(); } catch { /* 既に切れている */ }
}

function applyEnvelope(g: GainNode, t: number, spec: EnvSpec): void {
  // release 指定時は、保つ区間 (dur − release) まで attack を伸ばしてよい。
  const attack = Math.min(spec.attack ?? 0.004, spec.release !== undefined ? Math.max(0, spec.dur - spec.release) : spec.dur * 0.5);
  const peak = Math.max(spec.gain, FLOOR);
  const end = t + spec.dur;
  g.gain.setValueAtTime(FLOOR, t);
  g.gain.linearRampToValueAtTime(peak, t + attack);
  if (spec.release !== undefined) {
    const holdUntil = Math.max(t + attack, end - spec.release);
    g.gain.setValueAtTime(peak, holdUntil);
  }
  if (spec.floor01 === undefined) {
    g.gain.exponentialRampToValueAtTime(FLOOR, end);
    return;
  }
  const tail = Math.min(FADE_TAIL_SEC, Math.max(0, end - (t + attack)));
  g.gain.exponentialRampToValueAtTime(Math.max(peak * spec.floor01, FLOOR), end - tail);
  g.gain.linearRampToValueAtTime(0, end);
}

function makeFilter(ctx: AudioContext, spec: FilterSpec, t: number, sweep: number): BiquadFilterNode {
  const f = ctx.createBiquadFilter();
  f.type = spec.type;
  f.Q.value = spec.q ?? 1;
  f.frequency.setValueAtTime(spec.from, t);
  if (spec.to !== undefined && spec.to !== spec.from) f.frequency.exponentialRampToValueAtTime(spec.to, t + sweep);
  return f;
}

/** 効果音1回分のノード群を管理する。out に繋ぐ。 */
export function createVoice(host: VoiceHost, out: AudioNode, t0: number, onDone: () => void): Voice {
  const { ctx } = host;
  const sources: AudioScheduledSourceNode[] = [];
  const envs: { readonly env: GainNode; readonly start: number }[] = [];
  let pending = 0;
  let sealed = false;
  let done = false;

  const finishIfIdle = (): void => {
    if (sealed && pending === 0 && !done) { done = true; onDone(); }
  };
  const track = (src: AudioScheduledSourceNode, group: AudioNode[], start: number, stop: number): void => {
    sources.push(src);
    pending += 1;
    src.onended = () => {
      group.forEach(safeDisconnect);
      pending -= 1;
      finishIfIdle();
    };
    src.start(start);
    src.stop(stop + STOP_MARGIN);
  };

  // gain (包絡線) → out の1本を作る。必要ならフィルタを挟む。
  const chain = (spec: EnvSpec, head: AudioNode[]): { input: AudioNode; group: AudioNode[]; start: number; stop: number } => {
    const start = t0 + (spec.start ?? 0);
    const stop = start + spec.dur;
    const env = ctx.createGain();
    env.gain.value = 0;   // 包絡線が始まるまでは無音 (既定値 1 のまま保持されないように)
    applyEnvelope(env, start, spec);
    env.connect(out);
    envs.push({ env, start });
    const group: AudioNode[] = [...head, env];
    let input: AudioNode = env;
    if (spec.filter) {
      const f = makeFilter(ctx, spec.filter, start, Math.min(spec.sweepSec ?? spec.dur, spec.dur));
      f.connect(env);
      group.push(f);
      input = f;
    }
    return { input, group, start, stop };
  };

  const addVibrato = (osc: OscillatorNode, group: AudioNode[], start: number, stop: number, hz: number, depth: number): void => {
    const lfo = ctx.createOscillator();
    const depthGain = ctx.createGain();
    lfo.frequency.value = hz;
    depthGain.gain.value = depth;
    lfo.connect(depthGain);
    depthGain.connect(osc.frequency);
    group.push(lfo, depthGain);
    sources.push(lfo);
    lfo.start(start);
    lfo.stop(stop);
  };

  return {
    t0,
    tone(spec) {
      const osc = ctx.createOscillator();
      osc.type = spec.type;
      const c = chain(spec, [osc]);
      osc.frequency.setValueAtTime(spec.from, c.start);
      if (spec.to !== undefined && spec.to !== spec.from) osc.frequency.exponentialRampToValueAtTime(spec.to, c.start + Math.min(spec.sweepSec ?? spec.dur, spec.dur));
      if (spec.detuneCents) osc.detune.value = spec.detuneCents;
      osc.connect(c.input);
      if (spec.vibHz && spec.vibDepth) addVibrato(osc, c.group, c.start, c.stop, spec.vibHz, spec.vibDepth);
      track(osc, c.group, c.start, c.stop);
    },
    noise(spec) {
      const src = ctx.createBufferSource();
      src.buffer = host.noise;
      const c = chain(spec, [src]);
      src.connect(c.input);
      track(src, c.group, c.start, c.stop);
    },
    fm(spec) {
      const carrier = ctx.createOscillator();
      const mod = ctx.createOscillator();
      const index = ctx.createGain();
      carrier.type = 'sine';
      mod.type = 'sine';
      carrier.frequency.value = spec.carrier;
      const modFreq = spec.carrier * spec.ratio;
      mod.frequency.value = modFreq;
      const c = chain(spec, [carrier, mod, index]);
      index.gain.setValueAtTime(Math.max(spec.indexFrom * modFreq, FLOOR), c.start);
      index.gain.exponentialRampToValueAtTime(Math.max(spec.indexTo * modFreq, FLOOR), c.stop);
      mod.connect(index);
      index.connect(carrier.frequency);
      carrier.connect(c.input);
      sources.push(mod);
      mod.start(c.start);
      mod.stop(c.stop);
      track(carrier, c.group, c.start, c.stop);
    },
    kill(fadeSec = 0.06) {
      const now = ctx.currentTime;
      for (const { env, start } of envs) {
        try {
          const g = env.gain;
          if (start > now) {   // まだ始まっていない: 鳴らさない
            g.cancelScheduledValues(now);
            g.setValueAtTime(0, now);
            continue;
          }
          // 開始済み: 予約済みの包絡線を取り消し、今の値から 0 へ直線で絞る。
          if (typeof g.cancelAndHoldAtTime === 'function') g.cancelAndHoldAtTime(now);
          else { g.cancelScheduledValues(now); g.setValueAtTime(Math.max(g.value, FLOOR), now); }
          g.linearRampToValueAtTime(0, now + fadeSec);
        } catch { /* 無視 */ }
      }
      for (const s of sources) {
        try { s.stop(now + fadeSec); } catch { /* 開始前や停止済み */ }
      }
    },
    seal() {
      sealed = true;
      finishIfIdle();
    },
  };
}

export interface SfxParams {
  /** 0〜 (1 が基準)。 */
  readonly intensity: number;
  /** 五音音階を上げる段数。 */
  readonly pitchStep: number;
}

export interface SfxDef {
  /** この効果音が鳴り終えるまでの最長秒 (通常 2 以下。bell と tideRise だけ 3)。 */
  readonly maxSec: number;
  readonly play: (v: Voice, p: SfxParams) => void;
}
