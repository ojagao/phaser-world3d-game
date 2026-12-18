import { describe, expect, it } from 'vitest';
import type { LobbyOptions } from '../../../app/flowTypes';
import { lobbyRows } from './lobbyRows';

const OPTIONS: LobbyOptions = { teamMode: 'ffa', botCount: 2, botLevel: 'normal', goal: 10, island: 'random' };
const input = (over: Partial<Parameters<typeof lobbyRows>[0]> = {}): Parameters<typeof lobbyRows>[0] => ({ options: OPTIONS, humans: 2, botSlots: 2, daily: false, ...over });

describe('lobbyRows', () => {
  it('チーム分けは 3 種を並べ、選ばれているものの添字を返す', () => {
    const rows = lobbyRows(input({ options: { ...OPTIONS, teamMode: 'pairs' } }));
    expect(rows[0]?.options).toEqual(['個人戦', '協力', '2対2']);
    expect(rows[0]?.selected).toBe(2);
    expect(rows[0]?.note).toBe('');
  });

  it('3 人以上は協力が使えない注意を、チーム分けの行に出す', () => {
    expect(lobbyRows(input({ humans: 3, botSlots: 1 }))[0]?.note).toBe('3人以上は個人戦か2対2');
    expect(lobbyRows(input({ humans: 2 }))[0]?.note).toBe('');
  });

  it('CPU の数は、変えられる範囲だけを選択肢にする (人数から決まる)', () => {
    const one = lobbyRows(input({ humans: 1, botSlots: 3 }))[1];
    expect(one?.options).toEqual(['1', '2', '3']);
    expect(one?.selected).toBe(2);
    const four = lobbyRows(input({ humans: 4, botSlots: 0 }))[1];
    expect(four?.options).toEqual(['0']);
    expect(four?.selected).toBe(0);
  });

  it('チーム戦の CPU の数は自動で、選択肢は実際の数だけ', () => {
    const row = lobbyRows(input({ options: { ...OPTIONS, teamMode: 'pairs' }, humans: 1, botSlots: 3 }))[1];
    expect(row?.options).toEqual(['3']);
    expect(row?.note).toBe('人数に合わせて自動');
  });

  it('強さ、目標点、島を並べる', () => {
    const rows = lobbyRows(input({ options: { ...OPTIONS, botLevel: 'hard', goal: 15, island: 'atoll' } }));
    expect(rows[2]?.options).toEqual(['よわい', 'ふつう', 'つよい']);
    expect(rows[2]?.selected).toBe(2);
    expect(rows[3]?.options).toEqual(['5点', '10点', '15点']);
    expect(rows[3]?.selected).toBe(2);
    expect(rows[4]?.options).toEqual(['おまかせ', 'ふたご山', 'みかづき', '環礁']);
    expect(rows[4]?.selected).toBe(3);
  });

  it('今日の島は、目標点の行がラウンド数になり、島とともに固定', () => {
    const rows = lobbyRows(input({ daily: true }));
    expect(rows[3]?.label).toBe('ラウンド');
    expect(rows[3]?.options).toHaveLength(1);
    expect(rows[3]?.options[0]).toContain('(固定)');
    expect(rows[4]?.options).toEqual(['(固定)']);
  });

  it('3 人以上は「協力」の選択肢だけが使えない (行ごとは使えない扱いにしない)', () => {
    const team = lobbyRows(input({ humans: 3, botSlots: 1 }))[0];
    expect(team?.disabled).toEqual([1]);
    expect(team?.options[1]).toBe('協力');
    expect(team?.enabled).toBe(true);
    expect(lobbyRows(input({ humans: 2 }))[0]?.disabled).toEqual([]);
  });

  it('マウスで選べる行: チーム戦の CPU の数と、今日の島の目標点・島は選べない', () => {
    expect(lobbyRows(input()).map((r) => r.enabled)).toEqual([true, true, true, true, true]);
    expect(lobbyRows(input({ options: { ...OPTIONS, teamMode: 'pairs' } })).map((r) => r.enabled)).toEqual([true, false, true, true, true]);
    expect(lobbyRows(input({ daily: true })).map((r) => r.enabled)).toEqual([true, true, true, false, false]);
  });
});
