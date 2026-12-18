import { describe, expect, it } from 'vitest';
import { loadRaw, saveRaw, type StorageLike } from './storage';

const THROWING: StorageLike = {
  getItem: () => { throw new Error('SecurityError'); },
  setItem: () => { throw new Error('QuotaExceededError'); },
};

function memory(): StorageLike & { readonly map: Map<string, string> } {
  const map = new Map<string, string>();
  return { map, getItem: (k) => map.get(k) ?? null, setItem: (k, v) => { map.set(k, v); } };
}

describe('storage', () => {
  it('例外を投げる Storage で loadRaw は null、saveRaw は false', () => {
    expect(loadRaw(THROWING, 'k')).toBeNull();
    expect(saveRaw(THROWING, 'k', 'v')).toBe(false);
  });
  it('Storage が無い (null) ときも落ちない', () => {
    expect(loadRaw(null, 'k')).toBeNull();
    expect(saveRaw(null, 'k', 'v')).toBe(false);
  });
  it('普通に読み書きできる', () => {
    const s = memory();
    expect(loadRaw(s, 'k')).toBeNull();
    expect(saveRaw(s, 'k', 'v')).toBe(true);
    expect(loadRaw(s, 'k')).toBe('v');
  });
});
