import reference from './right-hand-reference.json';
import { test, expect } from 'bun:test';
import { buildPacket, defaultParams, paramList, parseRightHand, rightHandSet, RIGHT_HAND_GET } from '../src/lib/ag2Curve';
import { readGuitarSettings } from '../src/lib/protocol/guitarSettings';
import { ProtocolClient } from '../src/lib/protocol/client';
import { FrameDecoder, encodeFrame } from '../src/lib/protocol/frame';

test('right-hand GET target0 and SET use production commands with ACK', () => {
  expect(RIGHT_HAND_GET).toEqual({ op: 14, cmd: 28, payload: Uint8Array.of(0), read: true, flags: 64 });
  expect(rightHandSet(defaultParams())).toEqual({ op: 14, cmd: 27, flags: 64, payload: buildPacket(defaultParams()) });
});
test('new defaults and noise-mask use 0=off, 1=on', () => {
  const p = defaultParams();
  expect(paramList(p).slice(0, 3)).toEqual([0, 50, 0]);
  expect(paramList({ ...p, noiseMask: true })[2]).toBe(1);
});
test('all six Xmax values must be 50..180', () => {
  for (let i = 0; i < 6; i++) for (const xmax of [49, 50, 180, 181]) {
    const p = defaultParams(); p.strings[i]!.xmax = xmax;
    if (xmax === 49 || xmax === 181) expect(() => buildPacket(p)).toThrow();
    else expect(() => buildPacket(p)).not.toThrow();
  }
});
test('complete right-hand read round-trips curves, mode and untouched parameters', () => {
  const p = defaultParams(); p.midiDelay = 7; p.pluck = 66; p.noiseMask = true;
  p.strings.forEach((c, i) => { c.custom = true; c.xmax = 100 + i; c.y[1] = 70 + i; });
  p.reserved = Array.from({ length: 11 }, (_, i) => 1000 + i);
  expect(parseRightHand(buildPacket(p))).toEqual(p);
  expect(parseRightHand(buildPacket(p).slice(0, 102))).toEqual(p);
});
test('bare ACK, wrong target, short data and invalid values never replace a curve', () => {
  expect(parseRightHand(Uint8Array.of(0))).toBeNull();
  for (const [offset, value] of [[0, 1], [1, 99], [6, 2], [18, 2], [16, 49], [2, 31], [4, 101]]) {
    const b = buildPacket(defaultParams()); b[offset!] = value!;
    expect(parseRightHand(b)).toBeNull();
  }
  expect(parseRightHand(buildPacket(defaultParams()).slice(0, 101))).toBeNull();
});
test('connection reads right-hand parameters but never sends a SET', async () => {
  const p = defaultParams(); p.strings.forEach(c => { c.custom = true; });
  const sent: number[][] = [];
  const s = await readGuitarSettings(async c => { sent.push([c.op ?? 3, c.cmd]); return c.op === 14 ? buildPacket(p) : Uint8Array.of(0); }, () => {});
  expect(s.curve?.strings.every(c => c.custom)).toBe(true);
  expect(sent.filter(c => c[0] === 14)).toEqual([[14, 28]]);
});
test('failed read and inactive connection keep current values untouched', async () => {
  const s = await readGuitarSettings(async () => Uint8Array.of(0), () => {});
  expect(s.curve).toBeUndefined();
  let active = true;
  const stale = await readGuitarSettings(async c => { if (c.op === 14) { active = false; return buildPacket(defaultParams()); } return Uint8Array.of(0); }, () => {}, () => active);
  expect(stale.curve).toBeUndefined();
});
test('right-hand frame waits for matching ACK and rejects hardware errors', async () => {
  for (const status of [0, 3]) {
    let client: ProtocolClient;
    client = new ProtocolClient(async bytes => {
      const f = new FrameDecoder().push(bytes)[0]!;
      expect([f.source, f.target, f.flags, f.op, f.cmd, f.payload.length]).toEqual([11, 2, 64, 14, 27, 130]);
      client.receive(encodeFrame({ ...f, source: 2, target: 11, flags: 128, payload: Uint8Array.of(status) }));
    }, () => {}, 100);
    if (status) await expect(client.request(rightHandSet(defaultParams()))).rejects.toThrow();
    else expect(await client.request(rightHandSet(defaultParams()))).toEqual(Uint8Array.of(0));
  }
});

test('frame matches the official AG2_param2 Python tool byte for byte', () => {
  expect(Array.from(encodeFrame({ source: 11, target: 2, flags: 64, op: 14, cmd: 27, idx: 1, payload: buildPacket(defaultParams()) }))).toEqual(reference);
});
