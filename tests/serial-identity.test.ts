import { test, expect } from 'bun:test';
import { ProtocolClient } from '../src/lib/protocol/client';
import { FrameDecoder, encodeFrame, type Frame } from '../src/lib/protocol/frame';
import { readGuitarSettings, parseMusicMode, describeGetValue } from '../src/lib/protocol/guitarSettings';

test('USB CDC sends TEST_PC 0x0B to MCU 0x02 with flags 0x40', async () => {
  let sent: Frame | undefined;
  let client: ProtocolClient;
  client = new ProtocolClient(async bytes => {
    sent = new FrameDecoder().push(bytes)[0];
    if (!sent) throw new Error('invalid frame');
    client.receive(encodeFrame({ ...sent, source: 2, target: 0x0B, flags: 0x80, payload: new Uint8Array([105]) }));
  }, () => {}, 50);
  expect(Array.from(await client.request({ cmd: 0x91, read: true, payload: new Uint8Array() }))).toEqual([105]);
  expect(sent?.source).toBe(0x0B);
  expect(sent?.target).toBe(2);
  expect(sent?.flags).toBe(0x40);
});

test('APP-addressed ACK remains accepted for writes', async () => {
  let client: ProtocolClient;
  client = new ProtocolClient(async bytes => {
    const f = new FrameDecoder().push(bytes)[0];
    if (!f) throw new Error('invalid frame');
    client.receive(encodeFrame({ ...f, source: 2, target: 1, flags: 0x80, payload: new Uint8Array([0]) }));
  }, () => {}, 50);
  expect(Array.from(await client.request({ cmd: 0x90, payload: new Uint8Array([96, 0]) }))).toEqual([0]);
});

test('notifications, wrong target, wrong idx and invalid flags never resolve a GET', async () => {
  let client: ProtocolClient;
  client = new ProtocolClient(async bytes => {
    const f = new FrameDecoder().push(bytes)[0];
    if (!f) throw new Error('invalid frame');
    const reply = { ...f, source: 2, target: 0x0B, flags: 0x80, payload: new Uint8Array([105]) };
    for (const change of [{ flags: 0 }, { target: 7 }, { idx: f.idx + 1 }, { flags: 0xC0 }]) {
      client.receive(encodeFrame({ ...reply, ...change }));
    }
  }, () => {}, 15);
  await expect(client.request({ cmd: 0x91, read: true, payload: new Uint8Array() })).rejects.toThrow('超时');
});

test('USB connection reads complete tap zone and MIDI structures without sending any SET', async () => {
  const frames: Frame[] = [];
  let client: ProtocolClient;
  client = new ProtocolClient(async bytes => {
    const f = new FrameDecoder().push(bytes)[0];
    if (!f) throw new Error('invalid frame');
    frames.push(f);
    const value = f.cmd === 0xAA ? 1 : f.cmd === 0xAC ? 3 : f.cmd === 0x45 ? 67 : 0;
    client.receive(encodeFrame({ ...f, source: 2, target: 0x0B, flags: 0x80, payload: new Uint8Array([...f.payload, value]) }));
  }, () => {}, 50);
  const state = await readGuitarSettings(c => client.request(c), () => {});
  expect(state.zones[0]).toEqual({ mode: 1, sound: 3 });
  expect(state.midi.mpe).toBeUndefined();
  expect(frames).toHaveLength(18);
  expect(frames.at(-1)?.op).toBe(14); expect(frames.at(-1)?.cmd).toBe(28);
  expect(frames.every(f => f.source === 0x0B && f.flags === 0x40)).toBe(true);
  expect(frames.some(f => [0x90, 0xA9, 0xAB, 0xAF, 0x22].includes(f.cmd))).toBe(false);
});

test('single-byte manual mode zero is valid in the simulator response format', () => {
  expect(parseMusicMode([0])).toBe(0);
  expect(parseMusicMode([1])).toBe(1);
  expect(parseMusicMode([2])).toBe(2);
  expect(parseMusicMode([])).toBeNull();
  expect(parseMusicMode([0, 1])).toBeNull();
});

test('BPM diagnostics decode simulator u8 105 and workbook u16 LE 300, not zero ACK as BPM', () => {
  const c = { cmd: 0x91, read: true, payload: new Uint8Array() };
  expect(describeGetValue(c, new Uint8Array([105]))).toContain('BPM=105');
  expect(describeGetValue(c, new Uint8Array([44, 1]))).toContain('BPM=300');
  expect(describeGetValue(c, new Uint8Array([0]))).not.toContain('BPM=0');
});
 test('subdevice response source is accepted with exact sequence and host destination',async()=>{
 let client:ProtocolClient;
 client=new ProtocolClient(async bytes=>{const f=new FrameDecoder().push(bytes)[0];if(!f) throw new Error('frame');expect(f.source).toBe(0x0B);expect(f.target).toBe(0x0A);client.receive(encodeFrame({...f,source:10,target:11,flags:128,payload:new Uint8Array([105])}));},()=>{},30);
 expect(Array.from(await client.request({cmd:0x91,read:true,target:10,payload:new Uint8Array()}))).toEqual([105]);
 });

// Real USB reports may be addressed to 0x07 rather than the request host.
// They must reach onNotify without being mistaken for the pending GET reply.
test('TEST_PC keeps 11/03 string reports while awaiting an exact GET reply', async () => {
  const reports: Frame[] = [];
  let client: ProtocolClient;
  client = new ProtocolClient(async bytes => {
    const f = new FrameDecoder().push(bytes)[0];
    if (!f) throw new Error('invalid frame');
    expect(f.source).toBe(0x0B);
    client.receive(encodeFrame({ source: 2, target: 7, flags: 0x80, op: 0x11, cmd: 3, idx: f.idx, payload: new Uint8Array(55) }));
    client.receive(encodeFrame({ ...f, source: 2, target: 0x0B, flags: 0x80, payload: Uint8Array.of(105) }));
  }, () => {}, 50);
  client.onNotify = f => reports.push(f);
  expect(await client.request({ cmd: 0x91, read: true, payload: new Uint8Array() })).toEqual(Uint8Array.of(105));
  expect(reports.map(f => [f.op, f.cmd, f.target, f.payload.length])).toEqual([[0x11, 3, 7, 55]]);
});
