// 効果音の一覧 (SfxId → 合成関数)。個々の合成は sfxImpact / sfxWorld / sfxUi。
import type { SfxId } from '../contracts/audio';
import * as impact from './sfxImpact';
import * as sup from './sfxSuper';
import * as ui from './sfxUi';
import * as world from './sfxWorld';
import type { SfxDef } from './voices';

export const SFX: Readonly<Record<SfxId, SfxDef>> = {
  dash: world.dash, waterSkip: world.waterSkip, hit: impact.hit, clash: impact.clash,
  burst: impact.burst, land: world.land, splash: world.splash, recover: world.recover, extinguish: impact.extinguish,
  bell: world.bell, tideRise: world.tideRise, suddenDeath: world.suddenDeath, bonfireOut: impact.bonfireOut,
  itemSpawn: world.itemSpawn, pickup: world.pickup, explosion: impact.explosion, meteorWarn: world.meteorWarn,
  gust: world.gust, countdown: ui.countdown, go: ui.go, roundWin: ui.roundWin, roundLose: ui.roundLose, firework: impact.firework,
  lanternFloat: ui.lanternFloat, matchWin: ui.matchWin, matchLose: ui.matchLose, record: ui.record, uiMove: ui.uiMove, uiConfirm: ui.uiConfirm,
  uiCancel: ui.uiCancel, join: ui.join, ready: ui.ready, pause: ui.pause,
  emberPickup: sup.emberPickup, emberBig: sup.emberBig, emberWarn: sup.emberWarn, chargeLevelUp: sup.chargeLevelUp, superReady: sup.superReady,
  superWindup: sup.superWindup, superRelease: sup.superRelease, superCancel: sup.superCancel, snuff: sup.snuff, lowFlame: sup.lowFlame,
};

/** 効果音の最長秒の上限。bell と tideRise は 3 秒、meteorWarn は 2.2 秒 (流星の予告と同じ長さ)、ほかは 2 秒。 */
export function maxSecFor(id: SfxId): number {
  if (id === 'meteorWarn') return 2.2;
  return id === 'bell' || id === 'tideRise' ? 3 : 2;
}
