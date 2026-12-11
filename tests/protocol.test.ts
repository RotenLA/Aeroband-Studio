import { describe, test, expect } from 'bun:test';
import { crc8, encodeFrame, FrameDecoder, hex } from '../src/lib/protocol/frame';
import { SlotMirror, slotWrite, slotRead, parseSlotRead, slotData, tryParseSlotRead, ackMessage, musicModeSet, MANUAL_MODE, refresh, parseGainRead } from '../src/lib/protocol/xmos';
import { ProtocolClient } from '../src/lib/protocol/client';
const fromHex=(s:string)=>new Uint8Array(s.replace(/ /g,'').match(/../g)?.map(v=>parseInt(v,16)) ?? []);
describe('AG02 workbook protocol',()=>{
  test('SETON vector matches exactly',()=>{
    const f=encodeFrame({source:1,target:2,flags:64,op:3,cmd:16,idx:1,payload:new Uint8Array([0,1])});
    expect(hex(f)).toBe('5A 5A 86 01 02 40 03 10 01 02 00 07 00 01');
  });
  test('SETOFF and query workbook vectors',()=>{
    expect(hex(encodeFrame({source:1,target:2,flags:64,op:3,cmd:16,idx:1,payload:new Uint8Array([0,0])}))).toBe('5A 5A 93 01 02 40 03 10 01 02 00 00 00 00');
    expect(hex(encodeFrame({source:1,target:2,flags:64,op:3,cmd:113,idx:0,payload:new Uint8Array([0,1,2])}))).toBe('5A 5A 61 01 02 40 03 71 00 03 00 1B 00 01 02');
  });
  test('Tile1 slot write matches workbook 0x70 vector',()=>{
    const values=[0xFF,0xFF,0xFF,0,0xFF,0xFF,0,0x80,0x80];
    const c=slotWrite(1,2,0x14,values);
    expect(hex(encodeFrame({source:1,target:2,flags:64,op:3,cmd:c.cmd,idx:0,payload:c.payload}))).toBe(hex(fromHex('5A5A550102400370001B004D00010214000000FFFFFF00FFFF0080800000000000000000000000')));
  });
  test('Tile0 uses 0x22 with 22-byte payload (u8 algo), read uses 0x23/0x71',()=>{
    const c=slotWrite(0,0,10,[120,208,128,0]);
    expect(c.cmd).toBe(0x22);expect(Array.from(c.payload.slice(0,9))).toEqual([0,10,120,208,128,0,0,0,0]);expect(c.payload.length).toBe(22);
    expect(Array.from(slotRead(1,2).payload)).toEqual([0,1,2]);expect(slotRead(0,3).cmd).toBe(0x23);
    expect(()=>slotData(10,[256])).toThrow();expect(()=>slotData(10,Array(21).fill(0))).toThrow();
    expect(parseSlotRead(1,2,[0,1,2,...slotData(20,[1,2])])).toEqual({algo:20,values:[1,2,...Array(18).fill(0)]});
  });
  test('gain uses 0x78 with inst id, mute is not available',()=>{
    const m=new SlotMirror();
    expect(Array.from(m.apply('cmd_xmos_set_gain_ctrl gain_in_2 0')?.payload ?? [])).toEqual([0,2,0]);
    expect(()=>m.apply('cmd_xmos_set_mute_ctrl mute_4 1')).toThrow();
  });
  test('realtime knob sends the whole slot then one refresh; unchanged slots are skipped',()=>{
    const m=new SlotMirror();
    m.apply('cmd_xmos_set_slot_algo_select 0 10 0 0 0 0');m.apply('cmd_xmos_set_algo_params 0 0 10 1 2');m.apply('cmd_xmos_set_slot_enable 0 0 1');
    expect(m.flush().map(c=>c.cmd)).toEqual([0x22]);
    m.apply('cmd_xmos_set_algo_params 0 0 10 1 3');
    const out=m.flush();expect(out.map(c=>c.cmd)).toEqual([0x22]);expect(Array.from(out[0]?.payload.slice(2,4) ?? [])).toEqual([1,3]);
    m.apply('cmd_xmos_set_algo_params 0 0 10 1 3');expect(m.flush()).toEqual([]);
  });
  test('disabled slot is written as algo 0 (bypass)',()=>{
    const m=new SlotMirror();
    m.apply('cmd_xmos_set_slot_algo_select 1 2 1 20 0 0');m.apply('cmd_xmos_set_algo_params 1 2 20 9');m.apply('cmd_xmos_set_slot_enable 1 2 0');
    const w=m.flush().find(c=>c.cmd===0x70 && c.payload[2]===2);expect(Array.from(w?.payload.slice(0,7) ?? [])).toEqual([0,1,2,0,0,0,0]);
  });
  test('handles noise, fragmented and combined frames',()=>{
    const d=new FrameDecoder();const raw=fromHex('5A5A860102400310010200070001');
    expect(d.push(new Uint8Array([1,2,90])).length).toBe(0);
    expect(d.push(raw.slice(0,5)).length).toBe(0);
    const joined=new Uint8Array(raw.length-5+raw.length);joined.set(raw.slice(5));joined.set(raw,raw.length-5);
    expect(d.push(joined).length).toBe(2);
  });
  test('rejects bad payload CRC then recovers',()=>{
    const raw=fromHex('5A5A860102400310010200070001');raw[13]=2;
    const errors:string[]=[];const d=new FrameDecoder(e=>errors.push(e));
    expect(d.push(raw)).toEqual([]);expect(errors).toEqual(['载荷CRC错误']);
    expect(d.push(fromHex('5A5A860102400310010200070001')).length).toBe(1);
  });
  test('ACK failure rejects and timeout never retries',async()=>{
    let client:ProtocolClient;let writes=0;
    client=new ProtocolClient(async bytes=>{writes++;const f=new FrameDecoder().push(bytes)[0];if(f) client.receive(encodeFrame({...f,source:2,target:0x0B,flags:0x80,payload:new Uint8Array([3])}));},()=>{},20);
    await expect(client.request({cmd:0x24,payload:new Uint8Array([0])})).rejects.toThrow('ACK=03');
    expect(writes).toBe(1);
    const silent=new ProtocolClient(async()=>{writes++;},()=>{},10);
    await expect(silent.request({cmd:0x24,payload:new Uint8Array([0])})).rejects.toThrow('超时');
    expect(writes).toBe(2);
  });
  test('ignores incorrect source and matches idx and command',async()=>{
    let client:ProtocolClient;
    client=new ProtocolClient(async bytes=>{const f=new FrameDecoder().push(bytes)[0];if(!f)return;
      client.receive(encodeFrame({...f,source:10,target:0x0B,flags:0x80,payload:new Uint8Array([5])}));
      client.receive(encodeFrame({...f,source:2,target:0x0B,flags:0x80,payload:new Uint8Array([0])}));
    },()=>{},20);
    expect(Array.from(await client.request({cmd:0x24,payload:new Uint8Array([0])}))).toEqual([0]);
  });
});
import { buildTileScript } from '../src/lib/protocol/refresh';
test('preset script: gain mute first, whole-slot writes + refresh, gain restore last',()=>{
  for(const tile of [0,1] as const) {
    const count=tile===0?5:3;
    const commands=buildTileScript({tile,slotCount:count,algoIds:[10],enables:[true],params:[{slot:0,algoId:10,values:[120,208,128,0]}],intro:`cmd_xmos_set_gain_ctrl gain_in_${tile+1} 0`,outro:`cmd_xmos_set_gain_ctrl gain_in_${tile+1} 127`});
    const m=new SlotMirror();const sent:number[]=[];
    for(const c of commands){const now=m.apply(c);if(now){sent.push(...m.flush().map(x=>x.cmd),now.cmd);}}
    const set=tile===0?0x22:0x70, ref=tile===0?0x24:0x7C;
    expect(sent).toEqual([0x78,...Array(count).fill(set),...(tile===0?[]:[ref]),0x78]);
  }
});
test('bare 00 slot reply is treated as no data, not an error',()=>{
    expect(tryParseSlotRead(0,0,[0])).toBeNull();
    expect(tryParseSlotRead(0,1,[1,...slotData(10,[5])])?.algo).toBe(10);
  });
test('ACK 09 explains both manual mode and resource session',()=>{
    expect(ackMessage(new Uint8Array([9]))).toContain('手动挡');
    expect(ackMessage(new Uint8Array([9]))).toContain('资源会话');
    expect(ackMessage(new Uint8Array([3]))).toContain('参数错误');
  });
test('manual mode is music_mode 0 via 0x9C',()=>{
  expect(MANUAL_MODE).toBe(0);
  const c=musicModeSet(MANUAL_MODE); expect(c.cmd).toBe(0x9C); expect(Array.from(c.payload)).toEqual([0]);
  expect(()=>musicModeSet(3)).toThrow();
});

test('Tile 0 sends only 0x22 (guard auto-refresh), no extra 0x24', () => {
  const m=new SlotMirror();
  m.apply('cmd_xmos_set_slot_algo_select 0 0 0 10 0 0'); m.apply('cmd_xmos_set_slot_enable 0 2 1'); m.apply('cmd_xmos_set_algo_params 0 2 10 1 2');
  const out=m.flush(); expect(out.map(c=>c.cmd)).toEqual([0x22]); expect(out[0]?.payload[0]).toBe(2);
});

test('轻过载1 reference: FX-only preset sends 22-byte 0x22 slots and no SET TONE', () => {
  const m=new SlotMirror();
  m.apply('cmd_xmos_set_slot_algo_select 0 10 0 0 0 0');m.apply('cmd_xmos_set_algo_params 0 0 10 0 181 26 0');m.apply('cmd_xmos_set_slot_enable 0 0 1');
  const out=m.flush();
  expect(out.map(c=>c.cmd)).toEqual([0x22]);
  expect(Array.from(out[0]!.payload.slice(0,6))).toEqual([0,0x0A,0x00,0xB5,0x1A,0x00]);
  expect(out[0]!.payload.length).toBe(22);
});

test('gain readback: 3-byte reply parsed, bare 00 reply is unread (no error)', () => {
  expect(parseGainRead(13,[0,13,100])).toBe(100);
  expect(parseGainRead(13,[0])).toBeNull();
  expect(parseGainRead(13,[0,12,100])).toBeNull();
});
