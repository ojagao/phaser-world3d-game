import { describe, expect, it, vi } from 'vitest';
import { createInputHub, safeGamepads } from './index';
import type { GamepadLike, InputSources } from '../contracts/input';
import { MENU_POINTER_EVENT } from '../contracts/ui';

type Handler = (e: unknown) => void;

function fakeSources() {
  const handlers = new Map<string, Set<Handler>>();
  let pads: (GamepadLike | null)[] = [];
  const sources: InputSources = {
    target: {
      addEventListener: ((type: string, h: Handler) => {
        const set = handlers.get(type) ?? new Set<Handler>();
        set.add(h); handlers.set(type, set);
      }) as unknown as InputSources['target']['addEventListener'],
      removeEventListener: ((type: string, h: Handler) => { handlers.get(type)?.delete(h); }) as unknown as InputSources['target']['removeEventListener'],
    },
    getGamepads: () => pads,
  };
  const fire = (type: string, e: Record<string, unknown> = {}) => {
    const prevented = { value: false };
    const ev = { preventDefault: () => { prevented.value = true; }, repeat: false, ...e };
    for (const h of [...(handlers.get(type) ?? [])]) h(ev);
    return prevented;
  };
  return {
    sources,
    down: (code: string, repeat = false, mods: Record<string, boolean | number> = {}) => fire('keydown', { code, repeat, ...mods }),
    up: (code: string, extra: Record<string, unknown> = {}) => fire('keyup', { code, ...extra }),
    blur: () => fire('blur'),
    fire,
    setPads: (p: (GamepadLike | null)[]) => { pads = p; },
    listenerCount: () => [...handlers.values()].reduce((n, s) => n + s.size, 0),
  };
}

const pad = (index: number, axes: number[] = [0, 0], pressed: number[] = [], extra: Partial<GamepadLike> = {}): GamepadLike => ({
  index, connected: true, axes,
  buttons: Array.from({ length: 17 }, (_, i) => ({ pressed: pressed.includes(i), value: pressed.includes(i) ? 1 : 0 })),
  ...extra,
});

const press = (device: string, button: string) => ({ device, button });

describe('keyboard modifiers', () => {
  it('Cmd (metaKey) 付きのキーは preventDefault せず、押下も held も作らない', () => {
    const f = fakeSources(); const hub = createInputHub(f.sources);
    const prevented = f.down('KeyR', false, { metaKey: true });
    expect(prevented.value).toBe(false);
    hub.update(0);
    expect(hub.drainPresses()).toEqual([]);
    expect(hub.read('kb2').dash).toBe(false);
  });
  it.each(['ctrlKey', 'altKey'])('%s を押したままでもゲームのキーは入力になり、preventDefault はしない', (mod) => {
    const f = fakeSources(); const hub = createInputHub(f.sources);
    const prevented = f.down('KeyQ', false, { [mod]: true });
    expect(prevented.value).toBe(false);
    hub.update(0);
    expect(hub.drainPresses()).toContainEqual(press('kb1', 'dash'));
    expect(hub.read('kb1').dash).toBe(true);
  });
  it('Ctrl 付きでもゲームに関係のないキーは無視する', () => {
    const f = fakeSources(); const hub = createInputHub(f.sources);
    f.down('KeyZ', false, { ctrlKey: true });
    hub.update(0);
    expect(hub.drainPresses()).toEqual([]);
  });
  it('Meta を 50ms 押して離しても held が残る', () => {
    const f = fakeSources(); const hub = createInputHub(f.sources);
    f.down('KeyW');
    f.down('MetaLeft', false, { metaKey: true, timeStamp: 1000 });
    f.up('MetaLeft', { timeStamp: 1050 });
    expect(hub.read('kb1').moveZ).toBe(-1);
  });
  it('Meta を 500ms 押して離すと全解除', () => {
    const f = fakeSources(); const hub = createInputHub(f.sources);
    f.down('KeyW');
    f.down('MetaLeft', false, { metaKey: true, timeStamp: 1000 });
    f.up('MetaLeft', { timeStamp: 1500 });
    expect(hub.read('kb1').moveZ).toBe(0);
  });
  it('held に残ったキーの非リピート keydown は新しい押下として emit する', () => {
    const f = fakeSources(); const hub = createInputHub(f.sources);
    f.down('KeyQ');
    hub.update(0); hub.drainPresses();
    f.down('KeyQ');
    hub.update(0);
    expect(hub.drainPresses()).toContainEqual(press('kb1', 'dash'));
  });
});

describe('keyboard', () => {
  it('keeps the four keyboard zones independent', () => {
    const f = fakeSources(); const hub = createInputHub(f.sources);
    f.down('KeyW'); f.down('KeyT'); f.down('KeyI'); f.down('ArrowUp');
    for (const d of ['kb1', 'kb2', 'kb3', 'kb4'] as const) expect(hub.read(d)).toEqual({ moveX: 0, moveZ: -1, dash: false, burst: false });
    f.up('KeyW');
    expect(hub.read('kb1').moveZ).toBe(0);
    expect(hub.read('kb2').moveZ).toBe(-1);
  });
  it('keeps diagonals at length 1', () => {
    const f = fakeSources(); const hub = createInputHub(f.sources);
    f.down('KeyH'); f.down('KeyG');
    const m = hub.read('kb2');
    expect(Math.hypot(m.moveX, m.moveZ)).toBeCloseTo(1, 10);
  });
  it('fires dash and burst for each device key and alias', () => {
    const f = fakeSources(); const hub = createInputHub(f.sources);
    const cases: [string, string, 'dash' | 'burst'][] = [
      ['KeyQ', 'kb1', 'dash'], ['KeyC', 'kb1', 'dash'], ['Space', 'kb1', 'dash'], ['KeyE', 'kb1', 'burst'], ['KeyV', 'kb1', 'burst'],
      ['KeyR', 'kb2', 'dash'], ['KeyY', 'kb2', 'burst'], ['KeyU', 'kb3', 'dash'], ['KeyO', 'kb3', 'burst'],
      ['Period', 'kb4', 'dash'], ['Numpad0', 'kb4', 'dash'], ['Slash', 'kb4', 'burst'], ['NumpadEnter', 'kb4', 'burst'],
    ];
    for (const [code, device, button] of cases) {
      f.down(code);
      expect(hub.read(device as 'kb1')[button], code).toBe(true);
      expect(hub.drainPresses(), code).toEqual([press(device, button)]);
      f.up(code);
      expect(hub.read(device as 'kb1')[button], code).toBe(false);
    }
  });
  it('emits Enter as kb1 confirm and Escape / KeyP as kb1 pause', () => {
    const f = fakeSources(); const hub = createInputHub(f.sources);
    f.down('Enter'); f.down('Escape'); f.down('KeyP');
    expect(hub.drainPresses()).toEqual([press('kb1', 'confirm'), press('kb1', 'pause'), press('kb1', 'pause')]);
  });
  it('ignores Shift entirely', () => {
    const f = fakeSources(); const hub = createInputHub(f.sources);
    const a = f.down('ShiftLeft'); const b = f.down('ShiftRight');
    hub.update(0);
    expect(hub.drainPresses()).toEqual([]);
    expect(a.value).toBe(false); expect(b.value).toBe(false);
    for (const d of ['kb1', 'kb2', 'kb3', 'kb4'] as const) expect(hub.read(d)).toEqual({ moveX: 0, moveZ: 0, dash: false, burst: false });
  });
  it('solo alias with actions routes arrows and J/K to the solo device', () => {
    const f = fakeSources(); const hub = createInputHub(f.sources);
    hub.setSoloKeyboard('kb1', true);
    f.down('ArrowLeft'); f.down('KeyJ'); f.down('KeyK');
    expect(hub.read('kb1')).toEqual({ moveX: -1, moveZ: 0, dash: true, burst: true });
    expect(hub.read('kb3').moveX).toBe(0);
    expect(hub.read('kb3').moveZ).toBe(0);
    expect(hub.read('kb4').moveX).toBe(0);
  });
  it('solo alias without actions leaves J/K as kb3 movement', () => {
    const f = fakeSources(); const hub = createInputHub(f.sources);
    hub.setSoloKeyboard('kb1', false);
    f.down('ArrowUp'); f.down('KeyJ');
    expect(hub.read('kb1').moveZ).toBe(-1);
    expect(hub.read('kb1').dash).toBe(false);
    expect(hub.read('kb3').moveX).toBe(-1);
  });
  it('setSoloKeyboard(null, ...) sends arrows back to kb4', () => {
    const f = fakeSources(); const hub = createInputHub(f.sources);
    hub.setSoloKeyboard('kb2', true);
    hub.setSoloKeyboard(null, true);
    f.down('ArrowRight'); f.down('KeyJ');
    expect(hub.read('kb4').moveX).toBe(1);
    expect(hub.read('kb3').moveX).toBe(-1);
    expect(hub.read('kb2')).toEqual({ moveX: 0, moveZ: 0, dash: false, burst: false });
  });
  it('blur releases everything', () => {
    const f = fakeSources(); const hub = createInputHub(f.sources);
    f.down('KeyW'); f.down('KeyQ');
    f.blur();
    expect(hub.read('kb1')).toEqual({ moveX: 0, moveZ: 0, dash: false, burst: false });
  });
  it('ignores event.repeat', () => {
    const f = fakeSources(); const hub = createInputHub(f.sources);
    f.down('KeyQ'); hub.drainPresses();
    f.down('KeyQ', true);
    expect(hub.drainPresses()).toEqual([]);
  });
  it('calls preventDefault only for game keys', () => {
    const f = fakeSources(); createInputHub(f.sources);
    expect(f.down('Space').value).toBe(true);
    expect(f.down('ArrowUp').value).toBe(true);
    expect(f.down('Slash').value).toBe(true);
    expect(f.down('KeyZ').value).toBe(false);
    expect(f.down('ShiftLeft').value).toBe(false);
    expect(f.down('F5').value).toBe(false);
  });
  it('preventDefault also applies to repeated keydown events', () => {
    const f = fakeSources(); createInputHub(f.sources);
    f.down('Space');
    expect(f.down('Space', true).value).toBe(true);
  });
});

describe('presses', () => {
  it('emits a press once and drains to empty the second time', () => {
    const f = fakeSources(); const hub = createInputHub(f.sources);
    f.down('KeyQ');
    expect(hub.drainPresses()).toEqual([press('kb1', 'dash')]);
    expect(hub.drainPresses()).toEqual([]);
  });
  it('keeps a key pressed and released within one frame', () => {
    const f = fakeSources(); const hub = createInputHub(f.sources);
    f.down('KeyE'); f.up('KeyE');
    hub.update(16);
    expect(hub.read('kb1').burst).toBe(false);
    expect(hub.drainPresses()).toEqual([press('kb1', 'burst')]);
  });
  it('emits a direction press once on keydown without a duplicate on the next update', () => {
    const f = fakeSources(); const hub = createInputHub(f.sources);
    f.down('KeyD');
    hub.update(0);
    expect(hub.drainPresses()).toEqual([press('kb1', 'right')]);
    hub.update(100);
    expect(hub.drainPresses()).toEqual([]);
  });
  it('repeats held keyboard directions at 0.25 s then 0.12 s', () => {
    const f = fakeSources(); const hub = createInputHub(f.sources);
    f.down('KeyS');
    const times: number[] = [];
    for (let t = 0; t <= 500; t += 10) {
      hub.update(t);
      if (hub.drainPresses().some((p) => p.button === 'down')) times.push(t);
    }
    expect(times).toEqual([0, 250, 370, 490]);
  });
  it('does not repeat after release', () => {
    const f = fakeSources(); const hub = createInputHub(f.sources);
    f.down('KeyS'); hub.update(0); hub.drainPresses();
    f.up('KeyS');
    hub.update(300);
    expect(hub.drainPresses()).toEqual([]);
  });
  it('reports keyboards as always connected', () => {
    const f = fakeSources(); const hub = createInputHub(f.sources);
    expect(hub.isConnected('kb3')).toBe(true);
    expect(hub.isConnected('pad0')).toBe(false);
  });
});

describe('gamepad', () => {
  it('reads the stick with the deadzone', () => {
    const f = fakeSources(); const hub = createInputHub(f.sources);
    f.setPads([pad(0, [0.2, 0])]); hub.update(0);
    expect(hub.read('pad0').moveX).toBe(0);
    f.setPads([pad(0, [0.26, 0])]); hub.update(16);
    const v = hub.read('pad0').moveX;
    expect(v).toBeGreaterThan(0); expect(v).toBeLessThan(0.05);
    f.setPads([pad(0, [1, 0])]); hub.update(32);
    expect(hub.read('pad0').moveX).toBe(1);
  });
  it('prefers the d-pad over the stick', () => {
    const f = fakeSources(); const hub = createInputHub(f.sources);
    f.setPads([pad(0, [-1, 0], [15])]); hub.update(0);
    expect(hub.read('pad0')).toEqual({ moveX: 1, moveZ: 0, dash: false, burst: false });
  });
  it('maps indices 0 to 3 to pad0 to pad3', () => {
    const f = fakeSources(); const hub = createInputHub(f.sources);
    f.setPads([null, pad(1, [0, 0], [0]), null, pad(3, [0, 0], [1])]); hub.update(0);
    expect(hub.read('pad1').dash).toBe(true);
    expect(hub.read('pad3').burst).toBe(true);
    expect(hub.read('pad0').dash).toBe(false);
    expect(hub.isConnected('pad1')).toBe(true);
    expect(hub.isConnected('pad2')).toBe(false);
  });
  it('emits button presses once at the moment of pressing, including pause', () => {
    const f = fakeSources(); const hub = createInputHub(f.sources);
    f.setPads([pad(0, [0, 0], [0, 9])]); hub.update(0);
    expect(hub.drainPresses()).toEqual([press('pad0', 'dash'), press('pad0', 'pause')]);
    hub.update(16);
    expect(hub.drainPresses()).toEqual([]);
    f.setPads([pad(0)]); hub.update(32);
    f.setPads([pad(0, [0, 0], [5])]); hub.update(48);
    expect(hub.drainPresses()).toEqual([press('pad0', 'dash')]);
  });
  it('emits a direction press when the stick crosses 0.6 and repeats while held', () => {
    const f = fakeSources(); const hub = createInputHub(f.sources);
    f.setPads([pad(0, [0.5, 0])]); hub.update(0);
    expect(hub.drainPresses()).toEqual([]);
    f.setPads([pad(0, [0.7, 0])]); hub.update(10);
    expect(hub.drainPresses()).toEqual([press('pad0', 'right')]);
    hub.update(200);
    expect(hub.drainPresses()).toEqual([]);
    hub.update(260);
    expect(hub.drainPresses()).toEqual([press('pad0', 'right')]);
    hub.update(380);
    expect(hub.drainPresses()).toEqual([press('pad0', 'right')]);
  });
  it('detects disconnection once and zeroes the input', () => {
    const f = fakeSources(); const hub = createInputHub(f.sources);
    f.setPads([pad(2, [1, 0], [0])]); hub.update(0); hub.drainPresses();
    expect(hub.drainLostDevices()).toEqual([]);
    f.setPads([null, null, null, null]); hub.update(16);
    expect(hub.drainLostDevices()).toEqual(['pad2']);
    expect(hub.drainLostDevices()).toEqual([]);
    expect(hub.isConnected('pad2')).toBe(false);
    expect(hub.read('pad2')).toEqual({ moveX: 0, moveZ: 0, dash: false, burst: false });
    f.setPads([{ ...pad(2), connected: false }]); hub.update(32);
    expect(hub.drainLostDevices()).toEqual([]);
  });
  it('treats connected:false as lost', () => {
    const f = fakeSources(); const hub = createInputHub(f.sources);
    f.setPads([pad(0)]); hub.update(0);
    f.setPads([{ ...pad(0), connected: false }]); hub.update(16);
    expect(hub.drainLostDevices()).toEqual(['pad0']);
  });
  it('does not crash on missing axes or buttons or extra pads', () => {
    const f = fakeSources(); const hub = createInputHub(f.sources);
    f.setPads([{ index: 0, connected: true, axes: [], buttons: [] }, { index: 7, connected: true, axes: [1, 1], buttons: [] }]);
    expect(() => hub.update(0)).not.toThrow();
    expect(hub.read('pad0')).toEqual({ moveX: 0, moveZ: 0, dash: false, burst: false });
  });
});

describe('rumble', () => {
  it('vibrates only when enabled and tolerates missing actuators', () => {
    const f = fakeSources(); const hub = createInputHub(f.sources);
    const play = vi.fn(() => Promise.resolve());
    f.setPads([pad(0, [0, 0], [], { vibrationActuator: { playEffect: play } }), pad(1)]);
    hub.update(0);
    hub.rumble('pad0', 0.5, 0.5, 100);
    expect(play).toHaveBeenCalledTimes(1);
    hub.setRumbleEnabled(false);
    hub.rumble('pad0', 0.5, 0.5, 100);
    expect(play).toHaveBeenCalledTimes(1);
    hub.setRumbleEnabled(true);
    expect(() => hub.rumble('pad1', 1, 1, 100)).not.toThrow();
    expect(() => hub.rumble('kb1', 1, 1, 100)).not.toThrow();
  });
});

describe('dispose', () => {
  it('removes all listeners and stops reacting', () => {
    const f = fakeSources(); const hub = createInputHub(f.sources);
    expect(f.listenerCount()).toBeGreaterThan(0);
    hub.dispose();
    expect(f.listenerCount()).toBe(0);
    f.down('KeyQ');
    expect(hub.drainPresses()).toEqual([]);
  });
});

describe('safeGamepads', () => {
  it('読み取りが例外を投げたら空の配列を返す', () => {
    expect(safeGamepads(() => { throw new DOMException('blocked', 'SecurityError'); })).toEqual([]);
  });
  it('正常なら配列にして返す', () => {
    expect(safeGamepads(() => [null, null])).toEqual([null, null]);
  });
});

describe('マウスのメニュー操作 (MENU_POINTER_EVENT)', () => {
  const fireMenu = (f: ReturnType<typeof fakeSources>, detail: unknown): void => { f.fire(MENU_POINTER_EVENT, { detail }); };

  it('ui が送った押下を、キーの押下と同じ列に混ぜて渡す', () => {
    const f = fakeSources(); const hub = createInputHub(f.sources);
    f.down('KeyQ');
    fireMenu(f, { device: 'kb1', button: 'down', pointer: true });
    fireMenu(f, { device: 'kb1', button: 'confirm', pointer: true });
    hub.update(0);
    expect(hub.drainPresses()).toEqual([press('kb1', 'dash'), { device: 'kb1', button: 'down', pointer: true }, { device: 'kb1', button: 'confirm', pointer: true }]);
  });

  it('形の合わない値や、メニューに無いボタンは捨てる', () => {
    const f = fakeSources(); const hub = createInputHub(f.sources);
    for (const bad of [null, 'x', { device: 'kb9', button: 'down', pointer: true }, { device: 'kb1', button: 'dash', pointer: true }, { device: 'kb1', button: 'down' }]) fireMenu(f, bad);
    hub.update(0);
    expect(hub.drainPresses()).toEqual([]);
  });

  it('dispose で購読を外す', () => {
    const f = fakeSources(); const hub = createInputHub(f.sources);
    hub.dispose();
    expect(f.listenerCount()).toBe(0);
  });
});
