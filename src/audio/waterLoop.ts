// 水中のループ音: ハイパス 3kHz のノイズ + 上がるサインの繰り返し (gain 0.1)。
// splash で始め、recover / extinguish で止める (呼び出し側が startWater / stopWater)。
import type { Voice } from './voices';

/** 止め忘れても鳴り続けないための上限秒。 */
export const WATER_MAX_SEC = 10;
const WATER_GAIN = 0.1;
const BLIP_SEC = 0.5;
const BLIP_GAP_SEC = 0.6;

export function playWaterLoop(v: Voice): void {
  v.noise({ dur: WATER_MAX_SEC, gain: WATER_GAIN, attack: 0.1, release: 0.1, filter: { type: 'highpass', from: 3000, q: 0.7 } });
  for (let t = 0; t + BLIP_SEC <= WATER_MAX_SEC; t += BLIP_GAP_SEC) {
    v.tone({ start: t, type: 'sine', from: 600, to: 900, dur: BLIP_SEC, gain: WATER_GAIN * 0.5, attack: 0.05, release: 0.3, floor01: 0.2 });
  }
}
