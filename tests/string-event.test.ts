import { expect, test } from 'bun:test';
import { parseStringEvent } from '../src/lib/protocol/stringEvent';

test('V6 right hand pluck maps zero-based firmware IDs to physical strings and preserves velocity', () => {
  expect(parseStringEvent({ op: 17, cmd: 21, payload: Uint8Array.of(0, 24) })).toEqual({ kind: 'pluck', string: 1, velocity: 24 });
  expect(parseStringEvent({ op: 17, cmd: 21, payload: Uint8Array.of(5, 127) })).toEqual({ kind: 'pluck', string: 6, velocity: 127 });
});
test('V6 strum action is not interpreted as velocity', () => {
  for (const action of [0, 1, 2]) expect(parseStringEvent({ op: 17, cmd: 22, payload: Uint8Array.of(5, action) })).toEqual({ kind: 'strum', fret: 5, action });
});
test('invalid event length and unrelated frames cannot trigger strings', () => {
  for (const frame of [
    { op: 3, cmd: 21, payload: Uint8Array.of(1, 127) },
    { op: 17, cmd: 21, payload: Uint8Array.of(1) },
    { op: 17, cmd: 21, payload: Uint8Array.of(6, 127) },
    { op: 17, cmd: 22, payload: Uint8Array.of(5, 3) },
  ]) expect(parseStringEvent(frame)).toBeNull();
});
test('every firmware string ID maps to its physical string exactly once', () => {
  for (let id = 0; id < 6; id++) expect(parseStringEvent({ op: 17, cmd: 21, payload: Uint8Array.of(id, 80) })).toEqual({ kind: 'pluck', string: id + 1, velocity: 80 });
});
