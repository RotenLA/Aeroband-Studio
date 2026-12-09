import { describe, test, expect } from 'bun:test';
import { crc8, encodeFrame, FrameDecoder, hex } from '../src/lib/protocol/frame';
import { commandFromText } from '../src/lib/protocol/xmos';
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
  test('uint8 values and first user example retain exact bytes',()=>{
    expect(Array.from(commandFromText('cmd_xmos_set_algo_params 0 0 10 120 208 128 0').payload)).toEqual([0,0,10,120,208,128,0]);
    expect(()=>commandFromText('cmd_xmos_set_algo_params 0 0 10 256')).toThrow();
  });
  test('clean has trigger 1, bus select stays 5 values',()=>{
    expect(Array.from(commandFromText('cmd_xmos_set_slot_clean 1 2').payload)).toEqual([1,2,1]);
    expect(commandFromText('cmd_xmos_set_slot_algo_select 1 2 1 20 0 0').payload.length).toBe(6);
  });
  test('gain 1/2 restore and mute IDs',()=>{
    expect(Array.from(commandFromText('cmd_xmos_set_gain_ctrl gain_in_1 127').payload)).toEqual([1,127]);
    expect(Array.from(commandFromText('cmd_xmos_set_gain_ctrl gain_in_2 0').payload)).toEqual([2,0]);
    expect(Array.from(commandFromText('cmd_xmos_set_mute_ctrl mute_4 1').payload)).toEqual([17,1]);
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
    client=new ProtocolClient(async bytes=>{writes++;const f=new FrameDecoder().push(bytes)[0];if(f) client.receive(encodeFrame({...f,source:10,target:1,flags:128,payload:new Uint8Array([3])}));},()=>{},20);
    await expect(client.request({cmd:3,payload:new Uint8Array([0,0,1])})).rejects.toThrow('ACK=03');
    expect(writes).toBe(1);
    const silent=new ProtocolClient(async()=>{writes++;},()=>{},10);
    await expect(silent.request({cmd:5,payload:new Uint8Array([0,0,0])})).rejects.toThrow('超时');
    expect(writes).toBe(2);
  });
  test('ignores incorrect source and matches idx and command',async()=>{
    let client:ProtocolClient;
    client=new ProtocolClient(async bytes=>{const f=new FrameDecoder().push(bytes)[0];if(!f)return;
      client.receive(encodeFrame({...f,source:2,target:1,flags:128,payload:new Uint8Array([5])}));
      client.receive(encodeFrame({...f,source:10,target:1,flags:128,payload:new Uint8Array([0])}));
    },()=>{},20);
    expect(Array.from(await client.request({cmd:5,payload:new Uint8Array([0,0,0])}))).toEqual([0]);
  });
});
import { buildTileScript } from '../src/lib/protocol/refresh';
test('both tiles disable every slot before clean; write params before enabling; gain wrap outermost',()=>{
  for(const tile of [0,1] as const) {
    const count=tile===0?5:3;
    const commands=buildTileScript({tile,slotCount:count,algoIds:[10],enables:[true],params:[{slot:0,algoId:10,values:[120,208,128,0]}],intro:`cmd_xmos_set_gain_ctrl gain_in_${tile+1} 0`,outro:`cmd_xmos_set_gain_ctrl gain_in_${tile+1} 127`});
    const actual=commands.map(commandFromText);
    expect(actual.map(c=>c.cmd)).toEqual([9,...Array(count).fill(5),...Array(count).fill(3),7,1,...Array(count).fill(5),9]);
    expect(Array.from(actual[0].payload)).toEqual([tile+1,0]);
    expect(Array.from(actual[actual.length-1].payload)).toEqual([tile+1,127]);
    expect(Array.from(actual[count+1].payload)).toEqual([tile,0,1]);
  }
});
