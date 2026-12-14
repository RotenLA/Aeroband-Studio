import { expect, test } from 'bun:test';
import { parseFretMap, heldChordSlots } from '@/lib/protocol/fretMap';
import { ProtocolClient } from '@/lib/protocol/client';
import { crc8, encodeFrame } from '@/lib/protocol/frame';
import { DrumEngine } from '@/lib/drumEngine';

function report(string: number, fret: number) {
  const payload = new Uint8Array(55);
  payload[(string - 1) * 9 + Math.floor((fret - 1) / 2)] = 15 << ((fret - 1) % 2 * 4);
  return { op: 17, cmd: 3, payload };
}
for (const [string, fret, checksum] of [[1,1,0xDD],[1,12,0xA0],[6,1,0x56],[6,12,0x09]]) {
  test(`owner capture string ${string} fret ${fret} checksum and physical position`, () => {
    const frame = report(string!, fret!);
    expect(crc8(frame.payload)).toBe(checksum!);
    const map = parseFretMap(frame)!;
    expect(map.strings.flat().filter(x => x > 0)).toHaveLength(1);
    expect(map.strings[string! - 1]?.[fret! - 1]).toBe(15);
  });
}
test('release snapshots clear the held state, regardless of frame destination and chunks', () => {
  const client = new ProtocolClient(async () => {}, () => {});
  let map = parseFretMap(report(1, 1));
  client.onNotify = frame => { map = parseFretMap(frame); };
  const bytes = encodeFrame({ ...report(1,1), source:2,target:7,flags:0,idx:248 });
  client.receive(bytes.subarray(0,13)); client.receive(bytes.subarray(13));
  expect(map?.strings[0]?.[0]).toBe(15);
  client.receive(encodeFrame({op:17,cmd:3,payload:new Uint8Array(55),source:2,target:7,flags:0,idx:249}));
  expect(map?.strings.flat().some(Boolean)).toBe(false);
});
test('basic combines any string; advanced maps fine strings lower and coarse strings upper', () => {
  for (let string=1;string<=6;string++) {
    const map=parseFretMap(report(string,1));
    expect(heldChordSlots(map,0)).toEqual([0]);
    expect(heldChordSlots(map,1)).toEqual([string<=3 ? 7 : 0]);
  }
  expect(heldChordSlots(parseFretMap(report(1,12)),1)).toEqual([]);
  expect(heldChordSlots(parseFretMap(report(1,1)),null)).toEqual([]);
});
test('invalid sizes and unrelated commands do not overwrite physical state', () => {
  expect(parseFretMap({op:17,cmd:3,payload:new Uint8Array(54)})).toBeNull();
  expect(parseFretMap({op:17,cmd:4,payload:new Uint8Array(55)})).toBeNull();
});
test('live chord follows serial-held harmony without changing the track clock or note mapping', () => {
  const engine=new DrumEngine(), chord={letter:3,acc:0,attr:4};
  engine.setLiveChord(true,chord);
  expect(engine['chordAt'](0)).toEqual(chord);
  expect(engine['chordAt'](100,'bridge')).toEqual(chord);
  expect(engine.getSnapshot().trackBeat).toBe(0);
  engine.setLiveChord(false,null);
  expect(engine['chordAt'](0)).not.toEqual(chord);
});
test('released live chords suppress new bass only; drums and scheduled note-offs continue', () => {
  const engine = new DrumEngine(), sent:number[][]=[];
  engine.setOutput(data=>sent.push(data)); engine.setBass(true);
  const chord={letter:0,acc:0,attr:4};
  engine.setLiveChord(true,chord);
  engine['transport'] = { render:()=>[{note:45,velocity:70,beat:0,channel:6},{note:36,velocity:90,beat:0,channel:9}],section:'verse',musicalOrigin:0,chordBeat:0,chordSection:'verse',current:null,done:false } as unknown as NonNullable<typeof engine['transport']>;
  sent.length=0;engine['tick']();
  expect(sent.some(d=>d[0]===0x96)).toBe(true);
  engine.setLiveChord(true,null);
  engine['releases'].forEach(r=>{r.beat=0;});
  sent.length=0;engine['tick']();
  expect(sent.some(d=>d[0]===0x96)).toBe(false);
  expect(sent.some(d=>d[0]===0x99)).toBe(true);
  expect(sent.some(d=>d[0]===0x86)).toBe(true);
  engine.halt();
});
