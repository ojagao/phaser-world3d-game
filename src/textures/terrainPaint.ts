// 島の高さから tex-terrain の画素を作る。純粋 (Phaser も DOM も使わない)。
import { NIGHT } from '../config/palette';
import { clamp, clamp01, smoothstep } from '../shared/math';
import type { IslandData } from '../sim/types';
import { hash2 } from '../shared/rng';

type Rgb = readonly [r: number, g: number, b: number];

const SAND = hexToRgb(NIGHT.sand);
const GRASS = hexToRgb(NIGHT.grass);
const ROCK = hexToRgb(NIGHT.rock);
const SUMMIT = hexToRgb(NIGHT.summit);
const SEABED = hexToRgb(NIGHT.seabed);
const CONTOUR = hexToRgb(0xbfe8ff);
const CONTOUR_ALPHA = 0.55;
/** 等高線の半幅 (px)。2px の線。 */
const CONTOUR_HALF_WIDTH = 1;
/** 破線の周期 (px)。 */
const DASH_ON = 4;
const DASH_PERIOD = 7;
/** この勾配 (高さ/距離) より緩い所は等高線の向きが定まらないので描かない。 */
const MIN_CONTOUR_GRADE = 0.02;
/** 水際の濡れで暗くする割合 (最大)。 */
const WET_DARKEN = 0.08;
const NOISE_AMPLITUDE = 0.08;
const RAD_TO_DEG = 180 / Math.PI;
/** 最低潮位 × この割合より下は海底色へ寄せ始め (0.25)、0.9 で完全に海底色。 */
const DEPTH_FADE_FROM = 0.25;
const DEPTH_FADE_TO = 0.9;
/** テクスチャの端から (辺の長さに対する割合) この範囲は海底色 (0.06) へ、0.12 で元の色。 */
const EDGE_FADE_FROM = 0.06;
const EDGE_FADE_TO = 0.12;

function hexToRgb(hex: number): Rgb {
  return [(hex >> 16) & 255, (hex >> 8) & 255, hex & 255];
}

function mix(a: Rgb, b: Rgb, t: number): Rgb {
  return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
}

function toByte(v: number): number {
  return Math.round(clamp(v, 0, 255));
}

/** 高さ (0〜1)、傾斜 (度)、ノイズ (0〜1) から地面の色 (0〜255 の整数)。 */
export function terrainColorAt(h01: number, slopeDeg: number, noise01: number): readonly [r: number, g: number, b: number] {
  let c = mix(SAND, GRASS, smoothstep(0.18, 0.28, h01));
  c = mix(c, ROCK, smoothstep(0.46, 0.62, h01));
  c = mix(c, SUMMIT, smoothstep(0.84, 0.95, h01));
  c = mix(c, ROCK, 0.6 * smoothstep(22, 42, slopeDeg));
  const shade = (1 - 0.3 * smoothstep(10, 45, slopeDeg)) * (1 + (noise01 - 0.5) * 2 * NOISE_AMPLITUDE);
  return [toByte(c[0] * shade), toByte(c[1] * shade), toByte(c[2] * shade)];
}

interface Sample { h01: number; gx: number; gz: number }

/** 格子の三角形そのまま (Terrain3D.getHeightAt と同じ式) の高さと、ワールド単位の勾配。 */
function sampleGrid(island: IslandData, gridX: number, gridZ: number, out: Sample): void {
  const { cols, rows, heights } = island;
  const cellX = Math.min(cols - 2, Math.floor(gridX));
  const cellZ = Math.min(rows - 2, Math.floor(gridZ));
  const fx = gridX - cellX;
  const fz = gridZ - cellZ;
  const base = cellZ * cols + cellX;
  const h00 = heights[base] ?? 0;
  const h10 = heights[base + 1] ?? 0;
  const h01 = heights[base + cols] ?? 0;
  const h11 = heights[base + cols + 1] ?? 0;
  const lower = fz >= fx;
  out.h01 = lower ? h00 + (h01 - h00) * fz + (h11 - h01) * fx : h00 + (h10 - h00) * fx + (h11 - h10) * fz;
  const dgx = lower ? h11 - h01 : h10 - h00;
  const dgz = lower ? h01 - h00 : h11 - h10;
  out.gx = (dgx * (cols - 1) * island.maxHeight) / island.size;
  out.gz = (dgz * (rows - 1) * island.maxHeight) / island.size;
}

interface GradeField { readonly gx: Float32Array; readonly gz: Float32Array }

/** 格子点ごとの中央差分の勾配 (端は片側差分)。ワールド単位 (sampleGrid と同じ係数)。連続な陰影・混色のために使う。 */
function buildGradeField(island: IslandData): GradeField {
  const { cols, rows, heights } = island;
  const gx = new Float32Array(cols * rows);
  const gz = new Float32Array(cols * rows);
  const kx = (island.maxHeight * (cols - 1)) / island.size;
  const kz = (island.maxHeight * (rows - 1)) / island.size;
  const h = (c: number, r: number): number => heights[r * cols + c] ?? 0;
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const c0 = Math.max(0, c - 1);
      const c1 = Math.min(cols - 1, c + 1);
      const r0 = Math.max(0, r - 1);
      const r1 = Math.min(rows - 1, r + 1);
      gx[r * cols + c] = ((h(c1, r) - h(c0, r)) / Math.max(1, c1 - c0)) * kx;
      gz[r * cols + c] = ((h(c, r1) - h(c, r0)) / Math.max(1, r1 - r0)) * kz;
    }
  }
  return { gx, gz };
}

/** 等高線の被覆率 (0〜1)。破線。grade = 勾配の大きさ。 */
function contourCoverage(s: Sample, grade: number, levels: readonly number[], texelWorld: number, px: number, py: number, maxHeight: number): number {
  if (grade < MIN_CONTOUR_GRADE) return 0;
  const reach = (CONTOUR_HALF_WIDTH + 0.5) * grade * texelWorld / maxHeight;   // この高さの差の内側だけが線
  let best = 0;
  for (const level of levels) {
    const dh = Math.abs(s.h01 - level);
    if (dh >= reach) continue;
    const cover = clamp01(CONTOUR_HALF_WIDTH + 0.5 - (dh * maxHeight) / (grade * texelWorld));
    if (cover <= best) continue;
    const along = (px * -s.gz + py * s.gx) / grade;
    const phase = ((along % DASH_PERIOD) + DASH_PERIOD) % DASH_PERIOD;
    if (phase < DASH_ON) best = cover;
  }
  return best;
}

/** 最低の潮位の少し上までの水際の濡れ。0〜1。 */
function wetness(h01: number, lowest: number): number {
  return h01 >= lowest + 0.05 ? 0 : 1 - smoothstep(lowest, lowest + 0.05, h01);
}

const H_STEPS = 256;
const G_STEPS = 64;
const GRADE_PER_STEP = 1 / 32;

/** 高さ × 勾配の色の表 (ノイズ0.5)。terrainColorAt と同じ式で作る。 */
function buildColorTable(): Float32Array {
  const table = new Float32Array(H_STEPS * G_STEPS * 3);
  for (let hi = 0; hi < H_STEPS; hi++) {
    for (let gi = 0; gi < G_STEPS; gi++) {
      const slopeDeg = Math.atan((gi + 0.5) * GRADE_PER_STEP) * RAD_TO_DEG;
      const [r, g, b] = terrainColorAt(hi / (H_STEPS - 1), slopeDeg, 0.5);
      const i = (hi * G_STEPS + gi) * 3;
      table[i] = r; table[i + 1] = g; table[i + 2] = b;
    }
  }
  return table;
}
let colorTable: Float32Array | null = null;

/** 一定間隔の格子のノイズ (0〜1)。1画素ずつのハッシュを避けるため、格子の値だけ先に作る。 */
function latticeNoise(seed: number, size: number, cell: number): { readonly values: Float32Array; readonly stride: number } {
  const stride = Math.ceil(size / cell) + 2;
  const values = new Float32Array(stride * stride);
  for (let y = 0; y < stride; y++) for (let x = 0; x < stride; x++) values[y * stride + x] = hash2(seed, x, y);
  return { values, stride };
}

interface Axis { readonly index: Int32Array; readonly frac: Float32Array }

function axisFor(size: number, cell: number): Axis {
  const index = new Int32Array(size);
  const frac = new Float32Array(size);
  for (let p = 0; p < size; p++) {
    const t = p / cell;
    const i = Math.floor(t);
    const f = t - i;
    index[p] = i;
    frac[p] = f * f * (3 - 2 * f);
  }
  return { index, frac };
}

/** 2段のバリューノイズ (7px と 2.5px の格子)。 */
function buildNoise(seed: number, size: number): Float32Array {
  const coarse = latticeNoise(seed, size, 7);
  const fine = latticeNoise(seed + 101, size, 2.5);
  const axisCoarse = axisFor(size, 7);
  const axisFine = axisFor(size, 2.5);
  const out = new Float32Array(size * size);
  const sampleAt = (l: { readonly values: Float32Array; readonly stride: number }, ax: Axis, x: number, y: number): number => {
    const i = (ax.index[y] ?? 0) * l.stride + (ax.index[x] ?? 0);
    const fx = ax.frac[x] ?? 0;
    const fy = ax.frac[y] ?? 0;
    const top = (l.values[i] ?? 0) * (1 - fx) + (l.values[i + 1] ?? 0) * fx;
    const bottom = (l.values[i + l.stride] ?? 0) * (1 - fx) + (l.values[i + l.stride + 1] ?? 0) * fx;
    return top * (1 - fy) + bottom * fy;
  };
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) out[y * size + x] = sampleAt(coarse, axisCoarse, x, y) * 0.65 + sampleAt(fine, axisFine, x, y) * 0.35;
  }
  return out;
}

/**
 * RGBA、size×size (アルファは全て255)。行0 = 最小 z、列0 = 最小 x (ピクセル (px, py) の中心はワールドの
 * ((px+0.5)/size − 0.5, (py+0.5)/size − 0.5) × island.size)。tideLevels01 は島の最大高に対する各潮位 (0〜1)。
 */
export function paintTerrain(island: IslandData, size: number, tideLevels01: readonly number[]): Uint8ClampedArray {
  const out = new Uint8ClampedArray(size * size * 4);
  colorTable ??= buildColorTable();
  const table = colorTable;
  const noise = buildNoise(island.seed, size);
  const field = buildGradeField(island);
  const texelWorld = island.size / size;
  const lowest = tideLevels01[0] ?? -1;
  const depthTo = lowest * DEPTH_FADE_TO;
  const sample: Sample = { h01: 0, gx: 0, gz: 0 };
  const { cols, rows } = island;
  const cellsX = cols - 1;
  const cellsZ = rows - 1;
  const fgx = field.gx;
  const fgz = field.gz;
  const cxs = new Int32Array(size);
  for (let px = 0; px < size; px++) cxs[px] = Math.min(cols - 2, Math.floor(clamp(((px + 0.5) / size) * cellsX, 0, cellsX)));
  for (let py = 0; py < size; py++) {
    const gridZ = clamp(((py + 0.5) / size) * cellsZ, 0, cellsZ);
    const cz = Math.min(rows - 2, Math.floor(gridZ));
    const rowW0 = 1 - (gridZ - cz);
    const rowW1 = gridZ - cz;
    const rowBase = cz * cols;
    const edgeY = Math.min(py + 0.5, size - py - 0.5);
    for (let px = 0; px < size; px++) {
      const gridX = clamp(((px + 0.5) / size) * cellsX, 0, cellsX);
      sampleGrid(island, gridX, gridZ, sample);
      const edge = Math.min(Math.min(px + 0.5, size - px - 0.5), edgeY) / size;
      const kEdge = edge >= EDGE_FADE_TO ? 0 : 1 - smoothstep(EDGE_FADE_FROM, EDGE_FADE_TO, edge);
      const kDepth = lowest > 0 && sample.h01 < depthTo ? 1 - smoothstep(lowest * DEPTH_FADE_FROM, depthTo, sample.h01) : 0;
      const k = kDepth > kEdge ? kDepth : kEdge;
      const i = (py * size + px) * 4;
      if (k >= 1) { out[i] = SEABED[0]; out[i + 1] = SEABED[1]; out[i + 2] = SEABED[2]; out[i + 3] = 255; continue; }
      const grade = Math.sqrt(sample.gx * sample.gx + sample.gz * sample.gz);
      // 色と陰影は連続な勾配で引く (三角形ごとの跳びを出さない)。等高線と濡れは三角形の式のまま。
      const fx = gridX - cxs[px]!;
      const w00 = (1 - fx) * rowW0;
      const w10 = fx * rowW0;
      const w01 = (1 - fx) * rowW1;
      const w11 = fx * rowW1;
      const gi0 = rowBase + cxs[px]!;
      const sx = fgx[gi0]! * w00 + fgx[gi0 + 1]! * w10 + fgx[gi0 + cols]! * w01 + fgx[gi0 + cols + 1]! * w11;
      const sz = fgz[gi0]! * w00 + fgz[gi0 + 1]! * w10 + fgz[gi0 + cols]! * w01 + fgz[gi0 + cols + 1]! * w11;
      const gSmooth = clamp(Math.sqrt(sx * sx + sz * sz) / GRADE_PER_STEP - 0.5, 0, G_STEPS - 1);
      const gi = Math.min(G_STEPS - 2, Math.floor(gSmooth));
      const gf = gSmooth - gi;
      const hi = Math.round(clamp01(sample.h01) * (H_STEPS - 1));
      const t = (hi * G_STEPS + gi) * 3;
      const keep = 1 - k;
      const f = 1 + ((noise[py * size + px] ?? 0.5) - 0.5) * 2 * NOISE_AMPLITUDE * keep;
      let r = ((table[t] ?? 0) * (1 - gf) + (table[t + 3] ?? 0) * gf) * f;
      let g = ((table[t + 1] ?? 0) * (1 - gf) + (table[t + 4] ?? 0) * gf) * f;
      let b = ((table[t + 2] ?? 0) * (1 - gf) + (table[t + 5] ?? 0) * gf) * f;
      const wet = wetness(sample.h01, lowest) * keep;
      if (wet > 0) { const dim = 1 - WET_DARKEN * wet; r = r * dim - 4 * wet; g *= dim; b = b * dim + 4 * wet; }
      const line = k < 1 && tideLevels01.length > 0 ? contourCoverage(sample, grade, tideLevels01, texelWorld, px, py, island.maxHeight) * CONTOUR_ALPHA * keep : 0;
      if (line > 0) { r += (CONTOUR[0] - r) * line; g += (CONTOUR[1] - g) * line; b += (CONTOUR[2] - b) * line; }
      if (k > 0) { r += (SEABED[0] - r) * k; g += (SEABED[1] - g) * k; b += (SEABED[2] - b) * k; }
      out[i] = r; out[i + 1] = g; out[i + 2] = b; out[i + 3] = 255;
    }
  }
  return out;
}
