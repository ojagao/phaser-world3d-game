// CPU のヒトダマ (A-12): マッチの首位の生存者を追う。首位が生存していなければ水際に最も近い生存者を追う。
// 相手が水際にいて、こちらが陸側にいるときに突風 (A / B の押下) を出す。
import { BOT_THINK_INTERVAL } from '../config/bots';
import type { BotContext } from '../contracts/bots';
import type { PlayerInput, PlayerState, RoundState, Vec2 } from '../sim/types';
import type { BotMemory, EdgeInfo, RngBox } from './memory';
import { edgeOf, enemiesOf, probe } from './perception';
import type { Sampler } from './perception';
import { inputOf, moveToward, NEUTRAL, press, unitOf } from './steering';

const GHOST_PROBE = [3] as const;
/** 陸側に付く距離と、突風を出す距離。突風の半径 (3.0) の内側。 */
const BEHIND = 1.8;
const GUST_RANGE = 2.6;
const EDGE_MIN = 0.3;
const PUSH_DOT_MIN = 0.3;

interface Pick { readonly target: PlayerState; readonly edge: EdgeInfo }

function edgeAt(s: Sampler, state: RoundState, p: PlayerState): EdgeInfo {
  return edgeOf(probe(s, p.x, p.z, GHOST_PROBE, undefined, false), state.tide.level);
}

function pickTarget(state: RoundState, me: PlayerState, s: Sampler): Pick | null {
  const enemies = enemiesOf(state, me);
  if (enemies.length === 0) return null;
  const leaders = enemies.filter((e) => state.config.leaderIds.includes(e.id));
  const pool = leaders.length > 0 ? leaders : enemies;
  const scored = pool.map((e) => ({ target: e, edge: edgeAt(s, state, e), d: Math.hypot(e.x - me.x, e.z - me.z) }));
  const best = leaders.length > 0
    ? scored.sort((a, b) => a.d - b.d || a.target.id - b.target.id)[0]
    : scored.sort((a, b) => b.edge.proximity - a.edge.proximity || a.d - b.d || a.target.id - b.target.id)[0];
  return best === undefined ? null : { target: best.target, edge: best.edge };
}

/** 標的から常に BEHIND だけ離れた点。崖に近いときは陸側、それ以外は自分側 (重なって方向が出ないときは id で決めた向き)。 */
export function landSide(me: PlayerState, target: PlayerState, edge: EdgeInfo): Vec2 {
  if (edge.proximity >= EDGE_MIN && Math.hypot(edge.dirX, edge.dirZ) > 1e-6) {
    return { x: target.x - edge.dirX * BEHIND, z: target.z - edge.dirZ * BEHIND };
  }
  const dx = me.x - target.x;
  const dz = me.z - target.z;
  const len = Math.hypot(dx, dz);
  if (len > 0.05) return { x: target.x + (dx / len) * BEHIND, z: target.z + (dz / len) * BEHIND };
  const angle = me.id * (Math.PI / 2);
  return { x: target.x + Math.cos(angle) * BEHIND, z: target.z + Math.sin(angle) * BEHIND };
}

function gustWanted(me: PlayerState, target: PlayerState, edge: EdgeInfo): boolean {
  if (me.ghost === null || me.ghost.gustCd > 0 || target.gustImmune > 0 || edge.proximity < EDGE_MIN) return false;
  const d = Math.hypot(target.x - me.x, target.z - me.z);
  if (d > GUST_RANGE) return false;
  const u = unitOf(target.x - me.x, target.z - me.z);
  return u.x * edge.dirX + u.z * edge.dirZ >= PUSH_DOT_MIN;
}

/** 消灯後の bot の1ステップ。標的と水際の推定は思考の間隔ごとに更新する。 */
export function decideGhost(
  m: BotMemory, state: RoundState, me: PlayerState, dt: number, _ctx: BotContext, box: RngBox, s: Sampler,
): { readonly input: PlayerInput; readonly memory: BotMemory } {
  let next: BotMemory = { ...m, thinkIn: m.thinkIn - dt };
  if (next.thinkIn <= 0) {
    const pick = pickTarget(state, me, s);
    next = { ...next, thinkIn: next.thinkIn + BOT_THINK_INTERVAL, targetId: pick?.target.id ?? null, targetEdge: pick?.edge ?? next.targetEdge };
  }
  const target = next.targetId === null ? null : state.players.find((p) => p.id === next.targetId && p.alive) ?? null;
  const memory = { ...next, rng: box.state };
  if (target === null) return { input: NEUTRAL, memory };
  const move = moveToward(me, landSide(me, target, next.targetEdge), 0.3);
  const gust = gustWanted(me, target, next.targetEdge);
  return { input: inputOf(move, press(me.prevDash, gust), false), memory };
}
