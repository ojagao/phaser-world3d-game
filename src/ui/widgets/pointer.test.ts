import { describe, expect, it } from 'vitest';
import type { Button, DeviceId } from '../../app/flowTypes';
import { makeNavPointer } from './pointer';

function setup(device: DeviceId = 'kb1') {
  const sent: string[] = [];
  const nav = makeNavPointer({ prev: 'up', next: 'down', device: () => device, send: (d, b: Button) => { sent.push(`${d}:${b}`); } });
  return { nav, sent };
}

describe('makeNavPointer', () => {
  it('乗せると選択までの移動を流す。同じ項目に乗せ直しても何も流さない', () => {
    const { nav, sent } = setup();
    nav.sync(1);
    nav.hover(3);
    expect(sent).toEqual(['kb1:down', 'kb1:down']);
    nav.hover(3);
    expect(sent).toHaveLength(2);
    nav.hover(0);
    expect(sent.slice(2)).toEqual(['kb1:up', 'kb1:up', 'kb1:up']);
  });

  it('クリックは移動 + 決定。flow の選択を sync で受け直す', () => {
    const { nav, sent } = setup('pad1');
    nav.sync(2);
    nav.click(2);
    expect(sent).toEqual(['pad1:confirm']);
    nav.sync(0);
    expect(nav.current()).toBe(0);
    nav.click(1);
    expect(sent.slice(1)).toEqual(['pad1:down', 'pad1:confirm']);
  });
});
