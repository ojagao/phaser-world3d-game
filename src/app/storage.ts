// localStorage の境界 (E-11)。例外 (プライベートモードなど) は握って「保存なし」で続行する。
export interface StorageLike { getItem(key: string): string | null; setItem(key: string, value: string): void }

export function loadRaw(storage: StorageLike | null, key: string): string | null {
  if (storage === null) return null;
  try {
    return storage.getItem(key);
  } catch {
    return null;
  }
}

export function saveRaw(storage: StorageLike | null, key: string, value: string): boolean {
  if (storage === null) return false;
  try {
    storage.setItem(key, value);
    return true;
  } catch {
    return false;
  }
}
