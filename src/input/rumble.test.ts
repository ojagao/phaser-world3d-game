import { describe, expect, it, vi } from 'vitest';
import { createRumble } from './rumble';
import type { GamepadLike } from '../contracts/input';

const padWith = (playEffect: (t: string, p: Record<string, number>) => Promise<unknown>): GamepadLike => ({
  index: 1, connected: true, axes: [], buttons: [], vibrationActuator: { playEffect },
});

describe('createRumble', () => {
  it('plays a dual-rumble effect on the matching pad', () => {
    const play = vi.fn(() => Promise.resolve());
    const r = createRumble(() => [null, padWith(play)]);
    r.rumble('pad1', 0.8, 0.3, 200);
    expect(play).toHaveBeenCalledWith('dual-rumble', { duration: 200, strongMagnitude: 0.8, weakMagnitude: 0.3 });
  });
  it('clamps magnitudes to 0..1', () => {
    const play = vi.fn(() => Promise.resolve());
    createRumble(() => [null, padWith(play)]).rumble('pad1', 5, -1, 100);
    expect(play).toHaveBeenCalledWith('dual-rumble', { duration: 100, strongMagnitude: 1, weakMagnitude: 0 });
  });
  it('does nothing when disabled', () => {
    const play = vi.fn(() => Promise.resolve());
    const r = createRumble(() => [null, padWith(play)]);
    r.setEnabled(false);
    r.rumble('pad1', 1, 1, 100);
    expect(play).not.toHaveBeenCalled();
    r.setEnabled(true);
    r.rumble('pad1', 1, 1, 100);
    expect(play).toHaveBeenCalledTimes(1);
  });
  it('ignores keyboards, missing pads and missing actuators', () => {
    const r = createRumble(() => [null, { index: 1, connected: true, axes: [], buttons: [] }]);
    expect(() => r.rumble('kb1', 1, 1, 100)).not.toThrow();
    expect(() => r.rumble('pad0', 1, 1, 100)).not.toThrow();
    expect(() => r.rumble('pad1', 1, 1, 100)).not.toThrow();
  });
  it('swallows rejected promises and synchronous throws', async () => {
    const rejecting = createRumble(() => [null, padWith(() => Promise.reject(new Error('x')))]);
    expect(() => rejecting.rumble('pad1', 1, 1, 100)).not.toThrow();
    const throwing = createRumble(() => [null, padWith(() => { throw new Error('y'); })]);
    expect(() => throwing.rumble('pad1', 1, 1, 100)).not.toThrow();
    await new Promise((r) => setTimeout(r, 0));
  });
});
