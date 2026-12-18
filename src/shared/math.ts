// 数学の小さな純関数。

export function clamp(v: number, min: number, max: number): number {
  return v < min ? min : v > max ? max : v;
}

export function clamp01(v: number): number {
  return clamp(v, 0, 1);
}

export function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

export function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = clamp01((x - edge0) / (edge1 - edge0));
  return t * t * (3 - 2 * t);
}

/** 指数平滑の係数 1 − exp(−rate·dt)。 */
export function expSmooth(rate: number, dt: number): number {
  return 1 - Math.exp(-rate * dt);
}

/** −π〜π に収める。 */
export function wrapAngle(a: number): number {
  const twoPi = Math.PI * 2;
  let r = (a + Math.PI) % twoPi;
  if (r < 0) r += twoPi;
  return r - Math.PI;
}

/** current から target へ、最短回りで最大 maxStep だけ回す。 */
export function turnToward(current: number, target: number, maxStep: number): number {
  const diff = wrapAngle(target - current);
  if (Math.abs(diff) <= maxStep) return current + diff;
  return current + Math.sign(diff) * maxStep;
}

/** Mesh3D.rotationY と同じ規約の向き。前方 = (−sin f, −cos f)。 */
export function facingFromDir(dx: number, dz: number): number {
  return Math.atan2(-dx, -dz);
}

export function dirFromFacing(f: number): { readonly x: number; readonly z: number } {
  return { x: -Math.sin(f), z: -Math.cos(f) };
}

/**
 * 線分 (a→b) と円 (c, r) の交差。当たらなければ −1、当たれば線分上の t (0〜1。入り口)。
 * 始点が円の中なら 0。接する場合も命中。
 */
export function segmentCircleHit(
  ax: number, az: number, bx: number, bz: number, cx: number, cz: number, r: number,
): number {
  const dx = bx - ax;
  const dz = bz - az;
  const fx = ax - cx;
  const fz = az - cz;
  const c = fx * fx + fz * fz - r * r;
  if (c <= 0) return 0;
  const a = dx * dx + dz * dz;
  if (a < 1e-12) return -1;
  const b = fx * dx + fz * dz;
  const disc = b * b - a * c;
  if (disc < 0) return -1;
  const t = (-b - Math.sqrt(disc)) / a;
  return t >= 0 && t <= 1 ? t : -1;
}

export function easeInOutSine(t: number): number {
  return -(Math.cos(Math.PI * t) - 1) / 2;
}

export function easeInOutCubic(t: number): number {
  return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
}

export function easeOutBack(t: number): number {
  const c1 = 1.70158;
  const c3 = c1 + 1;
  return 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2);
}
