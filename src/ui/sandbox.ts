// ?sandbox=ui: 黒い背景の上に、キー ←/→ で全画面 (メニュー系、試合中) と部品の見本帳を順に表示する (F-13)。
// 場面は sandboxFrames/ (menus.ts = メニュー系、hud.ts = 試合中、gallery.ts = 部品の見本帳)。ここは枠だけ。
// 開発用の確認画面。本番のファイルからは import されない (main.ts が import.meta.glob で遅延読み込みする)。
import Phaser from 'phaser';
import { VIEW_H, VIEW_W } from '../config/world';
import type { UrlParams } from '../shared/urlParams';
import { createStaticTextures } from '../textures';
import { createUi } from './index';
import { GALLERY_FRAMES } from './sandboxFrames/gallery';
import { HUD_FRAMES } from './sandboxFrames/hud';
import { MENU_FRAMES } from './sandboxFrames/menus';
import { BASE_FLOW, CONNECTED, type SandboxFrame } from './sandboxFrames/shared';
import type { UiModel } from '../contracts/ui';

const FRAMES: readonly SandboxFrame[] = [...MENU_FRAMES, ...HUD_FRAMES, ...GALLERY_FRAMES];

/** 見本帳の間は、どの画面も出さない (HUD なしの playing)。 */
const BLANK_MODEL = (realTime: number): UiModel => ({ flow: { ...BASE_FLOW, screen: 'playing' }, hud: null, debug: null, realTime, connected: CONNECTED, audioLocked: false });

interface AuditResult {
  readonly texts: number;
  readonly minFontPx: number;
  readonly overflows: readonly string[];
  readonly outside: readonly string[];
}
export interface UiSandboxApi {
  readonly ready: boolean;
  readonly names: readonly string[];
  readonly index: number;
  audit(): AuditResult;
  /** i 番目の場面へ移る (撮影用)。 */
  select(i: number): void;
}
declare global {
  interface Window { __UI_SANDBOX__?: UiSandboxApi }
}

function isVisible(obj: Phaser.GameObjects.GameObject): boolean {
  let o: Phaser.GameObjects.GameObject | Phaser.GameObjects.Container | null = obj;
  while (o !== null) {
    if (!(o as unknown as { visible: boolean }).visible) return false;
    o = (o as unknown as { parentContainer: Phaser.GameObjects.Container | null }).parentContainer;
  }
  return true;
}

function collectTexts(list: readonly Phaser.GameObjects.GameObject[], out: Phaser.GameObjects.Text[]): void {
  for (const o of list) {
    if (o.type === 'Text') out.push(o as Phaser.GameObjects.Text);
    else if (o.type === 'Container') collectTexts((o as Phaser.GameObjects.Container).list, out);
  }
}

/** 見えている文字が、最小 20px を守り、折り返し幅と画面の中に収まっているかを調べる。 */
function auditScene(scene: Phaser.Scene): AuditResult {
  const texts: Phaser.GameObjects.Text[] = [];
  collectTexts(scene.children.list, texts);
  const shown = texts.filter((t) => isVisible(t) && t.text !== '');
  const overflows: string[] = [];
  const outside: string[] = [];
  let minFont = Infinity;
  for (const t of shown) {
    minFont = Math.min(minFont, parseFloat(String(t.style.fontSize)));
    const maxW = t.getData('maxW') as number | undefined;
    if (maxW !== undefined && t.width > maxW + 2) overflows.push(`${t.text.slice(0, 24)} (${Math.round(t.width)} > ${maxW})`);
    const b = t.getBounds();
    if (b.left < -1 || b.top < -1 || b.right > VIEW_W + 1 || b.bottom > VIEW_H + 1) outside.push(`${t.text.slice(0, 24)} [${Math.round(b.left)},${Math.round(b.top)},${Math.round(b.right)},${Math.round(b.bottom)}]`);
  }
  return { texts: shown.length, minFontPx: minFont === Infinity ? 0 : minFont, overflows, outside };
}


interface GalleryRuntime { readonly root: Phaser.GameObjects.Container; readonly update: (realTime: number) => void }

class UiSandboxScene extends Phaser.Scene {
  private ui: ReturnType<typeof createUi> | null = null;
  private index = 0;
  private readonly galleries = new Map<string, GalleryRuntime>();

  constructor() { super('ui-sandbox'); }

  create(): void {
    createStaticTextures(this);
    this.ui = createUi(this);
    const step = (d: number): void => { this.select(this.index + d); };
    this.input.keyboard?.on('keydown-RIGHT', () => step(1));
    this.input.keyboard?.on('keydown-LEFT', () => step(-1));
    const currentIndex = (): number => this.index;
    window.__UI_SANDBOX__ = {
      ready: true,
      names: FRAMES.map((f) => f.name),
      get index(): number { return currentIndex(); },
      audit: () => auditScene(this),
      select: (i) => { this.select(i); },
    };
  }

  private select(i: number): void {
    this.index = (i + FRAMES.length) % FRAMES.length;
    const f = FRAMES[this.index];
    for (const [name, g] of this.galleries) g.root.setVisible(f?.kind === 'gallery' && f.name === name);
    if (f?.kind === 'gallery' && !this.galleries.has(f.name)) {
      const root = this.add.container(0, 0).setDepth(25);
      const built = f.build(this, root);
      this.galleries.set(f.name, { root, update: (t) => { built.update(t); } });
    }
    const g = f === undefined ? undefined : this.galleries.get(f.name);
    g?.root.setVisible(true);
  }

  update(time: number): void {
    const f = FRAMES[this.index];
    const t = time / 1000;
    if (f === undefined) return;
    if (f.kind === 'ui') { this.ui?.render(f.model(t)); return; }
    this.ui?.render(BLANK_MODEL(t));
    this.galleries.get(f.name)?.update(t);
  }
}

export function start(params: UrlParams): void {
  new Phaser.Game({
    type: Phaser.WEBGL,
    parent: 'game',
    width: VIEW_W,
    height: VIEW_H,
    backgroundColor: '#000000',
    scale: { mode: Phaser.Scale.FIT, autoCenter: Phaser.Scale.CENTER_BOTH },
    render: { antialias: true, powerPreference: 'high-performance', preserveDrawingBuffer: params.e2e },
    input: { gamepad: false },
    audio: { noAudio: true },
    scene: [UiSandboxScene],
  });
}
