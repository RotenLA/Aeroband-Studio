import { expect, test } from 'bun:test';
import { parseStringEvent } from '../src/lib/protocol/stringEvent';

test('V6 right hand pluck preserves string ID and velocity', () => {
  expect(parseStringEvent({ op: 17, cmd: 21, payload: Uint8Array.of(1, 24) })).toEqual({ kind: 'pluck', string: 1, velocity: 24 });
  expect(parseStringEvent({ op: 17, cmd: 21, payload: Uint8Array.of(6, 127) })).toEqual({ kind: 'pluck', string: 6, velocity: 127 });
});
test('V6 strum action is not interpreted as velocity', () => {
  for (const action of [0, 1, 2]) expect(parseStringEvent({ op: 17, cmd: 22, payload: Uint8Array.of(5, action) })).toEqual({ kind: 'strum', fret: 5, action });
});
test('invalid event length and unrelated frames cannot trigger strings', () => {
  for (const frame of [
    { op: 3, cmd: 21, payload: Uint8Array.of(1, 127) },
    { op: 17, cmd: 21, payload: Uint8Array.of(1) },
    { op: 17, cmd: 21, payload: Uint8Array.of(7, 127) },
    { op: 17, cmd: 22, payload: Uint8Array.of(5, 3) },
  ]) expect(parseStringEvent(frame)).toBeNull();
});