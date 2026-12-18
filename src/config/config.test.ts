import { describe, expect, it } from 'vitest';
import { BOT_CHASE, BOT_INTENT, BOT_LEVELS, BOT_PRESSURE, BOT_STYLES, BOT_TARGETING, BOT_THINK_INTERVAL } from './bots';
import { DECALS } from './feel/decals';
import { ATMOSPHERE, FOG_NIGHT, LIGHTS, NIGHT, PLAYER_COLORS, PLAYER_LIGHT_COLORS } from './palette';
import { FLOW_TIMING } from './flow';
import { CAMERA, FOV_KICK, SHAKE } from './feel/camera';
import { FEEL, HITSTOP } from './feel/impact';
import { PARTICLES } from './feel/particles';
import { JOURNEY_LIVES, JOURNEY_NIGHTS } from './journey';
import { CONTROL_LABELS, KEYBOARD_MAP, MENU_ALIASES, MENU_PRESS_THRESHOLD, PREVENT_DEFAULT_CODES, SOLO_ALIASES } from './controls';
import { BURST, DASH, FLAME, GHOST, INPUT, ITEM, METEOR, MOVE, SUPER, TIDE, WATER, WHIM } from './tuning';
import { ARENA_LIMIT, DEPTH, GRID, ISLAND_SIZE, QUALITY, SIM_DT, TERRAIN_HEIGHT, VIEW_H, VIEW_W, WORLD_H, WORLD_W } from './world';
import { NAMES, UI_TEXT } from './text';

describe('world.ts (B-0、C-2)', () => {
  it('寸法', () => {
    expect([ISLAND_SIZE, GRID, TERRAIN_HEIGHT, ARENA_LIMIT]).toEqual([48, 97, 9, 26]);
    expect(SIM_DT).toBeCloseTo(1 / 60, 12);
    expect([VIEW_W, VIEW_H, WORLD_W, WORLD_H]).toEqual([1280, 720, 1332, 750]);
  });
  it('画質: 倍率と glow 解像度', () => {
    expect([QUALITY.high.renderScale, QUALITY.mid.renderScale, QUALITY.low.renderScale]).toEqual([1.5, 1.0, 0.75]);
    expect([QUALITY.high.glowResolution, QUALITY.mid.glowResolution, QUALITY.low.glowResolution]).toEqual([0.17, 0.25, 0.25]);
    expect(QUALITY.low.shadowMap).toBe(0);
    expect(QUALITY.low.fireflies).toBe(false);
  });
  it('DEPTH の順序', () => {
    const v = Object.values(DEPTH);
    expect([...v].sort((a, b) => a - b)).toEqual(v);
  });
});

describe('tuning.ts (B-1〜B-4)', () => {
  it('主要な値', () => {
    expect(MOVE.maxSpeed).toBe(7);
    expect(DASH.speed * DASH.duration).toBeCloseTo(3.52, 2);
    expect(BURST.flameDamage).toBe(8);
    expect(SUPER.windupVuln).toBe(1.3);
    expect(FLAME.min).toBe(0);
    expect(WATER.drownMax).toBe(1.6);
    expect(TIDE.levels).toHaveLength(6);
    expect(TIDE.suddenRate * TERRAIN_HEIGHT).toBeCloseTo(0.27, 10);
    expect(GHOST.GUST_STUN).toBe(0.18);
    expect(GHOST.GUST_IMMUNITY).toBe(1.5);
    expect(GHOST.BOT_GUST_INTERVAL_JOURNEY).toBe(4);
    expect(ITEM.firstAt).toBe(3);
    expect(METEOR.warn).toBe(2.2);
  });
  it('吹き飛びの目安: 火力0の倍率は 2.2', () => {
    expect(1 + (1 - FLAME.min / 100) * FLAME.knockbackScale).toBeCloseTo(2.2, 2);
  });
});

describe('palette / feel / flow', () => {
  it('プレイヤー色とライト色', () => {
    expect(PLAYER_COLORS).toEqual([0xff5533, 0x3fa9ff, 0x7ddc3a, 0xffc824]);
    expect(PLAYER_LIGHT_COLORS).toHaveLength(4);
    // 朱 (ff,55,33) 70% : ffd9a0 30% の混色
    expect(PLAYER_LIGHT_COLORS[0]).toBe(0xff7d54);
  });
  it('フォグの空の色の一貫性 (フォグ = 地平線)', () => {
    expect(NIGHT.fog).toBe(NIGHT.skyHorizon);
    expect(FOG_NIGHT.fog).toBe(0x1c2438);
    expect(ATMOSPHERE.normal).toEqual({ nearMin: 45, nearOffset: 12, range: 80 });
    expect(ATMOSPHERE.fog).toEqual({ nearOffset: -10, range: 38 });
    expect(LIGHTS.lantern.count).toBe(24);
  });
  it('カメラ設定', () => {
    expect(CAMERA.play.minDistance).toBe(20);
    expect(CAMERA.play.maxDistance).toBe(64);
    expect(CAMERA.play.marginOut).toBeGreaterThan(CAMERA.play.marginIn);
    expect(CAMERA.play.marginTopOut).toBeGreaterThan(CAMERA.play.marginTopIn);
    expect(CAMERA.play.marginTopOut).toBeLessThan(CAMERA.play.marginOut);
    expect(SHAKE.decayPerSec).toBe(1.6);
    expect(FOV_KICK.maxKickDeg).toBe(4);
  });
  it('ヒットストップ', () => {
    expect(HITSTOP.maxMs).toBe(150);
    expect(FEEL.clash.hitstopMs).toBe(110);
    expect(FEEL.lastKo.slowScale).toBe(0.3);
  });
  it('エミッタは14本 (吹き消しの煙を足した)', () => {
    expect(Object.keys(PARTICLES)).toHaveLength(14);
  });
  it('FLOW_TIMING', () => {
    expect(FLOW_TIMING.introSweep).toBe(2.6);
    expect(FLOW_TIMING.fastIntroTotal).toBe(0.5);
    expect(FLOW_TIMING.spectateSpeed).toBe(3);
  });
});

describe('controls / bots / journey / names', () => {
  it('キーはデバイス間で重複しない (別名のソロ矢印は kb4 と共通)', () => {
    const seen = new Map<string, string>();
    for (const [dev, layout] of Object.entries(KEYBOARD_MAP)) {
      for (const code of Object.values(layout).flat()) {
        expect(seen.has(code), `${code} が ${seen.get(code)} と ${dev} で重複`).toBe(false);
        seen.set(code, dev);
      }
    }
    expect(SOLO_ALIASES.dash).toEqual(['KeyJ']);
  });
  it('Shift は使わない。ゲームのキーは preventDefault', () => {
    expect(PREVENT_DEFAULT_CODES.some((c) => c.startsWith('Shift'))).toBe(false);
    for (const c of ['Space', 'ArrowUp', 'Slash', 'KeyQ']) expect(PREVENT_DEFAULT_CODES).toContain(c);
  });
  it('bot の強さ', () => {
    expect(BOT_LEVELS.easy.preemptRate).toBe(0);
    expect(BOT_LEVELS.hard.evadeRate).toBe(0.86);
    expect(BOT_LEVELS.normal.evadeRate).toBeLessThan(BOT_LEVELS.hard.evadeRate);
    expect(BOT_LEVELS.hard.reactionMs).toBeLessThan(BOT_LEVELS.easy.reactionMs);
    expect(Object.keys(BOT_STYLES)).toHaveLength(3);
    expect(BOT_THINK_INTERVAL).toBe(0.1);
  });
  it('ひとり旅は6夜、勝ち順位は 2,2,1,1,1,1', () => {
    expect(JOURNEY_NIGHTS.map((n) => n.winRank)).toEqual([2, 2, 1, 1, 1, 1]);
    expect(JOURNEY_NIGHTS.map((n) => n.tideInterval)).toEqual([16, 16, 16, 13, 13, 13]);
    expect(JOURNEY_NIGHTS.every((n) => n.bots.length === 3)).toBe(true);
    expect(JOURNEY_LIVES).toBe(3);
  });
  it('日本語名', () => {
    expect(NAMES.island.twin).toBe('ふたご山');
    expect(NAMES.whim.fog).toBe('濃霧');
    expect(NAMES.award.ghost).toBe('道連れ上手');
  });
});

describe('メニュー別名と追加設定', () => {
  it('MENU_ALIASES は KEYBOARD_MAP と重ならず、互いにも重ならない', () => {
    const mapCodes = new Set(Object.values(KEYBOARD_MAP).flatMap((l) => [...l.up, ...l.down, ...l.left, ...l.right, ...l.dash, ...l.burst]));
    const all = [...MENU_ALIASES.confirm, ...MENU_ALIASES.pause];
    for (const c of all) expect(mapCodes.has(c)).toBe(false);
    expect(new Set(all).size).toBe(all.length);
  });
  it('MENU_ALIASES のキーは confirm と pause だけ', () => {
    expect(Object.keys(MENU_ALIASES).sort()).toEqual(['confirm', 'pause']);
  });
  it('数値の確認', () => {
    expect(MENU_PRESS_THRESHOLD).toBe(0.6);
    expect(INPUT.bufferSec).toBe(0.12);
    expect(WHIM.noneRate + WHIM.fogRate + WHIM.meteorRate).toBeCloseTo(1);
    expect(LIGHTS.lantern.maxMeshes).toBe(72);
    expect(BOT_INTENT.preempt.range).toBe(4.8);
    expect(Object.keys(UI_TEXT.scoreboard.reasons)).toHaveLength(4);
  });
});

describe('ラウンド2 B1: 他バッチが参照するキーと文言', () => {
  it('設定キー', () => {
    expect(LIGHTS.player.intensityBase).toBe(0.8);
    expect(LIGHTS.player.ghostIntensity).toBe(0.5);
    expect(FLOW_TIMING.pressGapSec).toBe(0.4);
    expect(BOT_CHASE).toMatchObject({ min: 3.4, max: 6.5, awaySpeed: 3, landAhead: 3.6 });
    expect(BOT_PRESSURE.duelThresholdMul).toBe(0.5);
    expect(BOT_TARGETING).toMatchObject({ idleSec: 5, idleBonusPerSec: 0.3, idleBonusMax: 1.6 });
  });

  it('爆ぜは押した瞬間に出る短い爆ぜだけ (溜めの値を持たない)', () => {
    expect(BURST).toMatchObject({ startup: 0.08, radius: 2.6, knockback: 8.5, lift: 3, flameDamage: 8, hitstun: 0.22, recovery: 0.22, cooldown: 0.7 });
    expect(Object.keys(BURST)).not.toEqual(expect.arrayContaining(['tapMax', 'chargeSpan', 'autoFire', 'CHARGE_VULN', 'hopLift']));
  });

  it('文言: ロビーは折り返しなしの 4 行で、区切りに / を使わない', () => {
    const lines = UI_TEXT.lobby.empty.split('\n');
    expect(lines).toEqual(['参加: ダッシュを押す', 'キーボード Q・R・U', 'または . (ピリオド)', 'パッド A']);
    expect(UI_TEXT.lobby.empty).not.toContain('/');
    expect(UI_TEXT.lobby.joined).toBe('準備はダッシュ・取消は爆ぜ');
    expect(UI_TEXT.lobby.arrowsOff).toBe('矢印は使えません');
    expect(UI_TEXT.lobby).toMatchObject({ back: 'Esc (パッドは B) で戻る', dailyHeader: '今日の島', dailyFixed: '(固定)', dailyRounds: 'ラウンド' });
  });

  it('文言: メニュー・地図・あそびかた・結果・ポーズ', () => {
    expect(UI_TEXT.modeSelect.header).toBe('モードを えらぶ');
    expect(UI_TEXT.modeSelect.hint.endsWith(' ・ Esc (パッドは B) で戻る')).toBe(true);
    expect(UI_TEXT.journeyMap.hint.endsWith(' ・ Esc (パッドは B) で戻る')).toBe(true);
    expect(UI_TEXT.journeyMap.starRule).toBe('星: 勝つ ・ KO 2回以上 ・ 水に入らない');
    expect(UI_TEXT.howto.soloRow).toBe('ひとり   移動 矢印   ダッシュ J   爆ぜ K');
    expect(UI_TEXT.howto.menuRow).toContain('決定 Enter');
    expect(UI_TEXT.howto.pauseRow).toContain('Esc / P');
    expect(UI_TEXT.howto.diagramLabels.push).toEqual(['体当たり', '海へ落とす']);
    expect(CONTROL_LABELS.kb4).toMatchObject({ dash: '. (ピリオド)', burst: '/ (スラッシュ)' });
    expect(UI_TEXT.scoreboard.round(3)).toBe('第3夜');
    expect(UI_TEXT.scoreboard.toGoalFor('1P', 4)).toBe('1P あと 4 点で勝ち');
    expect(UI_TEXT.scoreboard.toGoal(4)).toBe('あと 4 点');
    expect(UI_TEXT.result.newBestWith(12)).toBe('ベスト更新! 12 点');
    expect(UI_TEXT.result.newBest).toBe('ベスト更新!');
    expect(UI_TEXT.result.contrib(2, 1)).toBe('KO 2 ・ 道連れ 1');
    expect(UI_TEXT.pause.confirmLeave).toBe('もう一度押すと試合を終了');
    expect(UI_TEXT.pause.padLostHint).toBe('つなぎ直すか、別のパッドの A で復帰');
  });
});
