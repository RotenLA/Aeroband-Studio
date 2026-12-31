import {test,expect} from 'bun:test';
import {createDraft,setFretStep,setStep,cellKey} from '../src/lib/creation';
import {drumRecords,patternRecords,emptyPattern,recordBytes,rhythmUpload,hardwareCommands,resourceName,recordPriority,sortRecords,patternMarkerTicks,savedStyleSelection} from '../src/lib/creationHardware';
import {builtinDisc,builtinCatalog,newDisc,validateDisc,CFG_BASE,canonicalCfgId,saveDiscLibrary,readDiscLibrary} from '../src/lib/discLibrary';
import {notificationPatch,acknowledgedPatch} from '../src/lib/protocol/notifications';
import {defaultPedalConfig,normalizePedalConfig,PEDAL_CMD} from '../src/lib/pedal';
import {ProtocolClient} from '../src/lib/protocol/client';
import {FrameDecoder,encodeFrame,type Frame} from '../src/lib/protocol/frame';
import {ResourceSessionTransport} from '../src/lib/protocol/resource-session';

test('captured empty style RHY is 60 bytes with two HALF markers, no invented section marker',()=>{
 const d={...createDraft(),bpm:100};
 const hex=Buffer.from(emptyPattern(d).flatMap(recordBytes)).toString('hex');
 expect(hex).toBe('05f0ffff00000000c00300000100ffff00000000c0270900010104ff000000000400000005f0ffffc00300008007000005feffff8007000080070000');
 expect([...rhythmUpload('style',14,emptyPattern(d))[2]!.payload]).toEqual([14,0,60,0,0,0]);
});
test('12-byte note record retains timestamp, end, pitch and velocity',()=>{
 expect(recordBytes({type:0,param:36,usage:19,value:92,start:0,end:40})).toEqual([0,36,19,92,0,0,0,0,40,0,0,0]);
});
test('style packets use 24-bit big-endian ordinal, drum packets use 16-bit, never byte offsets',()=>{
 const rs=Array.from({length:6000},()=>({type:0,param:36,usage:19,value:90,start:0,end:40}));
 const style=rhythmUpload('style',18,rs).filter(c=>c.cmd===0x3e),drum=rhythmUpload('drum',3,rs).filter(c=>c.cmd===0x16);
 expect([...style[1]!.payload.slice(0,4)]).toEqual([18,0,0,1]);expect([...style[256]!.payload.slice(0,4)]).toEqual([18,0,1,0]);
 expect([...drum[256]!.payload.slice(0,4)]).toEqual([0,3,1,0]);expect(style.every(c=>c.payload.length<=260)).toBe(true);
});
test('style sends captured tone layouts, five 22B FX rows and KIDs 14/15/16/17/18',()=>{
 let d=createDraft();d=setFretStep(d,'part1','pick',0,{note:0,vel:80});d=setStep(d,'rhythm','verse','d36',0,95);
 const doc={cfgId:CFG_BASE+10001,kind:'style' as const,draft:d,nameZh:'流行01',nameEn:'Pop01',tone:{timbre:'GA000',fx:Array.from({length:5},(_,i)=>Uint8Array.from([i,0,...Array(20).fill(0)]))}};
 const c=hardwareCommands(doc,30);
 expect(c.slice(0,5).map(c=>[...c.payload])).toEqual([[1,255,71,65,48,48,48],[1,255,71,65,48,49,48],[1,255,78,78,48,48,48],[68,65,48,48,48],[66,69,48,49,48]]);
 expect(c.filter(c=>c.cmd===0x3f).map(c=>c.payload[0])).toEqual([14,15,16,17,18]);
 expect(c.filter(c=>c.cmd===0x3a).every(c=>c.payload.length===22)).toBe(true);
 expect(c.at(-1)?.cmd).toBe(0xe5);expect([...c.at(-1)!.payload]).toEqual([30]);
 expect(patternRecords(d,'part1','pick').filter(r=>r.type===0).map(r=>[r.param,r.usage])).toEqual([[0,22]]);
 expect(hardwareCommands({...doc,tone:null}).filter(c=>c.cmd===0x3a)).toHaveLength(0);
});
test('empty Part 1 sends NN000 and two empty RHYs, preserving the local notes',()=>{
 let d=createDraft();d=setFretStep(d,'part1','pick',0,{note:0,vel:80});d=setFretStep(d,'part1','strum',0,{note:2,vel:80});
 const before=JSON.stringify(d),c=hardwareCommands({cfgId:160001,kind:'style',draft:d,nameZh:'空声部',nameEn:'Empty',tone:null});
 expect([...c.find(c=>c.cmd===0x30)!.payload]).toEqual([1,255,...Buffer.from('NN000')]);
 expect(c.filter(c=>c.cmd===0x3a)).toHaveLength(0);
 for(const kid of [14,15])expect([...c.find(c=>c.cmd===0x3f&&c.payload[0]===kid)!.payload]).toEqual([kid,0,60,0,0,0]);
 expect(JSON.stringify(d)).toBe(before);
 expect(()=>hardwareCommands({cfgId:160001,kind:'style',draft:{...d,tones:{...d.tones,part1:'missing preset'}},nameZh:'',nameEn:'',tone:null})).toThrow('声部1');
});
test('each Part 1/2 pick or strum may be empty independently',()=>{
 const tone={timbre:'GA000',fx:Array.from({length:5},(_,i)=>Uint8Array.from([i,0,...Array(20).fill(0)]))};
 for(const [track,pattern,kid] of [['part1','pick',14],['part1','strum',15],['part2','pick',16],['part2','strum',17]] as const){
  let d=createDraft();for(const t of ['part1','part2'] as const)for(const p of ['pick','strum'] as const)if(t!==track||p!==pattern)d=setFretStep(d,t,p,0,{note:0,vel:80});
  d.tones={...d.tones,part1:'saved',part2Pick:'GA010',part2Strum:'GA010'};
  const c=hardwareCommands({cfgId:160001,kind:'style',draft:d,nameZh:'',nameEn:'',tone});
  expect(c.find(c=>c.cmd===0x3f&&c.payload[0]===kid)?.payload[2]).toBe(60);expect(c.filter(c=>c.cmd===0x3a)).toHaveLength(5);
 }
 for(const [field,kid] of [['part2Pick',16],['part2Strum',17]] as const){
  let d=createDraft();d=setFretStep(d,'part2',field==='part2Pick'?'pick':'strum',0,{note:0,vel:80});d.tones[field]='NN000';
  const c=hardwareCommands({cfgId:160001,kind:'style',draft:d,nameZh:'',nameEn:'',tone:null});
  expect(c.find(c=>c.cmd===0x3f&&c.payload[0]===kid)?.payload[2]).toBe(60);
 }
});
test('saved style selection follows END2, and is never sent after failed resource',async()=>{
 const selection=savedStyleSelection(7);expect(selection.cmd).toBe(0xe6);expect([...selection.payload]).toEqual([7]);
 const ok=device();await ok.transport.resource([],true);await ok.transport.request(selection);
 expect(ok.frames.at(-2)?.payload[1]).toBe(0);expect(ok.frames.at(-1)?.cmd).toBe(0xe6);
 const bad=device(f=>f.cmd===0xe5);await expect((async()=>{await bad.transport.resource([{op:3,cmd:0xe5,payload:Uint8Array.from([7])}],true);await bad.transport.request(selection);})()).rejects.toThrow();
 expect(bad.frames.some(f=>f.cmd===0xe6)).toBe(false);
});
test('drum bass tone is always sent, including legacy false flags, and Flash slot never equals cfg_id',()=>{
 const doc={cfgId:CFG_BASE+10001,kind:'drum' as const,draft:createDraft(),nameZh:'流行01',nameEn:'Pop01',tone:null};
 expect(hardwareCommands({...doc,draft:{...doc.draft,bassResend:false}}).filter(c=>c.cmd===0x12&&c.op===3).map(c=>[...c.payload])).toEqual([[0,0,...Buffer.from(doc.draft.tones.drum)],[0,1,...Buffer.from(doc.draft.tones.bass)]]);
 expect(hardwareCommands({...doc,draft:{...doc.draft,bassResend:true}},1).filter(c=>c.cmd===0x12&&c.op===3)).toHaveLength(2);
 expect(hardwareCommands(doc).some(c=>c.cmd===0xe0)).toBe(false);expect(hardwareCommands(doc,1).at(-1)?.payload[0]).toBe(1);
 expect(()=>hardwareCommands(doc,0)).toThrow();expect(()=>hardwareCommands(doc,31)).toThrow();
});
test('fixed UTF8 names never split a character',()=>{const b=resourceName('测试'.repeat(20));expect(b).toHaveLength(32);expect(()=>new TextDecoder('utf8',{fatal:true}).decode(Uint8Array.from(b))).not.toThrow();});
test('builtin disc preserves original microtiming until its section is edited; identity and name are stable',()=>{
 const doc=builtinDisc(0,0)!;expect(validateDisc(doc)).toBe(true);expect(doc.nameZh).toBe('流行01');expect(builtinDisc(0,0)?.cfgId).toBe(doc.cfgId);
 const raw=doc.draft.sourceRhythm![cellKey('rhythm','verse')]!.events;
 const first=raw.find(e=>e.voice==='drum'&&e.tick%120!==0)!;expect(first).toBeDefined();
 const records=drumRecords(doc.draft).filter(r=>r.type===0&&r.param===first.note);const begin=drumRecords(doc.draft).find(r=>r.type===2&&r.param===0x0b)!.start;
 expect(records.some(r=>r.start===begin+first.tick&&r.value===first.velocity)).toBe(true);
 const a=newDisc(doc.draft,'drum',builtinCatalog(),null),b=newDisc(doc.draft,'drum',[a],null);expect(a.cfgId).not.toBe(doc.cfgId);expect(b.cfgId).not.toBe(a.cfgId);expect(b.number).toBe(a.number+1);
});
test('hardware reports decode cfg_id LE and both drum switch types without making commands',()=>{
 const id=CFG_BASE+1;const p=Uint8Array.from([2,id&255,id>>>8&255,id>>>16&255,id>>>24&255,...resourceName('流行01'),...resourceName('Pop01')]);
 expect(notificationPatch({op:3,cmd:0xe2,payload:p})?.resource).toEqual({kind:'drum',slot:2,cfgId:CFG_BASE+1,nameZh:'流行01',nameEn:'Pop01'});
 expect(notificationPatch({op:3,cmd:0xe7,payload:p})?.resource?.kind).toBe('style');
 expect(notificationPatch({op:3,cmd:0xe7,payload:p.slice(1)})).toBeNull();
 for(const type of [0,1])expect(notificationPatch({op:18,cmd:5,payload:Uint8Array.from([0,type,1])})?.drum).toBe(true);
});
test('control A is hardware toggle, B/C/D/L/R empty; old software segment maps migrate once',()=>{
 const c=defaultPedalConfig();expect(c.actions.A).toEqual([{type:'drumToggle',number:0}]);for(const id of ['B','C','D','L','R'] as const)expect(c.actions[id]).toEqual([{type:'none'}]);
 c.version=2;c.actions.B=[{type:'drumToggle',number:2}];c.actions.E=[{type:'timbreNext'}];const next=normalizePedalConfig(c);expect(next.actions.B).toEqual([{type:'none'}]);expect(next.actions.E).toEqual(c.actions.E);expect(next.actions.F).toEqual([{type:'tapTempo'}]);expect(normalizePedalConfig(next)).toEqual(next);
 expect([...PEDAL_CMD.drum(true).payload]).toEqual([0,1]);
});
function device(reject:(f:Frame)=>boolean=()=>false){
 const frames:Frame[]=[];let client:ProtocolClient;
 client=new ProtocolClient(async b=>{const f=new FrameDecoder().push(b)[0]!;frames.push(f);client.receive(encodeFrame({...f,source:2,target:11,flags:128,payload:Uint8Array.from([reject(f)?9:0])}));},()=>{},50);
 return{frames,transport:new ResourceSessionTransport(client,()=>{},{afterStart:0,between:0,beforeEnd2:0,cooldown:0,retry:0})};
}
test('USE is START/body/END1/END2, IMPORT adds RESTORE; progress follows each ACK and queued writes stay outside',async()=>{
 for(const flash of [false,true]){
 const{frames,transport}=device();const progress:number[]=[];
 await Promise.all([transport.resource([{op:3,cmd:0x15,payload:Uint8Array.from([0,3,2])}],flash,n=>progress.push(n)),transport.request(PEDAL_CMD.drum(true))]);
 expect(frames.filter(f=>f.op===18).map(f=>f.payload[1])).toEqual(flash?[1,3,4,0]:[1,3,0]);expect(frames.at(-1)?.cmd).toBe(0x10);
 const sess=frames.filter(f=>f.op===18);expect(new Set(sess.map(f=>f.payload[3])).size).toBe(1);expect(sess.every(f=>f.payload[2]===(flash?2:0))).toBe(true);expect(progress).toEqual(flash?[0,1,2,3,4,5]:[0,1,2,3,4]);
 }
});
test('bad chunk ACK aborts further chunks and save, with cleanup and no blind retry',async()=>{
 const{frames,transport}=device(f=>f.cmd===0x16);
 await expect(transport.resource([{op:3,cmd:0x16,payload:Uint8Array.from([0,3,0,0,1])},{op:3,cmd:0xe0,payload:Uint8Array.from([1])}],true)).rejects.toThrow('ACK=09');
 expect(frames.filter(f=>f.cmd===0x16)).toHaveLength(1);expect(frames.some(f=>f.cmd===0xe0)).toBe(false);expect(frames.filter(f=>f.op===18).map(f=>f.payload[1])).toEqual([1,4,0]);
});
test('disconnect cancels queued resources before START',async()=>{const{transport,frames}=device();transport.abort();await expect(transport.resource([],false)).rejects.toThrow('断开');expect(frames).toHaveLength(0);});
test('preview local library uses no device storage and rejects malformed documents',async()=>{const old=(globalThis as any).window;(globalThis as any).window={};const doc=newDisc(createDraft(),'drum',[],null);expect(validateDisc(doc)).toBe(true);await saveDiscLibrary([doc]);expect(await readDiscLibrary()).toEqual([doc]);await expect(saveDiscLibrary([doc,doc])).rejects.toThrow();(globalThis as any).window=old;});
test('independent FILL retains its own drums and bass, never overwriting MAIN',()=>{
 let d=createDraft();d=setStep(d,'rhythm','verse','d36',48,91);d=setStep(d,'rhythm','fill','d38',0,82);d=setStep(d,'rhythm','fill','bass',0,2);
 const r=drumRecords(d),v=r.find(r=>r.type===2&&r.param===0x0b)!,f=r.find(r=>r.type===2&&r.param===0x0d)!,o=r.find(r=>r.type===2&&r.param===0x0e)!;
 expect(r.filter(r=>r.type===2).map(r=>r.param)).toEqual([10,16,11,17,12,13,14,254]);
 expect(r.some(x=>x.type===0&&x.param===36&&x.start===v.start+48*120&&x.value===91)).toBe(true);
 expect(r.some(x=>x.type===0&&x.param===38&&x.start===f.start&&x.value===82)).toBe(true);
 expect(r.some(x=>x.type===0&&x.usage===20&&x.start===f.start)).toBe(true);
 expect(o.start).toBe(f.end);expect(f.end-f.start).toBe(1920);
 expect(r.filter(x=>x.start===f.start)[0]?.param).toBe(13);
});

test('MIDItoTXT ordering is timestamp then marker/tempo/metre/CC/note',()=>{
 const rs=[0,4,1,1,5].map((type,i)=>({type,param:i===2?1:0,usage:255,value:80,start:0,end:40}));
 expect(sortRecords(rs).map(recordPriority)).toEqual([0,1,2,3,4]);
 for(const doc of builtinCatalog()) {
  const records=drumRecords(doc.draft);
  for(let i=1;i<records.length;i++) {
   const a=records[i-1]!,b=records[i]!;
   expect(b.start>=a.start).toBe(true);
   if(a.start===b.start)expect(recordPriority(b)>=recordPriority(a)).toBe(true);
  }
 }
});
test('HALF_RHY uses reference grouping for every supported metre and marker precedes boundary note',()=>{
 for(const [meter,ticks] of [[[2,4],960],[[3,4],1440],[[4,4],960],[[6,8],720]] as const) {
  expect(patternMarkerTicks(meter)).toBe(ticks);
  let d={...createDraft(),meter:[...meter] as [number,number]};
  d=setFretStep(d,'part1','pick',ticks/120,{note:4,vel:80});
  const r=patternRecords(d,'part1','pick'),markers=r.filter(x=>x.type===5&&x.param===240);
  expect(markers[0]?.end).toBe(ticks);expect(markers[1]?.start).toBe(ticks);
  expect(r.filter(x=>x.start===ticks).map(x=>x.type)).toEqual([5,0]);
 }
});
test('150001 begins builtins, 160001 begins new discs; legacy IDs map without accepting official IDs',()=>{
 expect(builtinDisc(0,0)?.cfgId).toBe(150001);
 expect(newDisc(createDraft(),'drum',[],null).cfgId).toBe(160001);
 expect(canonicalCfgId(0x40000001)).toBe(150001);
 expect(canonicalCfgId(0x40002711)).toBe(160001);
 expect(canonicalCfgId(20083)).toBe(20083);
});
test('newbie controls AudioStyle with one-byte 0x43; free/intermediate retain two-byte 0x10',()=>{
 for(const mode of [0,1])for(const on of [false,true]) {
  const c=PEDAL_CMD.drum(on,mode);expect(c.cmd).toBe(16);expect([...c.payload]).toEqual([0,on?1:0]);
 }
 for(const on of [false,true]) {
  const c=PEDAL_CMD.drum(on,2);expect(c.cmd).toBe(67);expect([...c.payload]).toEqual([on?1:0]);
 }
});

test('AudioStyle ACK updates hardware-on state without accepting invalid payload',()=>{
 expect(acknowledgedPatch(PEDAL_CMD.drum(true,2))).toEqual({drum:true,drumType:0});
 expect(acknowledgedPatch(PEDAL_CMD.drum(false,2))).toEqual({drum:false,drumType:0});
 expect(acknowledgedPatch({cmd:67,payload:Uint8Array.from([0,1])})).toBeNull();
});
test('legacy local IDs migrate in memory without altering the original document or writing storage',async()=>{
 const old=(globalThis as any).window;(globalThis as any).window={};
 try {
  const doc={...newDisc(createDraft(),'drum',[],null),cfgId:0x40002711};
  await saveDiscLibrary([doc]);const read=await readDiscLibrary();
  expect(read[0]?.cfgId).toBe(160001);expect(doc.cfgId).toBe(0x40002711);
  expect(read[0]?.draft).toEqual(doc.draft);
 }finally{(globalThis as any).window=old;}
});
