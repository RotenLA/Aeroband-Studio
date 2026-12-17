type Backend = { addEventListener:(name:string,fn:(data:{promiseId:number;result:unknown})=>void)=>void; emitEvent:(name:string,data:unknown)=>void };
declare global { interface Window { __JUCE__?: {backend:Backend}; } }
let counter = 0;
const pending = new Map<number,(value:unknown)=>void>();
let installed = false;
export async function nativeCall(name:string,...params:unknown[]):Promise<unknown> {
  const backend = window.__JUCE__?.backend;
  if (!backend) throw new Error('原生串口不可用');
  if (!installed) {
    backend.addEventListener('__juce__complete',({promiseId,result})=>{pending.get(promiseId)?.(result);pending.delete(promiseId);}); installed=true;
  }
  const resultId=counter++;
  const result = await new Promise<unknown>(resolve=>{pending.set(resultId,resolve);backend.emitEvent('__juce__invoke',{name,params,resultId});});
  if (result && typeof result === 'object' && '__error' in result) throw new Error(String(result.__error));
  return result;
}
export const NATIVE_PORT_KEY = 'xmos.lastNativePort.v1';
/** Port list for the connection card (desktop host). */
export async function listNativePorts():Promise<{id:string;name:string}[]> {
  const result = await nativeCall('serialList');
  return Array.isArray(result) ? result.map(p => { const o = p as {path?:string;name?:string}; return { id: o.path ?? '', name: o.name || o.path || '' }; }).filter(p => p.id) : [];
}
export async function chooseNativePort(preferred?:string):Promise<string> {
  const result = await nativeCall('serialList');
  if (!Array.isArray(result) || !result.length) throw new Error('没有找到串口');
  if (preferred && result.some(p => (p as {path?:string}).path === preferred)) { localStorage.setItem(NATIVE_PORT_KEY, preferred); return preferred; }
  // Same port as last time and still plugged in → connect without asking.
  const last = localStorage.getItem('xmos.lastNativePort.v1');
  if (last && result.some(p => (p as {path?:string}).path === last)) return last;
  return new Promise((resolve,reject)=>{
    window.dispatchEvent(new CustomEvent('xmos-native-ports',{detail:{ports:result,select:(id:string)=>{ if(!id){reject(new Error('已取消串口选择'));return;} localStorage.setItem('xmos.lastNativePort.v1',id); resolve(id); }}}));
  });
}
/** True inside the desktop (JUCE) host. */
export const hasNativeHost = () => typeof window !== 'undefined' && !!window.__JUCE__?.backend;
/** Subscribe to an event the native host emits (e.g. "midiIn"). */
export function onNativeEvent(name:string,fn:(data:unknown)=>void) {
  window.__JUCE__?.backend.addEventListener(name,fn as (d:{promiseId:number;result:unknown})=>void);
}

type SerialSink = { id:number; data:(bytes:Uint8Array)=>void; closed:(reason:string)=>void };
let sink: SerialSink | null = null;
let serialHooked = false;
let sessionSeed = 0;
/**
 * The desktop host drains the port on its own thread and pushes bytes here, so reception never depends on page timers.
 * Each connection gets an id chosen before the port opens; events from any other connection are ignored.
 */
export function beginNativeSerialSession(data:(bytes:Uint8Array)=>void, closed:(reason:string)=>void):number {
  if (!serialHooked) {
    onNativeEvent('serialData', d => {
      const e = d as { id?: unknown; bytes?: unknown } | null;
      if (sink && e && e.id === sink.id && Array.isArray(e.bytes)) sink.data(Uint8Array.from(e.bytes as number[]));
    });
    onNativeEvent('serialClosed', d => {
      const e = d as { id?: unknown; reason?: unknown } | null;
      if (!sink || !e || e.id !== sink.id) return;
      const current = sink; sink = null;
      current.closed(typeof e.reason === 'string' && e.reason ? e.reason : '串口断开');
    });
    serialHooked = true;
  }
  sessionSeed = (sessionSeed + 1) % 1000;
  const id = (Date.now() % 2000000) * 1000 + sessionSeed;
  sink = { id, data, closed };
  return id;
}
/** Stop delivering events for the given connection (or whichever is current). */
export function endNativeSerialSession(id?:number) { if (id === undefined || sink?.id === id) sink = null; }
