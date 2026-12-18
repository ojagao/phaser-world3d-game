// islandWorker.ts を呼ぶ builder。Worker が使えない環境 (テスト、古いブラウザ) では null。失敗したら failed を呼び、呼び出し側が同期で作る。
import type { BuiltIsland, IslandBuilder } from './islandStore';
import type { IslandResponse } from './islandWorker';

interface Waiting { readonly done: (built: BuiltIsland) => void; readonly failed: () => void }

export function createWorkerBuilder(): IslandBuilder | null {
  if (typeof Worker === 'undefined') return null;
  let worker: Worker | null = null;
  let nextId = 0;
  const waiting = new Map<number, Waiting>();

  const failAll = (): void => {
    const all = [...waiting.values()];
    waiting.clear();
    worker?.terminate();
    worker = null;
    for (const w of all) w.failed();
  };
  const start = (): Worker => {
    const w = new Worker(new URL('./islandWorker.ts', import.meta.url), { type: 'module' });
    w.onmessage = (e: MessageEvent<IslandResponse>) => {
      const hit = waiting.get(e.data.id);
      waiting.delete(e.data.id);
      hit?.done({ island: e.data.island, terrain: e.data.terrain });
    };
    w.onerror = failAll;
    w.onmessageerror = failAll;
    return w;
  };

  return {
    request(kind, seed, done, failed) {
      try {
        worker = worker ?? start();
        const id = nextId++;
        waiting.set(id, { done, failed });
        worker.postMessage({ id, kind, seed });
      } catch {
        failed();
      }
    },
  };
}
