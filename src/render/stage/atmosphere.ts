// 空・フォグ・環境光・平行光・周辺減光・夜明けのフラッシュ (C-4)。濃霧の切り替えは setWhim で一度に行う。
import type Phaser from 'phaser';
import type { WhimKind } from '../../sim/types';
import { TEX } from '../../config/assets';
import { DAWN, FOG_NIGHT, UI_COLORS } from '../../config/palette';
import { DEPTH, VIEW_H, VIEW_W } from '../../config/world';
import { atmosphereLook, fogRange, type AtmosphereLook } from './atmosphereMath';

type World = Phaser.GameObjects.World3D;

export interface Atmosphere {
  /** 気まぐれに合わせて空・環境光・月光・周辺減光を切り替える (buildIsland の中で呼ぶ)。 */
  setWhim(whim: WhimKind): void;
  /** 毎フレーム: フォグ (カメラ距離に追従)、夜明けの補間とフラッシュ。 */
  update(dawn01: number, cameraDistance: number, realDt: number): void;
  destroy(): void;
}

const FLASH_NONE = -1;

export function createAtmosphere(scene: Phaser.Scene, world: World): Atmosphere {
  const vignette = scene.add.image(VIEW_W / 2, VIEW_H / 2, TEX.vignette)
    .setDisplaySize(VIEW_W, VIEW_H).setDepth(DEPTH.vignette).setTint(UI_COLORS.vignetteNormal).setScrollFactor(0);
  const flash = scene.add.rectangle(VIEW_W / 2, VIEW_H / 2, VIEW_W, VIEW_H, DAWN.flashColor)
    .setDepth(DEPTH.flash).setAlpha(0).setVisible(false).setScrollFactor(0);

  let dense = 0;
  let dawnOn = false;
  let dawnSky = false;
  let flashT = FLASH_NONE;
  let skyKey = '';
  let lookKey = '';

  function applySky(): void {
    const key = dawnSky ? TEX.skyDawn : dense >= 0.5 ? TEX.skyFog : TEX.skyNight;
    if (key === skyKey) return;
    skyKey = key;
    world.setSky(key);
  }

  function applyLook(dawn01: number): AtmosphereLook {
    const look = atmosphereLook(dense, dawn01);
    const key = `${dense}|${dawn01.toFixed(4)}`;
    if (key === lookKey) return look;
    lookKey = key;
    world.setAmbientColor(look.ambient);
    world.setDirectionalLight(look.dirX, look.dirY, look.dirZ, look.dirColor, look.dirIntensity);
    world.setBackgroundColor(look.fog);
    return look;
  }

  /** フラッシュ: alpha 0 → peak → 0 の三角形。半分で空を夜明けの空へ替える。 */
  function stepFlash(dt: number): void {
    if (flashT === FLASH_NONE) return;
    flashT += dt;
    const k = Math.min(1, flashT / DAWN.flashSec);
    const alpha = DAWN.flashPeakAlpha * (1 - Math.abs(2 * k - 1));
    flash.setAlpha(alpha).setVisible(alpha > 0);
    if (k >= 0.5 && !dawnSky) {
      dawnSky = true;
      applySky();
    }
    if (k >= 1) {
      flashT = FLASH_NONE;
      flash.setVisible(false);
    }
  }

  function trackDawn(dawn01: number): void {
    if (dawn01 > 0 && !dawnOn) {
      dawnOn = true;
      flashT = 0;
    } else if (dawn01 <= 0 && dawnOn) {
      dawnOn = false;
      dawnSky = false;
      flashT = FLASH_NONE;
      flash.setVisible(false);
      applySky();
    }
  }

  return {
    setWhim(whim) {
      dense = whim === 'fog' ? 1 : 0;
      vignette.setTint(dense >= 0.5 ? FOG_NIGHT.vignetteTint : UI_COLORS.vignetteNormal);
      applySky();
      lookKey = '';
    },
    update(dawn01, cameraDistance, realDt) {
      trackDawn(dawn01);
      stepFlash(realDt);
      const look = applyLook(dawn01);
      const { near, far } = fogRange(cameraDistance, dense);
      world.setFog(look.fog, near, far);
    },
    destroy() {
      vignette.destroy();
      flash.destroy();
    },
  };
}
