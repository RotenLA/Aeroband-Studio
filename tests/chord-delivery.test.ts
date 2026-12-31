import { test, expect } from 'bun:test';
import { chordSlotWrite, chordModeSet, CHORD_MODE_GET, CHORD_RULES_GET } from '../src/lib/chords';
import { ProtocolClient } from '../src/lib/protocol/client';
import { FrameDecoder, encodeFrame, type Frame } from '../src/lib/protocol/frame';
import { ResourceSessionTransport } from '../src/lib/protocol/resource-session';

function guitar(ack: number) {
  const frames: Frame[] = [];
  let client: ProtocolClient;
  client = new ProtocolClient(async bytes => {
    const frame = new FrameDecoder().push(bytes)[0];
    if (!frame) throw new Error('invalid test frame');
    frames.push(frame);
    // The first write remains pending until the device ACK arrives.
    await new Promise(resolve => setTimeout(resolve, 5));
    client.receive(encodeFrame({ ...frame, source: 2, target: 0x0b, flags: 0x80, payload: new Uint8Array([ack]) }));
  }, () => {}, 100);
  return { frames, transport: new ResourceSessionTransport(client) };
}

test('D then G at fret one deliver 184-byte full-table frames, each followed by refresh after ACK', async () => {
  const { frames, transport } = guitar(0);
  const first = transport.batch(chordSlotWrite(0, {letter:1, acc:0, attr:0}));
  await new Promise(resolve => setTimeout(resolve, 1));
  expect(frames.map(f => f.cmd)).toEqual([0x80]);
  await first;
  await transport.batch(chordSlotWrite(0, {letter:4, acc:0, attr:0}));
  expect(frames.map(f => [f.source, f.target, f.op, f.cmd])).toEqual([
    [0x0B, 2, 3, 0x80], [0x0B, 2, 3, 0x84], [0x0B, 2, 3, 0x80], [0x0B, 2, 3, 0x84],
  ]);
  expect(Array.from(frames[0]?.payload.slice(0,15) ?? [])).toEqual([0, 14, 0, 0, 66, 62, 57, 54, 50, 127, 2, 6, 9, 127, 127]);
  expect(Array.from(frames[2]?.payload.slice(0,15) ?? [])).toEqual([0, 14, 0, 0, 71, 67, 62, 59, 55, 127, 7, 11, 2, 127, 127]);
  expect(frames.filter(f => f.cmd === 0x80).map(f => f.payload.length)).toEqual([184, 184]);
  await transport.close();
});

test('failed single-fret ACK stops the batch before refresh', async () => {
  const { frames, transport } = guitar(3);
  await expect(transport.batch(chordSlotWrite(0, {letter:0, acc:0, attr:0}))).rejects.toThrow();
  expect(frames.map(f => f.cmd)).toEqual([0x80]);
  await transport.close();
});
test('mode switch sends SET then GET mode then all fourteen explicit slot IDs', async () => {
  const {frames,transport}=guitar(0);
  await transport.batch([chordModeSet(1),CHORD_MODE_GET,CHORD_RULES_GET]);
  expect(frames.map(f=>f.cmd)).toEqual([0x82,0x83,0x81]);
  expect(Array.from(frames[2]?.payload ?? [])).toEqual([0,14,0,1,2,3,4,5,6,7,8,9,10,11,12,13]);
  await transport.close();
});
