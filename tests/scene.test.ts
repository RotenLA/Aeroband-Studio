import {test,expect} from 'bun:test';
import {defaultScene,sceneSteps,validateScene,SCENE_TIMING} from '../src/lib/guitarScene';
import {defaultPedalConfig, normalizePedalConfig, actionReadout, validatePedalConfig, CONTROL_IDS} from '../src/lib/pedal';
import {initializeToneCommands} from '../src/lib/initializeTone';
import {SlotMirror} from '../src/lib/protocol/xmos';
import {ProtocolClient} from '../src/lib/protocol/client';
import {ResourceSessionTransport} from '../src/lib/protocol/resource-session';
import {FrameDecoder,encodeFrame} from '../src/lib/protocol/frame';
test('zones 1/2/3 use play, kick/snare/closed hat, MIDI gate 36/38/40 and shared 127',()=>{
 const s=defaultScene(); expect(s.zones).toEqual([{mode:1,sound:2,midiOn:true,trigger:0,note:36},{mode:1,sound:3,midiOn:true,trigger:0,note:38},{mode:1,sound:4,midiOn:true,trigger:0,note:40}]); expect(s.velMax).toBe(127);
});
test('standard MIDI local ON, multi channel, local Clock ON, MPE bend 24',()=>{expect(defaultScene().midi).toEqual({local:true,mpe:false,channel:0,clock:1,clockOn:true,bend:24});});
test('strings initial/reset Line x5=127, delay0 sensitivity50; mode switches do not modify data',()=>{
 const s=defaultScene();expect(s.curve.midiDelay).toBe(0);expect(s.curve.pluck).toBe(50);expect(s.advanced).toBe(false);
 for(const c of s.curve.strings) expect(c).toEqual({x1:0,y:[32,64,96],xmax:127,custom:false});
 const first=s.curve.strings[0];if(!first) throw new Error('string missing');first.y[1]=90;
 expect({...s,advanced:true}.curve.strings[0]?.y[1]).toBe(90); expect({...s,advanced:false}.curve.strings[0]?.y[1]).toBe(90);
});
test('invalid scene is refused rather than pushed',()=>{expect(validateScene(defaultScene())).toBe(true);expect(validateScene({...defaultScene(),zones:[]})).toBe(false);expect(()=>sceneSteps({...defaultScene(),velMax:128})).toThrow();});
test('scene sends MIDI first, each zone, one refresh last, then right-hand SET, never FX/tone',()=>{
 const steps=sceneSteps(defaultScene()), cmds=steps.flatMap(s=>s.command?[s.command]:[]);
 expect(cmds.map(c=>c.cmd)).toEqual([0xc8,0xde,0x38,0x32,0x34,...Array.from({length:3},()=>[0xa9,0xab,0x40,0x42,0x44]).flat(),0xad,0xaf,0x1b]);
 expect(steps.at(-1)?.command?.payload.length).toBe(130);expect(steps.at(-1)?.wait).toBe(80);
 expect(steps.filter(s=>s.command && s.command.cmd!==0xaf && s.command.cmd!==0x1b).every(s=>s.wait===25)).toBe(true);
 expect(steps.filter(s=>s.wait===30)).toHaveLength(3);expect(steps.find(s=>s.command?.cmd===0xaf)?.wait).toBe(60);expect(SCENE_TIMING.connect).toBe(150);
});
test('all controls have one action, E defaults tone+, F forced tempo on migration',()=>{
 const c=defaultPedalConfig();expect(CONTROL_IDS.every(id=>c.actions[id].length===1)).toBe(true);expect(c.actions.E).toEqual([{type:'timbreNext'}]);
 c.actions.A=[{type:'capoUp'},{type:'drumToggle'}];c.actions.F=[{type:'capoUp'}];const next=normalizePedalConfig(c);expect(next.actions.A).toEqual([{type:'capoUp'}]);expect(next.actions.F).toEqual([{type:'tapTempo'}]);expect(validatePedalConfig(next)).toBe(true);
});
test('pedal status displays actual values and on/off',()=>{
 const state={capo:2,mode:1,slot:7,drum:true,dual:false};
 expect(actionReadout({type:'capoUp'},state,false,120)).toBe('移调 +2');
 expect(actionReadout({type:'drumToggle'},state,false,120)).toBe('鼓机开关 开启');
 expect(actionReadout({type:'fxBypass',number:0},state,false,120)).toBe('FX 0 OFF');
 expect(actionReadout({type:'timbreNext'},state,false,120)).toBe('音色槽位 07');
});
test('initialize clears all five slots and sets GA000, no bus reset',()=>{
 const m=new SlotMirror();for(const cmd of initializeToneCommands()) m.apply(cmd);
 const writes=m.flush();expect(writes.map(c=>c.cmd)).toEqual([0x20,0x22,0x22,0x22,0x22,0x22]);
 expect(writes.filter(c=>c.cmd===0x22).map(c=>Array.from(c.payload.slice(0,2)))).toEqual([[0,0],[1,0],[2,0],[3,0],[4,0]]);
 expect(String.fromCharCode(...(writes[0]?.payload.slice(2) ?? []))).toBe('GA000');
});
function device(reject=false){
 const events:string[]=[];let client:ProtocolClient;
 client=new ProtocolClient(async bytes=>{const f=new FrameDecoder().push(bytes)[0];if(!f)throw new Error('frame');events.push(`cmd${f.cmd}`);client.receive(encodeFrame({...f,source:2,target:0x0B,flags:0x80,payload:new Uint8Array([reject?9:0])}));},()=>{},30);
 return {events,client,t:new ResourceSessionTransport(client)};
}
test('raw and commands stay atomic while another guitar operation is queued',async()=>{
 const {events,t}=device();const c={cmd:0xc8,payload:new Uint8Array([0,1])};
 await Promise.all([t.sequence([{command:c,wait:25},{raw:new Uint8Array([1]),wait:80}],async()=>{events.push('raw');}),t.request({...c,cmd:0xde})]);
 expect(events).toEqual(['cmd200','raw','cmd222']);
});
test('failure stops remainder and does not send the raw packet',async()=>{
 const {events,t}=device(true);await expect(t.sequence([{command:{cmd:0xc8,payload:new Uint8Array([0,1])},wait:0},{raw:new Uint8Array([1]),wait:0}],async()=>{events.push('raw');})).rejects.toThrow();expect(events).toEqual(['cmd200']);
});
test('disconnect cancels remaining steps and queued work',async()=>{
 const {events,t}=device();const first=t.sequence([{raw:new Uint8Array([1]),wait:25},{raw:new Uint8Array([2]),wait:0}],async()=>{events.push('raw');t.abort();});
 const second=t.request({cmd:0xc8,payload:new Uint8Array([0,1])});
 const results = await Promise.allSettled([first,second]); expect(results.map(r=>r.status)).toEqual(['rejected','rejected']);expect(events).toEqual(['raw']);
});
