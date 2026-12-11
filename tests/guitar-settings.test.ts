import { describe, expect, it } from 'vitest';
import { tapMidiTrigger } from '../src/lib/protocol/guitarControls';
import { guitarSettingsQueries, readGuitarSettings } from '../src/lib/protocol/guitarSettings';

describe('guitar home connection synchronization', () => {
  it('gate is 0 and switch is the second trigger, 1; rejects a third mode', () => {
    expect(Array.from(tapMidiTrigger(2, 0).payload)).toEqual([0, 2, 0]);
    expect(Array.from(tapMidiTrigger(2, 1).payload)).toEqual([0, 2, 1]);
    expect(() => tapMidiTrigger(2, 2)).toThrow();
  });
  it('reads all three zones and all six shared settings using GET only', () => {
    const q = guitarSettingsQueries();
    expect(q).toHaveLength(21);
    for (const zone of [0, 1, 2]) {
      expect(q.filter(x => x.zone === zone).map(x => [x.command.op, x.command.cmd, Array.from(x.command.payload)]))
        .toEqual([[3, 0xAA, [0, zone]], [3, 0xAC, [0, zone]], [0x12, 0x41, [0, zone]], [0x12, 0x43, [0, zone]], [0x12, 0x45, [0, zone]]]);
    }
    expect(q.filter(x => x.zone === undefined).map(x => [x.command.op, x.command.cmd, Array.from(x.command.payload)]))
      .toEqual([[3, 0xAE, [0]], [3, 0xC9, [0]], [3, 0xDF, [0]], [0x12, 0x33, [0]], [0x12, 0x35, [0]], [0x12, 0x39, [0]]]);
    expect(q.every(x => x.command.read)).toBe(true);
  });
  it('decodes device values including inverted enable bytes and clock', async () => {
    const values = new Map([[0xAA, 3], [0xAC, 9], [0x41, 1], [0x43, 1], [0x45, 64], [0xAE, 90], [0xC9, 0], [0xDF, 7], [0x33, 0], [0x35, 1], [0x39, 3]]);
    const state = await readGuitarSettings(async c => new Uint8Array([...c.payload, values.get(c.cmd) ?? 0]), () => {});
    expect(state.zones).toEqual(Array.from({ length: 3 }, () => ({ mode: 3, sound: 9, midiOn: false, trigger: 1, note: 64 })));
    expect(state.midi).toEqual({ local: false, channel: 7, mpe: true, bend: 24, clock: 3, clockOn: true });
    expect(state.velMax).toBe(90);
  });
  it('skips bare ACK silently, rejects wrong instance/zone, out-of-range and timeouts without losing valid fields', async () => {
    const errors: string[] = [];
    const state = await readGuitarSettings(async c => {
      if (c.cmd === 0xAA) return new Uint8Array([0]);
      if (c.cmd === 0xAC) return new Uint8Array([1, c.payload[1] ?? 0, 2]);
      if (c.cmd === 0x41) return new Uint8Array([0, 99, 0]);
      if (c.cmd === 0x43) return new Uint8Array([0, c.payload[1] ?? 0, 2]);
      if (c.cmd === 0xAE) throw new Error('timeout');
      return new Uint8Array([...c.payload, c.cmd === 0x45 ? 60 : 0]);
    }, message => errors.push(message));
    expect(state.zones).toEqual([{ note: 60 }, { note: 60 }, { note: 60 }]);
    expect(state.velMax).toBeUndefined();
    expect(state.midi.clockOn).toBe(false);
    expect(state.midi.clock).toBeUndefined();
    expect(errors).toHaveLength(10);
  });
  it('cancels a stale connection and reads fresh values on reconnect', async () => {
    let active = true;
    let count = 0;
    const stale = await readGuitarSettings(async c => { count++; active = false; return new Uint8Array([...c.payload, 1]); }, () => {}, () => active);
    expect(count).toBe(1); expect(stale.zones).toEqual([{}, {}, {}]);
    const fresh = await readGuitarSettings(async c => new Uint8Array([...c.payload, c.cmd === 0x45 ? 72 : 0]), () => {});
    expect(fresh.zones[0]?.note).toBe(72);
  });
  it('sends every GET as a request frame, flags 0x40', () => {
    expect(guitarSettingsQueries().every(x => x.command.flags === 0x40)).toBe(true);
  });
  it('stops reading after three unanswered queries instead of waiting on all 21', async () => {
    let count = 0; const errors: string[] = [];
    await readGuitarSettings(async () => { count++; throw new Error('timeout'); }, m => errors.push(m));
    expect(count).toBe(3);
    expect(errors.at(-1)).toContain('停止回读');
  });
});

import { parseToneRead } from '../src/lib/protocol/guitarSettings';
it('0x21 tone reply: ch0 + 5 ASCII bytes is the tone; a bare ACK is no value', () => {
  expect(parseToneRead([0, 0x47, 0x41, 0x30, 0x30, 0x30])).toBe('GA000');
  expect(parseToneRead([0])).toBeNull();
});
