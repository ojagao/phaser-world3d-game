// 島 (と島の地面テクスチャの画素) の置き場と先読み。島の生成は同期で 70〜1200ms、テクスチャの塗りは 80〜100ms かかり、
// ラウンド開始の黒フェードの裏でも描画が 0.2〜1.2 秒止まる (実 GPU で計測)。ここは Worker に生成を任せ、
// 完了を待つ間 (黒フェード中) もフレームを止めない。Worker が無い環境 (テスト) では何もしない = 呼び出し側が同期で作る。
import type { IslandData, IslandKind } from '../sim/types';

export interface BuiltIsland {
  readonly island: IslandData;
  /** tex-terrain (1024²) の画素。null なら stage が自分で塗る。 */
  readonly terrain: Uint8ClampedArray | null;
}

export interface IslandBuilder {
  request(kind: IslandKind, seed: number, done: (built: BuiltIsland) => void, failed: () => void): void;
}

export interface IslandStore {
  /** 作り始める (置いてあるか作成中なら何もしない)。 */
  prefetch(kind: IslandKind, seed: number): void;
  /** 作成中か (true の間は黒フェードを閉じたまま待つ)。 */
  isPending(kind: IslandKind, seed: number): boolean;
  get(kind: IslandKind, seed: number): BuiltIsland | null;
  put(kind: IslandKind, seed: number, built: BuiltIsland): void;
}

const keyOf = (kind: IslandKind, seed: number): string => `${kind}:${seed}`;

/** keep = 上限で捨てない key (タイトル背景の島)。上限は keep を数えない。 */
export function createIslandStore(builder: IslandBuilder | null, max: number, keep: readonly string[] = []): IslandStore {
  const done = new Map<string, BuiltIsland>();   // 挿入順 = 使った順 (get で入れ直す)
  const pending = new Set<string>();
  const put = (key: string, built: BuiltIsland): void => {
    done.delete(key);
    done.set(key, built);
    const evictable = [...done.keys()].filter((k) => !keep.includes(k));
    for (const k of evictable.slice(0, Math.max(0, evictable.length - max))) done.delete(k);
  };
  return {
    prefetch(kind, seed) {
      const key = keyOf(kind, seed);
      if (builder === null || done.has(key) || pending.has(key)) return;
      pending.add(key);
      builder.request(kind, seed, (built) => { pending.delete(key); put(key, built); }, () => { pending.delete(key); });
    },
    isPending: (kind, seed) => pending.has(keyOf(kind, seed)),
    get(kind, seed) {
      const key = keyOf(kind, seed);
      const hit = done.get(key);
      if (hit === undefined) return null;
      done.delete(key);
      done.set(key, hit);
      return hit;
    },
    put: (kind, seed, built) => { put(keyOf(kind, seed), built); },
  };
}
