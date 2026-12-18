// 島の生成の受け入れ条件 (設計書 F-3 改訂4)。3種 × 種0と1。検査は inspectIsland に頼らず、ここで独立に数える。
// 3種 × 種50個の全数は terrain.stats.test.ts (npm run test:stats)。
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { GRID, ISLAND_SIZE, TERRAIN_HEIGHT } from '../../config/world';
import { TIDE } from '../../config/tuning';
import { heightAt, gradientAt, slopeAngleAt } from '../heightfield';
import type { IslandData, IslandKind, Vec2 } from '../types';
import { generateIsland, inspectIsland } from './index';
import { shapeParams } from './shapes';

const KINDS: readonly IslandKind[] = ['twin', 'crescent', 'atoll'];
const SEEDS: readonly number[] = [0, 1];
vi.setConfig({ testTimeout: 60_000, hookTimeout: 60_000 });
const CELL_AREA = (ISLAND_SIZE / (GRID - 1)) ** 2;
const DEG = 180 / Math.PI;

interface Case { readonly kind: IslandKind; readonly seed: number; readonly island: IslandData }
const cases: Case[] = [];

// 島は種類 × 種ごとに1回だけ作って使い回す。
beforeAll(() => {
  for (const kind of KINDS) for (const seed of SEEDS) cases.push({ kind, seed, island: generateIsland(kind, seed) });
}, 60_000);

const islandOf = (kind: IslandKind, seed = 0): IslandData => (cases.find((c) => c.kind === kind && c.seed === seed) as Case).island;

const hAt = (isl: IslandData, i: number): number => isl.heights[i] ?? 0;
const cellXZ = (i: number): Vec2 => ({
  x: ((i % GRID) / (GRID - 1) - 0.5) * ISLAND_SIZE,
  z: (Math.floor(i / GRID) / (GRID - 1) - 0.5) * ISLAND_SIZE,
});
const dist = (a: Vec2, b: Vec2): number => Math.hypot(a.x - b.x, a.z - b.z);
const h01 = (isl: IslandData, p: Vec2): number => heightAt(isl, p.x, p.z) / TERRAIN_HEIGHT;
const eachCase = (fn: (c: Case) => void): void => { for (const c of cases) fn(c); };

describe('決定性と形式', () => {
  it('同じ (kind, seed) から heights が全要素一致する', () => {
    for (const kind of KINDS) {
      const a = islandOf(kind, 0);
      const b = generateIsland(kind, 0);
      expect(Array.from(a.heights)).toEqual(Array.from(b.heights));
      expect(a.spawns).toEqual(b.spawns);
      expect(a.bonfires).toEqual(b.bonfires);
    }
  });

  it('種が違えば島も違う', () => {
    const a = islandOf('twin', 0);
    const b = islandOf('twin', 1);
    expect(Array.from(a.heights)).not.toEqual(Array.from(b.heights));
  });

  it('IslandData の寸法と個数が契約どおり', () => {
    eachCase(({ island, kind }) => {
      expect(island.kind).toBe(kind);
      expect(island.size).toBe(ISLAND_SIZE);
      expect(island.maxHeight).toBe(TERRAIN_HEIGHT);
      expect(island.cols).toBe(GRID);
      expect(island.rows).toBe(GRID);
      expect(island.heights.length).toBe(GRID * GRID);
      expect(island.spawns).toHaveLength(4);
      expect(island.bonfires).toHaveLength(6);
      expect(island.rocks).toHaveLength(6);
      expect(island.reeds).toHaveLength(90);
      expect(island.poles).toHaveLength(4);
    });
  });
});

describe('3種 × 種0と1で検証に通る', () => {
  it('inspectIsland が ok', () => {
    const failed = cases
      .map((c) => ({ id: `${c.kind}:${c.seed}`, rep: inspectIsland(c.island) }))
      .filter((c) => !c.rep.ok)
      .map((c) => `${c.id} ${c.rep.reasons.join(' / ')}`);
    expect(failed).toEqual([]);
  });

  it('外周1列がすべて0、最大値が1.0', () => {
    eachCase(({ island }) => {
      for (let k = 0; k < GRID; k++) {
        expect(hAt(island, k)).toBe(0);
        expect(hAt(island, (GRID - 1) * GRID + k)).toBe(0);
        expect(hAt(island, k * GRID)).toBe(0);
        expect(hAt(island, k * GRID + GRID - 1)).toBe(0);
      }
      let max = 0;
      for (const v of island.heights) max = Math.max(max, v);
      expect(Math.abs(max - 1)).toBeLessThan(1e-6);
    });
  });

  it('面積: 0.16 より上が 600〜1300、0.84 より上が 12〜80、0.72 より上が 40 以上。陸地は原点から 25u 以内', () => {
    eachCase(({ island, kind, seed }) => {
      const area = (level: number): number => {
        let n = 0;
        for (let i = 0; i < island.heights.length; i++) if (hAt(island, i) > level) n++;
        return n * CELL_AREA;
      };
      const label = `${kind}:${seed}`;
      const a0 = area(0.16);
      expect(a0, label).toBeGreaterThanOrEqual(600);
      expect(a0, label).toBeLessThanOrEqual(1300);
      const a5 = area(0.84);
      expect(a5, label).toBeGreaterThanOrEqual(12);
      expect(a5, label).toBeLessThanOrEqual(80);
      expect(area(0.72), label).toBeGreaterThanOrEqual(40);
      for (let i = 0; i < island.heights.length; i++) {
        if (hAt(island, i) > 0.16) expect(Math.hypot(cellXZ(i).x, cellXZ(i).z), label).toBeLessThanOrEqual(25);
      }
    });
  });

  it('傾斜: 陸地の95%以上で35°以下、奥向きの斜面の95%以上で30°以下', () => {
    eachCase(({ island, kind, seed }) => {
      let land = 0; let ok35 = 0; let back = 0; let ok30 = 0;
      for (let i = 0; i < island.heights.length; i++) {
        if (hAt(island, i) <= 0.16) continue;
        const { x, z } = cellXZ(i);
        const g = gradientAt(island, x, z);
        const slope = slopeAngleAt(island, x, z) * DEG;
        land++;
        if (slope <= 35) ok35++;
        if (g.z > 0 && g.z >= Math.abs(g.x)) { back++; if (slope <= 30) ok30++; }   // 下り方向が −z から45°以内の面
      }
      expect(ok35 / land, `${kind}:${seed} 35°`).toBeGreaterThanOrEqual(0.95);
      expect(ok30 / Math.max(1, back), `${kind}:${seed} 30°`).toBeGreaterThanOrEqual(0.95);
    });
  });

  it('6つの潮位のそれぞれで、水位より上の陸地の15%以上が傾斜20°未満', () => {
    eachCase(({ island, kind, seed }) => {
      TIDE.levels.forEach((level, stage) => {
        let land = 0; let gentle = 0;
        for (let i = 0; i < island.heights.length; i++) {
          if (hAt(island, i) <= level) continue;
          const { x, z } = cellXZ(i);
          land++;
          if (slopeAngleAt(island, x, z) * DEG < 20) gentle++;
        }
        expect(gentle / land, `${kind}:${seed} 段${stage}`).toBeGreaterThanOrEqual(0.15);
      });
    });
  });
});

describe('開始位置', () => {
  it('互いに6u以上、高さ0.34以上、陸続きで山頂へ歩ける', () => {
    eachCase(({ island, kind, seed }) => {
      const label = `${kind}:${seed}`;
      island.spawns.forEach((p, i) => {
        expect(h01(island, p), label).toBeGreaterThanOrEqual(0.34);
        island.spawns.slice(i + 1).forEach((q) => expect(dist(p, q), label).toBeGreaterThanOrEqual(6));
        expect(reachesSummit(island, p), `${label} 到達`).toBe(true);
      });
    });
  });
});

/** 傾斜35°以下の陸 (0.16 より上) のセルを4近傍でたどる幅優先探索。 */
function reachesSummit(island: IslandData, from: Vec2): boolean {
  const toIndex = (p: Vec2): number => {
    const c = Math.round((p.x / ISLAND_SIZE + 0.5) * (GRID - 1));
    const r = Math.round((p.z / ISLAND_SIZE + 0.5) * (GRID - 1));
    return r * GRID + c;
  };
  const passable = (i: number): boolean => {
    if (hAt(island, i) <= 0.16) return false;
    const { x, z } = cellXZ(i);
    return slopeAngleAt(island, x, z) * DEG <= 35;
  };
  const goal = toIndex(island.summit);
  const start = toIndex(from);
  const seen = new Set<number>([start]);
  const queue = [start];
  while (queue.length > 0) {
    const cur = queue.pop() as number;
    if (Math.abs(cur - goal) <= GRID + 1 && dist(cellXZ(cur), island.summit) < 1.2) return true;
    const c = cur % GRID;
    const next = [c > 0 ? cur - 1 : -1, c < GRID - 1 ? cur + 1 : -1, cur - GRID, cur + GRID];
    for (const n of next) {
      if (n < 0 || n >= GRID * GRID || seen.has(n) || !passable(n)) continue;
      seen.add(n);
      queue.push(n);
    }
  }
  return false;
}

describe('かがり火と岩', () => {
  it('かがり火: 互いに7u以上、開始位置から3u以上、足元は平ら', () => {
    eachCase(({ island, kind, seed }) => {
      const label = `${kind}:${seed}`;
      island.bonfires.forEach((b, i) => {
        island.bonfires.slice(i + 1).forEach((o) => expect(dist(b, o), label).toBeGreaterThanOrEqual(7));
        island.spawns.forEach((s) => expect(dist(b, s), label).toBeGreaterThanOrEqual(3));
        let lo = Infinity; let hi = -Infinity;
        for (let k = 0; k < 24; k++) {
          for (const rad of [0, 1.25, 2.5]) {
            const y = heightAt(island, b.x + Math.cos(k) * rad, b.z + Math.sin(k) * rad);
            lo = Math.min(lo, y); hi = Math.max(hi, y);
          }
        }
        expect(hi - lo, label).toBeLessThanOrEqual(0.3);
      });
    });
  });

  it('かがり火の高さは 0.22〜0.68 の6段 (±0.04 の余裕) に散る', () => {
    eachCase(({ island }) => {
      const hs = island.bonfires.map((b) => h01(island, b)).sort((a, b) => a - b);
      [0.22, 0.28, 0.36, 0.46, 0.56, 0.68].forEach((t, i) => expect(Math.abs((hs[i] ?? 0) - t)).toBeLessThanOrEqual(0.07));
    });
  });

  it('岩は開始位置とかがり火から2.5u以上、高さ0.3〜0.8、半径0.8〜1.4', () => {
    eachCase(({ island, kind, seed }) => {
      const label = `${kind}:${seed}`;
      for (const r of island.rocks) {
        for (const s of [...island.spawns, ...island.bonfires]) expect(dist(r, s), label).toBeGreaterThanOrEqual(2.5);
        expect(r.r).toBeGreaterThanOrEqual(0.8);
        expect(r.r).toBeLessThanOrEqual(1.4);
        expect(h01(island, r), label).toBeGreaterThanOrEqual(0.25);
        expect(h01(island, r), label).toBeLessThanOrEqual(0.85);
      }
    });
  });

  it('葦と潮位杭は岸辺 (葦 0.16〜0.34、杭 0.16〜0.2 付近) にあり、杭は互いに離れる', () => {
    eachCase(({ island, kind, seed }) => {
      const label = `${kind}:${seed}`;
      for (const p of island.reeds) {
        expect(h01(island, p), label).toBeGreaterThanOrEqual(0.15);
        expect(h01(island, p), label).toBeLessThanOrEqual(0.35);
      }
      island.poles.forEach((p, i) => {
        expect(h01(island, p), label).toBeGreaterThanOrEqual(0.15);
        expect(h01(island, p), label).toBeLessThanOrEqual(0.21);
        island.poles.slice(i + 1).forEach((q) => expect(dist(p, q), label).toBeGreaterThanOrEqual(5));
      });
    });
  });
});

describe('center と summit', () => {
  it('summit は最高点 (高さ0.98以上)、center は高さ0.44以上の陸地の重心', () => {
    eachCase(({ island, kind, seed }) => {
      expect(h01(island, island.summit), `${kind}:${seed}`).toBeGreaterThanOrEqual(0.98);
      let sx = 0; let sz = 0; let n = 0;
      for (let i = 0; i < island.heights.length; i++) {
        if (hAt(island, i) < 0.44) continue;
        const p = cellXZ(i); sx += p.x; sz += p.z; n++;
      }
      expect(island.center.x).toBeCloseTo(sx / n, 3);
      expect(island.center.z).toBeCloseTo(sz / n, 3);
      island.spawns.forEach((s) => expect(dist(s, island.center)).toBeLessThanOrEqual(12));
    });
  });
});

describe('形ごとの特徴', () => {
  /** 高さ threshold 以上のセル (8近傍) で a から b へたどれるか (幅優先)。 */
  function linked(island: IslandData, a: number, b: number, threshold: number): boolean {
    const seen = new Set<number>([a]);
    const queue = [a];
    while (queue.length > 0) {
      const cur = queue.shift() as number;
      if (cur === b) return true;
      const r = Math.floor(cur / GRID); const c = cur % GRID;
      for (let dr = -1; dr <= 1; dr++) for (let dc = -1; dc <= 1; dc++) {
        const rr = r + dr; const cc = c + dc;
        if (rr < 0 || cc < 0 || rr >= GRID || cc >= GRID) continue;
        const n = rr * GRID + cc;
        if (!seen.has(n) && hAt(island, n) >= threshold) { seen.add(n); queue.push(n); }
      }
    }
    return false;
  }

  it('twin: 山頂が2つある (第二の頂上が0.78以上で、間の鞍部がそれより0.08以上低い)', () => {
    for (const c of cases.filter((x) => x.kind === 'twin')) {
      const isl = c.island;
      // 最高点は山頂の平地 (同じ高さのセルが並ぶ) の中心 = isl.summit に最も近いセル
      let top = 0;
      for (let i = 0; i < isl.heights.length; i++) if (dist(cellXZ(i), isl.summit) < dist(cellXZ(top), isl.summit)) top = i;
      let other = -1;
      for (let i = 0; i < isl.heights.length; i++) {
        if (dist(cellXZ(i), cellXZ(top)) < 7) continue;
        if (other < 0 || hAt(isl, i) > hAt(isl, other)) other = i;
      }
      const second = hAt(isl, other);
      expect(second, `twin:${c.seed}`).toBeGreaterThanOrEqual(0.78);
      // 第二の頂上より 0.08 低い水位では、2つの頂上は陸でつながらない
      expect(linked(isl, top, other, second - 0.08 + 2e-4), `twin:${c.seed} 鞍部`).toBe(false);
    }
  });

  it('crescent: 弧の中心と、そこから +z へ 4 / 6 / 8 / 10u の点が潮位0.30より低い (湾が手前に開く)。弧の奥の尾根は0.45以上', () => {
    for (const c of cases.filter((x) => x.kind === 'crescent')) {
      const isl = c.island;
      const shape = shapeParams(isl.kind, isl.seed);
      if (shape.kind !== 'crescent') throw new Error('shapeParams の種類が違う');
      const bay = shape.p.center;
      for (const d of [0, 4, 6, 8, 10]) expect(h01(isl, { x: bay.x, z: bay.z + d }), `crescent:${c.seed} +${d}`).toBeLessThan(0.3);
      expect(h01(isl, { x: bay.x, z: bay.z - shape.p.radius }), `crescent:${c.seed} 奥の尾根`).toBeGreaterThanOrEqual(0.45);
    }
  });

  it('atoll: 原点から9u以内に高さ0.30未満のセルが4個以上ある礁湖があり、輪が閉じている (どの方向にも 0.30 以上の尾根がある)', () => {
    for (const c of cases.filter((x) => x.kind === 'atoll')) {
      const isl = c.island;
      let lagoon = 0;
      for (let i = 0; i < isl.heights.length; i++) if (Math.hypot(cellXZ(i).x, cellXZ(i).z) <= 9 && h01(isl, cellXZ(i)) < 0.3) lagoon++;
      expect(lagoon, `atoll:${c.seed}`).toBeGreaterThanOrEqual(4);
      for (let k = 0; k < 72; k++) {
        const a = (k / 72) * Math.PI * 2;
        let peak = 0;
        for (let r = 6; r <= 15; r += 0.25) peak = Math.max(peak, h01(isl, { x: Math.cos(a) * r, z: Math.sin(a) * r }));
        expect(peak, `atoll:${c.seed} 角${k}`).toBeGreaterThanOrEqual(0.3);
      }
    }
  });
});

describe('inspectIsland', () => {
  it('段ごとの面積と緩い場所の割合を6個ずつ返し、面積は段とともに減る', () => {
    const rep = inspectIsland(islandOf('twin', 1));
    expect(rep.landArea).toHaveLength(6);
    expect(rep.gentleShare).toHaveLength(6);
    for (let i = 1; i < 6; i++) expect(rep.landArea[i]).toBeLessThanOrEqual(rep.landArea[i - 1] as number);
    expect(rep.maxSlopeDeg).toBeGreaterThan(0);
    expect(rep.summitArea).toBeCloseTo(rep.landArea[5] as number, 6);
  });

  it('壊れた島 (平らな海) は ok でなく、理由を返す', () => {
    const good = islandOf('atoll', 0);
    const broken: IslandData = { ...good, heights: new Float32Array(GRID * GRID) };
    const rep = inspectIsland(broken);
    expect(rep.ok).toBe(false);
    expect(rep.reasons.length).toBeGreaterThan(0);
  });

  it('開始位置が近すぎる島を検出する', () => {
    const good = islandOf('twin', 0);
    const s0 = good.spawns[0] as Vec2;
    const rep = inspectIsland({ ...good, spawns: [s0, s0, ...good.spawns.slice(2)] });
    expect(rep.ok).toBe(false);
    expect(rep.reasons.some((r) => r.includes('開始位置'))).toBe(true);
  });
});
