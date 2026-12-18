// 舞台 (F-11): World3D の生成、環境、島、水、小物、流し灯籠、カメラ、画面揺れ、fov キック。
// World3D はゲーム全体で 1 つを作って使い回す (G-8。作り直さない)。島は buildIsland で入れ替える。
import Phaser from 'phaser';
import type { QualityTier, RenderFrame, ScreenPoint, Stage, StageStats } from '../../contracts/render';
import { CAMERA, SHAKE } from '../../config/feel/camera';
import { DEPTH, QUALITY, VIEW_H, VIEW_W, WORLD_H, WORLD_W } from '../../config/world';
import { cameraPosition, textureToScreen, type CameraPose } from '../../shared/cameraMath';
import { clamp, lerp } from '../../shared/math';
import { dawnWaterLevel } from '../../sim/tideMath';
import type { IslandData, WhimKind } from '../../sim/types';
import { createAtmosphere } from './atmosphere';
import { cameraTargets, finishFocusPoint, initialRig, stepRig, type RigState } from './cameraRig';
import { applyQuality, initEnvironment, renderSize } from './environment';
import { createIslandMesh, type IslandMesh } from './islandMesh';
import { applyLayout, initialLayout, stepLayout, type LayoutState } from './layoutShift';
import { createLanterns } from './lanterns';
import { createProps, type Props } from './props';
import { createReeds, type Reeds } from './reeds';
import { addTrauma, holdFloor, kickFovState, shakeOffset, stepFovKick, stepShake, type FovKickState, type ShakeState } from './shake';
import { createWater } from './water';

export interface StageOptions {
  readonly quality: QualityTier;
  readonly shakeScale: number;
  /** false にするとタイルドライト非対応の GPU と同じ経路 (C-4 のフォールバック) になる。sandbox の確認用。既定 true。 */
  readonly allowTiledLights?: boolean;
}

/** sandbox と E2E のためのデバッグ用の口 (契約の Stage には含めない)。 */
export interface DebugStage extends Stage {
  /** play の距離を固定する (null で解除)。 */
  setDistanceOverride(distance: number | null): void;
  /** 水面の y (補間後の水位)。 */
  waterY(): number;
}

interface IslandParts { readonly mesh: IslandMesh; readonly props: Props; readonly reeds: Reeds }

/** 描画フレームの時間刻みの上限 (タブ復帰などで飛ばさない)。 */
const MAX_DT = 0.1;
const RAD_TO_DEG = 180 / Math.PI;

function waterLevel(frame: RenderFrame): number {
  return lerp(frame.prev.tide.level, frame.curr.tide.level, clamp(frame.alpha, 0, 1));
}

/** 潮の上昇が始まったフレームか (tideRise イベント、または riseT が負から 0 以上になった)。 */
function tideRiseStarted(frame: RenderFrame): boolean {
  return frame.events.some((e) => e.type === 'tideRise') || (frame.prev.tide.riseT < 0 && frame.curr.tide.riseT >= 0);
}

export function createDebugStage(scene: Phaser.Scene, opts: StageOptions): DebugStage {
  let tier = opts.quality;
  const size = renderSize(tier);
  const world = scene.add.world3D(VIEW_W / 2, VIEW_H / 2, size.width, size.height);
  world.setDisplaySize(WORLD_W, WORLD_H).setDepth(DEPTH.world);
  const { tiledLights } = initEnvironment(world, tier, opts.allowTiledLights ?? true);
  const atmosphere = createAtmosphere(scene, world);
  const water = createWater(world);
  const lanterns = createLanterns(world);
  const projected = new Phaser.Math.Vector3();

  let island: IslandParts | null = null;
  let rig: RigState = initialRig();
  let layout: LayoutState | null = null;
  let shake: ShakeState = { trauma: 0, floor: 0, floorT: 0 };
  let fov: FovKickState = { kick: 0, holdT: 0 };
  let shakeScale = opts.shakeScale;
  let distanceOverride: number | null = null;
  let waterY = 0;

  const lanternLightsOn = (): boolean => QUALITY[tier].lanternLights && tiledLights;
  lanterns.setLights(lanternLightsOn());

  function aimCamera(pose: CameraPose, roll: number): void {
    const cam = world.camera;
    const p = cameraPosition(pose);
    cam.setPosition(p.x, p.y, p.z).lookAt(pose.focusX, pose.focusY, pose.focusZ);
    cam.rotationZ = roll;
    cam.fov = pose.fov * RAD_TO_DEG + fov.kick;
    cam.update();
  }

  function updateCamera(frame: RenderFrame, dt: number): CameraPose {
    rig = stepRig(rig, {
      mode: frame.cameraMode, modeT: frame.cameraModeT, duration: frame.cameraModeDuration,
      targets: cameraTargets(frame), finishFocus: finishFocusPoint(frame), dt, forceDistance: distanceOverride,
    });
    const pose = rig.pose;
    if (pose === null) throw new Error('カメラの姿勢を決められませんでした (stepRig が null を返しました)');
    layout = layout === null ? initialLayout(frame.layout) : stepLayout(layout, frame.layout, dt);
    return applyLayout(pose, layout.offset, CAMERA.play.aspect);
  }

  function updateShake(frame: RenderFrame, dt: number): { readonly x: number; readonly y: number; readonly roll: number } {
    if (tideRiseStarted(frame)) shake = holdFloor(shake, SHAKE.tideFloor, SHAKE.tideFloorSec);
    shake = stepShake(shake, dt);
    fov = stepFovKick(fov, dt);
    return shakeOffset(shake, frame.realTime, shakeScale);
  }

  function updateScene(frame: RenderFrame, pose: CameraPose, dt: number): void {
    const cam = cameraPosition(pose);
    waterY = dawnWaterLevel(waterLevel(frame), frame.dawn);
    atmosphere.update(frame.dawn, pose.distance, dt);
    water.update({
      level: waterY, previewLevel: frame.curr.tide.previewLevel, warning: frame.curr.tide.warning, realTime: frame.realTime,
      camX: cam.x, camZ: cam.z, forwardX: pose.focusX - cam.x, forwardZ: pose.focusZ - cam.z,
    });
    island?.props.update(frame.curr.bonfires, waterY, frame.realTime);
    island?.reeds.update(waterY, frame.events, dt);
    lanterns.update(frame.lanternLedger, waterY, frame.realTime, dt);
  }

  return {
    world,
    buildIsland(next: IslandData, whim: WhimKind, terrainPixels?: Uint8ClampedArray): void {
      island?.reeds.destroy();
      island?.props.destroy();
      island?.mesh.destroy();
      island = {
        mesh: createIslandMesh(scene, world, next, terrainPixels),
        props: createProps(world, next),
        reeds: createReeds(world, next, QUALITY[tier].reeds),
      };
      atmosphere.setWhim(whim);
      rig = initialRig();
    },
    update(frame: RenderFrame): void {
      const dt = frame.paused ? 0 : Math.min(Math.max(frame.realDt, 0), MAX_DT);
      const pose = updateCamera(frame, dt);
      const off = updateShake(frame, dt);
      world.setPosition(VIEW_W / 2 + off.x, VIEW_H / 2 + off.y);
      updateScene(frame, pose, dt);
      aimCamera(pose, off.roll);   // 最後に camera.update() まで (project はこの後に呼ぶ)
    },
    addTrauma(amount: number): void { shake = addTrauma(shake, amount); },
    kickFov(degrees: number, holdSec = 0): void { fov = kickFovState(fov, degrees, holdSec); },
    setShakeScale(scale: number): void { shakeScale = clamp(scale, 0, 1); },
    setQuality(next: QualityTier): void {
      tier = next;
      applyQuality(world, tier);
      island?.reeds.setCount(QUALITY[tier].reeds);
      lanterns.setLights(lanternLightsOn());
    },
    worldToScreen(x: number, y: number, z: number, out: ScreenPoint): ScreenPoint {
      world.camera.project(x, y, z, projected);
      const s = textureToScreen(projected.x, projected.y, world.x, world.y, world.displayWidth, world.displayHeight, world.width, world.height);
      out.x = s.x;
      out.y = s.y;
      out.depth = projected.z;
      out.onScreen = projected.z > 0 && s.x >= 0 && s.x <= VIEW_W && s.y >= 0 && s.y <= VIEW_H;
      return out;
    },
    getStats(): StageStats {
      return { drawCalls: world.drawCalls, lightsDrawn: world.lightsDrawn, lightsDropped: world.lightsDropped, tiledLights: world.tiledLights, quality: tier };
    },
    destroy(): void {
      island?.reeds.destroy();
      island?.props.destroy();
      island?.mesh.destroy();
      island = null;
      lanterns.destroy();
      water.destroy();
      atmosphere.destroy();
      world.destroy();
    },
    setDistanceOverride(distance: number | null): void { distanceOverride = distance === null ? null : clamp(distance, 20, 64); },
    waterY: () => waterY,
  };
}

export function createStage(scene: Phaser.Scene, opts: StageOptions): Stage {
  return createDebugStage(scene, opts);
}
