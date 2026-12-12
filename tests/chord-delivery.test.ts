import { test, expect } from 'bun:test';
import { chordSlotWrite } from '../src/lib/chords';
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

test('D then G at fret one deliver independent 15-byte frames, each followed by refresh after ACK', async () => {
  const { frames, transport } = guitar(0);
  const first = transport.batch(chordSlotWrite(0, {letter:1, acc:0, attr:0}));
  await new Promise(resolve => setTimeout(resolve, 1));
  expect(frames.map(f => f.cmd)).toEqual([0x80]);
  await first;
  await transport.batch(chordSlotWrite(0, {letter:4, acc:0, attr:0}));
  expect(frames.map(f => [f.source, f.target, f.op, f.cmd])).toEqual([
    [0x0b, 2, 3, 0x80], [0x0b, 2, 3, 0x84], [0x0b, 2, 3, 0x80], [0x0b, 2, 3, 0x84],
  ]);
  expect(Array.from(frames[0]?.payload ?? [])).toEqual([0, 1, 0, 2, 127, 5, 4, 2, 3, 2, 2, 6, 9, 127, 127]);
  expect(Array.from(frames[2]?.payload ?? [])).toEqual([0, 1, 0, 7, 127, 10, 9, 7, 8, 7, 7, 11, 2, 127, 127]);
  expect(frames.filter(f => f.cmd === 0x80).map(f => f.payload.length)).toEqual([15, 15]);
  await transport.close();
});

test('failed single-fret ACK stops the batch before refresh', async () => {
  const { frames, transport } = guitar(3);
  await expect(transport.batch(chordSlotWrite(0, {letter:0, acc:0, attr:0}))).rejects.toThrow();
  expect(frames.map(f => f.cmd)).toEqual([0x80]);
  await transport.close();
});