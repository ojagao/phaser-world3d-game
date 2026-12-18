// 灯気を失ったときに落ちる火種 (改訂9 1-3「失う」)。落とした火種は EMBER.dropTtl 秒で消える。
import { EMBER } from '../../config/tuning';
import { heightAt } from '../heightfield';
import type { EmberState, PlayerState, RoundState } from '../types';
import type { Emit } from './internal';

function dropAt(state: RoundState, from: PlayerState, x: number, z: number, value: number, emit: Emit): RoundState {
  const groundY = heightAt(state.island, x, z);
  const ember: EmberState = { id: state.nextEntityId, x, z, groundY, value, big: false, age: 0, ttl: EMBER.dropTtl };
  emit({ type: 'emberDrop', from: from.id, id: ember.id, x, y: groundY, z, value });
  return { ...state, embers: [...state.embers, ember], nextEntityId: state.nextEntityId + 1 };
}

/** 被弾で失った分を、被弾者の足元に 1 個。 */
export function dropAtFeet(state: RoundState, victim: PlayerState, value: number, emit: Emit): RoundState {
  return value > 0 ? dropAt(state, victim, victim.x, victim.z, value, emit) : state;
}

/** 整数を n 個に分ける (合計は変わらない。端数は先頭から 1 ずつ)。 */
export function splitValue(total: number, n: number): readonly number[] {
  const base = Math.floor(total / n);
  const extra = total - base * n;
  return Array.from({ length: n }, (_, i) => base + (i < extra ? 1 : 0));
}

/** 消灯で全部を落とす (最大 EMBER.dropMaxPieces 個)。水中で消えたときは最後にいた陸地の点へ。 */
export function dropAllOnDeath(state: RoundState, dead: PlayerState, emit: Emit): RoundState {
  const total = Math.floor(dead.charge);
  if (total <= 0) return state;
  const n = Math.min(EMBER.dropMaxPieces, Math.max(1, Math.ceil(total / EMBER.smallValue)));
  const cx = dead.inWater ? dead.lastLandX : dead.x;
  const cz = dead.inWater ? dead.lastLandZ : dead.z;
  return splitValue(total, n).reduce((s, value, i) => {
    const a = (i / n) * Math.PI * 2;
    const r = n === 1 ? 0 : EMBER.dropScatter;
    return dropAt(s, dead, cx + Math.cos(a) * r, cz + Math.sin(a) * r, value, emit);
  }, state);
}
