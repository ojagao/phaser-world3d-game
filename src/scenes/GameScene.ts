// ゲーム本体のシーン (E-10)。World3D (stage)、actors、ui を1つずつ持ち、シーンは切り替えない (画面遷移は FlowState)。
import Phaser from 'phaser';
import { installDebugApi } from '../app/debugApi';
import { runEffects, type EffectDeps, type SessionHost } from '../app/effects';
import { SHAKE_SCALE } from '../config/integration';
import type { ErrorTrap } from '../app/errorTrap';
import { createFlow } from '../app/flow';
import { parseSave } from '../app/save';
import { loadRaw, type StorageLike } from '../app/storage';
import { createAudioEngine } from '../audio';
import { DEPTH, VIEW_H, VIEW_W } from '../config/world';
import { createInputHub, browserInputSources } from '../input';
import { createActors } from '../render/actors';
import { createStage } from '../render/stage';
import type { UrlParams } from '../shared/urlParams';
import { createUi } from '../ui';
import { GAME_SCENE_KEY } from './BootScene';
import { createDebugDeps } from './debugDeps';
import { updateFrame } from './frame';
import { initialState, dispatch, SAVE_KEY, type Runtime } from './runtime';
import { applyQualitySetting, beginFight, fastForward, flushPending, launchFireworks, persistSave, requestRound, startAttract, stopSession } from './sessionControl';
import { setSpeed } from '../app/simClock';
import { watchBackbufferScale } from './backbufferWatch';
import { todayKey } from './dateKey';

const SEED_RANGE = 0x7fffffff;

function safeStorage(): StorageLike | null {
  try { return window.localStorage; } catch { return null; }   // プライベートモードなどでは「保存なし」で続行 (E-11)
}

export class GameScene extends Phaser.Scene {
  private rt: Runtime | null = null;

  /** fixedScale = true なら倍率はリサイズに追従させない (?e2e=1、sandbox、プローブ、?scale= 指定)。 */
  constructor(
    private readonly params: UrlParams,
    private readonly trap: ErrorTrap,
    private backbuffer = 1,
    private readonly fixedScale = true,
  ) { super(GAME_SCENE_KEY); }

  /** バックバッファの倍率を変える。ゲームの大きさ → 動いている全シーンのカメラの順 (論理座標は 1280×720 のまま)。 */
  private applyBackbuffer(scale: number): void {
    this.backbuffer = scale;
    this.scale.setGameSize(VIEW_W * scale, VIEW_H * scale);
    for (const sc of this.scene.manager.getScenes(true)) sc.cameras.main.setOrigin(0, 0).setZoom(scale);
  }

  create(): void {
    this.cameras.main.setOrigin(0, 0).setZoom(this.backbuffer);   // 論理座標 1280×720 のまま、バックバッファだけ大きくする
    const storage = safeStorage();
    const save = parseSave(loadRaw(storage, SAVE_KEY));
    const seed = this.params.seed ?? Math.floor(Math.random() * SEED_RANGE);
    const dateKey = todayKey();
    const { state, effects } = createFlow(save, dateKey, seed, { fastIntro: this.params.e2e && !this.params.fullIntro });
    const tier = this.params.quality ?? (this.params.e2e ? 'low' : save.settings.quality === 'auto' ? 'high' : save.settings.quality);
    const stage = createStage(this, { quality: tier, shakeScale: SHAKE_SCALE[save.settings.shake] });
    const actors = createActors(this, stage.world, { quality: tier });
    const ui = createUi(this);
    const audio = createAudioEngine();
    const input = createInputHub(browserInputSources());
    const fadeRect = this.add.rectangle(VIEW_W / 2, VIEW_H / 2, VIEW_W, VIEW_H, 0x000000).setDepth(DEPTH.fade).setScrollFactor(0).setAlpha(0);

    const ref: { rt: Runtime | null } = { rt: null };
    const need = (): Runtime => {
      if (ref.rt === null) throw new Error('GameScene の準備が済む前に操作が呼ばれました');
      return ref.rt;
    };
    const host: SessionHost = {
      startAttract: () => { startAttract(need()); },
      startRound: (config) => { requestRound(need(), config, false); },
      beginFight: () => { beginFight(need()); },
      stopSession: () => { stopSession(need()); },
      setCamera: (mode, focusIds, duration) => { need().camera = { mode, focusIds, duration, t: 0 }; },
      setDawn: (on) => { need().dawn.target = on ? 1 : 0; },
      setTimeScale: (scale) => { const r = need(); r.clock = setSpeed(r.clock, scale); },
      fastForward: () => { const r = need(); fastForward(r, (final) => { dispatch(r, { type: 'roundEnded', final }); }); },
      launchFireworks: (ids) => { launchFireworks(need(), ids); },
      setQuality: (q) => { applyQualitySetting(need(), q); },
      persist: (data) => { persistSave(need(), data); },
    };
    const effectDeps: EffectDeps = { audio, input, stage, host, musicSeed: () => need().flow.match?.config.baseSeed ?? this.params.seed ?? 1 };
    const rt: Runtime = { ...initialState(), params: this.params, scene: this, stage, actors, ui, audio, input, fadeRect, storage, effectDeps, flow: state, padLostHandled: new Set() };
    ref.rt = rt;
    this.rt = rt;
    rt.debugOverlay = this.params.debug;
    this.bindWindowEvents(rt);
    if (!this.fixedScale) {
      const stop = watchBackbufferScale(window, () => this.backbuffer, (s) => { this.applyBackbuffer(s); });
      this.events.once(Phaser.Scenes.Events.SHUTDOWN, stop);
      this.events.once(Phaser.Scenes.Events.DESTROY, stop);
    }
    runEffects([{ type: 'applySettings', settings: save.settings }, ...effects], effectDeps);
    flushPending(rt);
    installDebugApi(createDebugDeps(rt, () => this.trap.getErrors(), () => ({ dateKey, seed })));
    rt.ready = true;
  }

  private bindWindowEvents(rt: Runtime): void {
    const unlock = (): void => { rt.audio.unlock(); };
    window.addEventListener('keydown', unlock);
    const click = (e: PointerEvent): void => {   // タイトルだけ、主ボタンのクリックで始める
      if (e.button === 0 && rt.flow.screen === 'title') dispatch(rt, { type: 'press', press: { device: 'kb1', button: 'confirm' } });
    };
    window.addEventListener('pointerdown', unlock);
    window.addEventListener('pointerdown', click);
    const debugKey = (e: KeyboardEvent): void => {
      if (e.code === 'F3') { e.preventDefault(); rt.debugOverlay = !rt.debugOverlay; }
    };
    const visibility = (): void => {
      dispatch(rt, { type: 'visibility', hidden: document.hidden });
      rt.audio.setSuspended(document.hidden);
    };
    // ウィンドウがフォーカスを失ったら自動ポーズ (?e2e=1 の自動テストはフォーカスを持たないので付けない)。音は止めない
    const blur = (): void => { dispatch(rt, { type: 'visibility', hidden: true }); };
    window.addEventListener('keydown', debugKey);
    document.addEventListener('visibilitychange', visibility);
    if (!this.params.e2e) window.addEventListener('blur', blur);
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      window.removeEventListener('keydown', unlock);
      window.removeEventListener('pointerdown', unlock);
      window.removeEventListener('pointerdown', click);
      window.removeEventListener('keydown', debugKey);
      window.removeEventListener('blur', blur);
      document.removeEventListener('visibilitychange', visibility);
      rt.input.dispose();
      rt.audio.dispose();
    });
  }

  update(): void {
    if (this.rt !== null) updateFrame(this.rt, performance.now());
  }
}
