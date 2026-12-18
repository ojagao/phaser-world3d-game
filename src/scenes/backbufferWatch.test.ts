import { afterEach, describe, expect, it, vi } from 'vitest';
import { watchBackbufferScale, type ViewportSource } from './backbufferWatch';

afterEach(() => { vi.useRealTimers(); });

function fakeView(w: number, h: number, dpr = 1) {
  const listeners = new Set<() => void>();
  const view = {
    innerWidth: w, innerHeight: h, devicePixelRatio: dpr,
    addEventListener: (_t: 'resize', l: () => void) => { listeners.add(l); },
    removeEventListener: (_t: 'resize', l: () => void) => { listeners.delete(l); },
  };
  return { view: view as ViewportSource & { innerWidth: number; innerHeight: number; devicePixelRatio: number }, listeners, fire: () => listeners.forEach((l) => l()) };
}

describe('watchBackbufferScale', () => {
  it('300ms のデバウンスのあと、倍率が変わったときだけ通知する', () => {
    vi.useFakeTimers();
    const f = fakeView(1000, 700);
    let scale = 1;
    const onChange = vi.fn((s: number) => { scale = s; });
    watchBackbufferScale(f.view, () => scale, onChange);
    (f.view as { innerWidth: number }).innerWidth = 1920;
    (f.view as { innerHeight: number }).innerHeight = 1080;
    f.fire(); f.fire();
    vi.advanceTimersByTime(299);
    expect(onChange).not.toHaveBeenCalled();
    vi.advanceTimersByTime(2);
    expect(onChange).toHaveBeenCalledTimes(1);
    expect(onChange).toHaveBeenCalledWith(1.5);
    f.fire();
    vi.advanceTimersByTime(400);
    expect(onChange).toHaveBeenCalledTimes(1);   // 同じ倍率なら何もしない
  });
  it('DPR 2 では 2 倍になる', () => {
    vi.useFakeTimers();
    const f = fakeView(1920, 1080, 2);
    const onChange = vi.fn();
    watchBackbufferScale(f.view, () => 1, onChange);
    f.fire();
    vi.advanceTimersByTime(300);
    expect(onChange).toHaveBeenCalledWith(2);
  });
  it('解除するとリスナーも待機中のタイマーも消える', () => {
    vi.useFakeTimers();
    const f = fakeView(1920, 1080);
    const onChange = vi.fn();
    const stop = watchBackbufferScale(f.view, () => 1, onChange);
    f.fire();
    stop();
    vi.advanceTimersByTime(1000);
    expect(onChange).not.toHaveBeenCalled();
    expect(f.listeners.size).toBe(0);
  });
});
