// テスト用の偽の World3D (node の vitest で動く)。actors が使う範囲のメソッドだけを持ち、呼び出しを記録する。
// phaser は import しない。
import type { World } from './worldTypes';

export class FakeMesh {
  x = 0; y = 0; z = 0;
  rotationX = 0; rotationY = 0; rotationZ = 0;
  scaleX = 1; scaleY = 1; scaleZ = 1;
  visible = true;
  tint = 0xffffff;
  glow = 0;
  alpha = 1;
  lighting = true;
  castShadow = true;
  blend = 'NORMAL';
  frame = '';
  size = 0;
  parent: FakeMesh | null = null;
  children: FakeMesh[] = [];
  destroyed = false;
  readonly glowCalls: number[] = [];
  readonly alphaCalls: number[] = [];
  readonly lookAtCalls: [number, number, number][] = [];

  constructor(readonly world: FakeWorld, readonly kind: string, readonly geometry: string, readonly decal = false, frame = '') {
    this.frame = frame;
  }

  setPosition(x: number, y: number, z: number): this { this.x = x; this.y = y; this.z = z; return this; }
  setRotation(x: number, y = 0, z = 0): this { this.rotationX = x; this.rotationY = y; this.rotationZ = z; return this; }
  setScale(x: number, y = x, z = x): this { this.scaleX = x; this.scaleY = y; this.scaleZ = z; return this; }
  doubleSided = false;
  setDoubleSided(): this { this.doubleSided = true; return this; }
  setSize(): this { return this; }
  setOrigin(): this { return this; }
  setUpright(): this { return this; }
  setTint(c: number): this { this.tint = c; return this; }
  setGlow(g: number): this { this.glow = g; this.glowCalls.push(g); return this; }
  setAlpha(a: number): this { this.alpha = a; this.alphaCalls.push(a); return this; }
  setLighting(v: boolean): this { this.lighting = v; return this; }
  setCastShadow(v: boolean): this { this.castShadow = v; return this; }
  setBlendMode(m: string): this { this.blend = m; return this; }
  setVisible(v: boolean): this { this.visible = v; return this; }
  setFrame(f: string): this { this.frame = f; return this; }
  lookAt(x: number, y: number, z: number): this { this.lookAtCalls.push([x, y, z]); return this; }
  add(child: FakeMesh | FakeMesh[]): this {
    for (const c of Array.isArray(child) ? child : [child]) { c.parent = this; this.children.push(c); }
    return this;
  }
  destroy(): void {
    for (const c of [...this.children]) c.destroy();
    this.destroyed = true;
    const i = this.world.meshes.indexOf(this);
    if (i >= 0) this.world.meshes.splice(i, 1);
  }
}

export class FakeLight {
  x = 0; y = 0; z = 0; visible = true; following: FakeMesh | null = null;
  constructor(public radius: number, public color: number, public intensity: number) {}
  setPosition(x: number, y: number, z: number): this { this.x = x; this.y = y; this.z = z; return this; }
  setRadius(r: number): this { this.radius = r; return this; }
  setColor(c: number): this { this.color = c; return this; }
  setIntensity(i: number): this { this.intensity = i; return this; }
  setVisible(v: boolean): this { this.visible = v; return this; }
  startFollow(m: FakeMesh): this { this.following = m; return this; }
  stopFollow(): this { this.following = null; return this; }
}

export class FakeEmitter {
  active = true; visible = true; emitting: boolean; spread: number; frequency = 50;
  readonly direction = { x: 0, y: 1, z: 0, set(x: number, y: number, z: number) { this.x = x; this.y = y; this.z = z; } };
  readonly zone = { x: 0, y: 0, z: 0, set(x: number, y: number, z: number) { this.x = x; this.y = y; this.z = z; } };
  readonly tint: { start: number; end: number };
  readonly emitted: { count: number; x: number; y: number; z: number }[] = [];
  destroyed = false;
  constructor(readonly world: FakeWorld, readonly name: string, readonly cfg: Record<string, unknown>) {
    this.emitting = cfg.emitting as boolean;
    this.spread = cfg.spread as number;
    this.tint = { ...(cfg.tint as { start: number; end: number }) };
  }
  setPosition(): this { return this; }
  setVisible(v: boolean): this { this.visible = v; return this; }
  emitParticle(count: number, x: number, y: number, z: number): this { this.emitted.push({ count, x, y, z }); return this; }
  destroy(): void {
    this.destroyed = true;
    const i = this.world.emitters.indexOf(this);
    if (i >= 0) this.world.emitters.splice(i, 1);
  }
}

export class FakeWorld {
  readonly meshes: FakeMesh[] = [];
  readonly lights: FakeLight[] = [];
  readonly emitters: FakeEmitter[] = [];
  readonly geometries = new Map<string, number>();
  tiledLights = true;

  private mesh(kind: string, geometry: string, x: number, y: number, z: number, decal = false, frame = ''): FakeMesh {
    const m = new FakeMesh(this, kind, geometry, decal, frame).setPosition(x, y, z);
    this.meshes.push(m);
    return m;
  }
  getGeometry(key: string): object | null { return this.geometries.has(key) ? {} : null; }
  createLathe(key: string): object { this.geometries.set(key, (this.geometries.get(key) ?? 0) + 1); return {}; }
  createGeometry(key: string): object { this.geometries.set(key, (this.geometries.get(key) ?? 0) + 1); return {}; }
  createExtrude(key: string): object { this.geometries.set(key, (this.geometries.get(key) ?? 0) + 1); return {}; }
  addMesh(x: number, y: number, z: number, geometry: string, _tex?: string, frame = ''): FakeMesh { return this.mesh('mesh', geometry, x, y, z, false, frame); }
  addContainer(x = 0, y = 0, z = 0): FakeMesh { return this.mesh('container', 'container', x, y, z); }
  addSphere(x: number, y: number, z: number, r: number, _t?: string, frame = ''): FakeMesh { return this.mesh('sphere', `sphere:${r}`, x, y, z, false, frame); }
  addCylinder(x: number, y: number, z: number, _r?: number, _h?: number, _t?: string, frame = ''): FakeMesh { return this.mesh('cylinder', 'cylinder', x, y, z, false, frame); }
  addCone(x: number, y: number, z: number, _r?: number, _h?: number, _t?: string, frame = ''): FakeMesh { return this.mesh('cone', 'cone', x, y, z, false, frame); }
  addPlane(x: number, y: number, z: number, _w?: number, _d?: number, _t?: string, frame = ''): FakeMesh { return this.mesh('plane', 'plane', x, y, z, false, frame); }
  addBillboard(x: number, y: number, z: number, _t?: string, frame = ''): FakeMesh { return this.mesh('billboard', 'billboard', x, y, z, false, frame); }
  addDecal(x: number, y: number, z: number, _nx?: number, _ny?: number, _nz?: number, size = 0, _t?: string, frame = ''): FakeMesh { const m = this.mesh('decal', 'quad', x, y, z, true, frame); m.size = size; return m; }
  addLight(_x: number, _y: number, _z: number, radius: number, color: number, intensity: number): FakeLight {
    const l = new FakeLight(radius, color, intensity);
    this.lights.push(l);
    return l;
  }
  removeLight(l: FakeLight): void { const i = this.lights.indexOf(l); if (i >= 0) this.lights.splice(i, 1); }
  addParticles(_x: number, _y: number, _z: number, _t: string, cfg: Record<string, unknown>): FakeEmitter {
    const e = new FakeEmitter(this, String(cfg.name), cfg);
    this.emitters.push(e);
    return e;
  }
  asWorld(): World { return this as unknown as World; }
}
