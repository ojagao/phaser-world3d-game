// テスト用の偽 AudioContext。ノードの生成と start/stop の時刻を記録する。
export class FakeParam {
  value = 0;
  calls: { readonly kind: string; readonly v: number; readonly t: number }[] = [];
  setValueAtTime(v: number, t: number): this { this.value = v; this.calls.push({ kind: 'set', v, t }); return this; }
  linearRampToValueAtTime(v: number, t: number): this { this.calls.push({ kind: 'lin', v, t }); return this; }
  exponentialRampToValueAtTime(v: number, t: number): this { this.calls.push({ kind: 'exp', v, t }); return this; }
  setTargetAtTime(v: number, t: number): this { this.calls.push({ kind: 'target', v, t }); return this; }
  cancelScheduledValues(t = 0): this { this.calls.push({ kind: 'cancel', v: 0, t }); return this; }
}

export class FakeNode {
  readonly kind: string;
  connections: FakeNode[] = [];
  disconnected = false;
  onended: (() => void) | null = null;
  startedAt: number | null = null;
  stoppedAt: number | null = null;
  type = '';
  buffer: unknown = null;
  curve: unknown = null;
  readonly frequency = new FakeParam();
  readonly gain = new FakeParam();
  readonly Q = new FakeParam();
  readonly detune = new FakeParam();
  readonly pan = new FakeParam();
  readonly threshold = new FakeParam();
  readonly knee = new FakeParam();
  readonly ratio = new FakeParam();
  readonly attack = new FakeParam();
  readonly release = new FakeParam();
  constructor(kind: string) { this.kind = kind; }
  connect(n: FakeNode): FakeNode { this.connections.push(n); return n; }
  disconnect(): void { this.disconnected = true; }
  start(t: number): void { this.startedAt = t; }
  stop(t: number): void { this.stoppedAt = t; }
  end(): void { this.onended?.(); }
}

export class FakeContext {
  currentTime = 0;
  sampleRate = 8000;
  state: 'suspended' | 'running' | 'closed' = 'suspended';
  readonly destination = new FakeNode('destination');
  readonly nodes: FakeNode[] = [];
  resumeCalls = 0;
  suspendCalls = 0;
  resumeBehavior: 'resolve' | 'reject' | 'throw' = 'resolve';

  private make(kind: string): FakeNode { const n = new FakeNode(kind); this.nodes.push(n); return n; }
  createGain(): FakeNode { return this.make('gain'); }
  createOscillator(): FakeNode { return this.make('osc'); }
  createBufferSource(): FakeNode { return this.make('buffer'); }
  createBiquadFilter(): FakeNode { return this.make('filter'); }
  createStereoPanner(): FakeNode { return this.make('panner'); }
  createDynamicsCompressor(): FakeNode { return this.make('comp'); }
  createWaveShaper(): FakeNode { return this.make('shaper'); }
  createBuffer(_ch: number, length: number): { getChannelData: () => Float32Array } {
    const data = new Float32Array(length);
    return { getChannelData: () => data };
  }
  resume(): Promise<void> {
    this.resumeCalls += 1;
    if (this.resumeBehavior === 'throw') throw new Error('resume failed');
    if (this.resumeBehavior === 'reject') return Promise.reject(new Error('resume rejected'));
    this.state = 'running';
    return Promise.resolve();
  }
  suspend(): Promise<void> { this.suspendCalls += 1; this.state = 'suspended'; return Promise.resolve(); }
  close(): Promise<void> { this.state = 'closed'; return Promise.resolve(); }

  sources(): FakeNode[] { return this.nodes.filter((n) => n.kind === 'osc' || n.kind === 'buffer'); }
}

export function asAudioContext(c: FakeContext): AudioContext {
  return c as unknown as AudioContext;
}
