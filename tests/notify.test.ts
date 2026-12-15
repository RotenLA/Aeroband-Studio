import { describe, expect, it } from 'bun:test';
import { ProtocolClient } from '@/lib/protocol/client';
import { encodeFrame, type Frame } from '@/lib/protocol/frame';

describe('device notifications', () => {
  it('forwards device-initiated BPM reports (flags 0x00) to onNotify', () => {
    const client = new ProtocolClient(async () => {}, () => {});
    const got: Frame[] = [];
    client.onNotify = f => got.push(f);
    client.receive(encodeFrame({ source: 2, target: 0x0B, flags: 0x00, op: 3, cmd: 0x92, idx: 7, payload: new Uint8Array([105, 0]) }));
    expect(got).toHaveLength(1);
    expect(got[0]?.cmd).toBe(0x92);
  });
  it('offers unmatched replies (flags 0x80) without applying them', () => {
    const client = new ProtocolClient(async () => {}, () => {});
    const got: Frame[] = [];
    client.onNotify = f => got.push(f);
    client.receive(encodeFrame({ source: 2, target: 0x0B, flags: 0x80, op: 3, cmd: 0x91, idx: 1, payload: new Uint8Array([0]) }));
    expect(got).toHaveLength(1);
  });
});

import { acknowledgedPatch as ackPatch } from '@/lib/protocol/notifications';
it('acknowledged string sensitivity and mute writes update shared settings', () => {
  expect(ackPatch({ cmd: 0xD8, payload: new Uint8Array([2]) })).toEqual({ sensitivity: 2 });
  expect(ackPatch({ cmd: 0xDB, payload: new Uint8Array([0]) })).toEqual({ muteEnabled: false });
  expect(ackPatch({ cmd: 0xDB, payload: new Uint8Array([1]) })).toEqual({ muteEnabled: true });
  expect(ackPatch({ cmd: 0xD8, payload: new Uint8Array([3]) })).toBeNull();
});
