import { test, expect } from 'bun:test';
import { SlotMirror } from '../src/lib/protocol/xmos';
import { buildTileScript } from '../src/lib/protocol/refresh';
import { LatestSnapshotQueue } from '../src/lib/latestSnapshotQueue';
import { ResourceSessionTransport } from '../src/lib/protocol/resource-session';
import { ProtocolClient } from '../src/lib/protocol/client';
import { FrameDecoder, encodeFrame, type Frame } from '../src/lib/protocol/frame';
import { EFFECT_PAGES } from '../src/config/effects';

function snapshot(ids: number[], enabled: boolean[], values = [80, 100]) {
  const mirror = new SlotMirror();
  const script = buildTileScript({tile:0, slotCount:5, algoIds:ids, enables:enabled,
    params:ids.flatMap((algoId, slot) => algoId ? [{slot, algoId, values}] : [])});
  script.forEach(command => mirror.apply(command));
  return {mirror, frames:mirror.flush(true)};
}
test('every chain edit sends all five 22-byte slots, including empty slots', () => {
  const {frames, mirror} = snapshot([10], [true]);
  expect(frames.map(frame => [frame.cmd, frame.payload.length])).toEqual(Array.from({length:5}, () => [0x22, 22]));
  expect(frames.map(frame => frame.payload[0])).toEqual([0,1,2,3,4]);
  expect(frames.map(frame => frame.payload[1])).toEqual([10,0,0,0,0]);
  expect(mirror.flush(true)).toHaveLength(5); // no diff suppression on full refresh
});
test('bypass stays with the physical slot after reordering models', () => {
  expect(snapshot([10,11], [false,true]).frames.map(frame => frame.payload[1])).toEqual([0,11,0,0,0]);
  expect(snapshot([11,10], [false,true]).frames.map(frame => frame.payload[1])).toEqual([0,10,0,0,0]);
});
test('a device own OFF byte survives the full snapshot independent of slot enable', () => {
  const page = EFFECT_PAGES.find(page => page.id === 'vox_ac30');
  if (!page) throw new Error('Class A 30 missing');
  const index = page.knobs.findIndex(knob => knob.map.kind === 'onoff');
  if (index < 0) throw new Error('Class A 30 switch missing');
  const values = page.knobs.map(knob => knob.initial);
  values[index] = 255;
  const {frames} = snapshot([page.algoId], [true], values);
  expect(frames[0]?.payload[1]).toBe(page.algoId);
  expect(frames[0]?.payload[2 + index]).toBe(255);
});
test('clear sends five empty algorithms, without SET TONE or gain writes', () => {
  expect(snapshot([], []).frames.map(frame => [frame.cmd, frame.payload[1]])).toEqual(Array.from({length:5}, () => [0x22,0]));
});
test('rapid edits coalesce to the latest complete snapshot', async () => {
  const sent: number[][] = [];
  const queue = new LatestSnapshotQueue<number[]>(async value => {sent.push(value);}, 5);
  await Promise.all([queue.submit([10,0,0,0,0]), queue.submit([11,0,0,0,0]), queue.submit([11,12,0,0,0])]);
  expect(sent).toEqual([[11,12,0,0,0]]);
});
test('an in-flight snapshot finishes before the latest queued edit, never interleaving', async () => {
  let release: (() => void) | undefined;
  const hold = new Promise<void>(resolve => {release = resolve;});
  const sent: number[] = [];
  const queue = new LatestSnapshotQueue<number>(async value => {sent.push(value); if(value === 1) await hold;}, 1);
  const first = queue.submit(1);
  await new Promise(resolve => setTimeout(resolve, 10));
  const second = queue.submit(2), third = queue.submit(3);
  await new Promise(resolve => setTimeout(resolve, 10));
  expect(sent).toEqual([1]);
  release?.();
  await Promise.all([first,second,third]);
  expect(sent).toEqual([1,3]);
});
test('disconnect cancels unsent snapshots without sending them', async () => {
  const sent: number[] = [];
  const queue = new LatestSnapshotQueue<number>(async value => {sent.push(value);}, 20);
  const result = queue.submit(1);
  queue.cancel();
  await expect(result).rejects.toThrow('串口已断开');
  expect(sent).toEqual([]);
});
test('STORE and other serial jobs wait until accepted complete snapshots finish', async () => {
  let release: (() => void) | undefined;
  const hold = new Promise<void>(resolve => {release = resolve;});
  const queue = new LatestSnapshotQueue<number>(async () => {await hold;}, 1);
  const edit = queue.submit(1);
  let ready = false;
  const wait = queue.settled().then(() => {ready = true;});
  await new Promise(resolve => setTimeout(resolve, 10));
  expect(ready).toBe(false);
  release?.();
  await Promise.all([edit, wait]);
  expect(ready).toBe(true);
});
test('a whole five-slot refresh awaits START, five 0x22 writes, END1 and END2', async () => {
  const sent: Frame[] = [];
  let client: ProtocolClient;
  client = new ProtocolClient(async bytes => {
    const frame = new FrameDecoder().push(bytes)[0];
    if (!frame) throw new Error('invalid test frame');
    sent.push(frame);
    client.receive(encodeFrame({...frame,source:2,target:11,flags:128,payload:new Uint8Array([0])}));
  }, () => {}, 50);
  const transport = new ResourceSessionTransport(client, () => {}, {afterStart:0,between:0,beforeEnd2:0,cooldown:0,retry:0});
  await transport.batch(snapshot([10,11], [true,false]).frames);
  expect(sent.map(frame => [frame.op, frame.cmd])).toEqual([[18,32],[3,34],[3,34],[3,34],[3,34],[3,34],[18,32],[18,32]]);
  expect(sent.filter(frame => frame.op === 18).map(frame => Array.from(frame.payload))).toEqual([[0,1,0,1],[0,3,0,1],[0,0,0,1]]);
});