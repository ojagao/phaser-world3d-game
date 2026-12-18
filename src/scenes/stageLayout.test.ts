import { describe, expect, it } from 'vitest';
import type { Screen } from '../app/flowTypes';
import { layoutOfScreen } from './stageLayout';

describe('layoutOfScreen', () => {
  it('タイトル、モード選択、設定、あそびかた、旅の地図は menu (島を右 5/12 へ)', () => {
    for (const s of ['title', 'modeSelect', 'settings', 'howto', 'journeyMap'] as const) expect(layoutOfScreen(s)).toBe('menu');
  });
  it('ロビーは lobby', () => {
    expect(layoutOfScreen('lobby')).toBe('lobby');
  });
  it('決着は verdict (勝者を右へ)、スコアと結果は table (表を避けて右へ)', () => {
    expect(layoutOfScreen('roundEnd')).toBe('verdict');
    for (const s of ['scoreboard', 'result'] as const) expect(layoutOfScreen(s)).toBe('table');
  });
  it('試合 (ラウンド開始、試合中) は match', () => {
    for (const s of ['roundIntro', 'playing'] as const) expect(layoutOfScreen(s)).toBe('match');
  });
  it('全画面が決まった layout を返す', () => {
    const all: readonly Screen[] = ['title', 'modeSelect', 'lobby', 'journeyMap', 'howto', 'settings', 'roundIntro', 'playing', 'roundEnd', 'scoreboard', 'result'];
    for (const s of all) expect(['match', 'menu', 'lobby', 'verdict', 'table']).toContain(layoutOfScreen(s));
  });
});
