import { useCallback, useEffect, useRef, useState } from 'react';
import { DEFAULT_EXPRESSION, createExpressionMix, expressionAudible, mixedExpressionMessages, expressionMessages, type ExpressionGroup } from '@/lib/midiExpression';
import { hasNativeHost, nativeCall } from '@/lib/nativeSerial';
type Port = { id: string; name: string };
type Output = { id: string; name?: string | null; open(): Promise<unknown>; close(): Promise<unknown>; send(data: number[], timestamp?: number): void; clear(): void };
type Access = { outputs: Map<string, Output>; onstatechange: (() => void) | null };
export function useMidiOut() {
  const [supported,setSupported] = useState(false);
  const [ports,setPorts] = useState<Port[]>([]);
  const [active,setActive] = useState<string | null>(null);
  const [expression, setExpression] = useState({ ...DEFAULT_EXPRESSION });
  const expressionRef = useRef({ ...DEFAULT_EXPRESSION });
  const [expressionMix, setExpressionMix] = useState(createExpressionMix);
  const mixRef = useRef(expressionMix);
  const access = useRef<Access | null>(null);
  const output = useRef<Output | null>(null);
  const native = useRef(false);
  useEffect(() => { native.current = hasNativeHost(); setSupported(native.current || 'requestMIDIAccess' in navigator); return () => { const p=output.current; if(p) {p.clear();for(let ch=0;ch<16;ch++)for(const cc of [64,123,120])p.send([0xB0|ch,cc,0]);p.send([0xE8,0,64]);void p.close();} if(access.current) access.current.onstatechange=null; if(native.current) void nativeCall('midiOutClose').catch(()=>undefined); }; },[]);
  const close = useCallback(async () => {
    if(native.current) await nativeCall('midiOutClose');
    else if(output.current) { output.current.clear();for(let ch=0;ch<16;ch++)for(const cc of [64,123,120])output.current.send([0xB0|ch,cc,0]);output.current.send([0xE8,0,64]);await output.current.close();output.current=null; }
    setActive(null);
  },[]);
  const scan = useCallback(async () => {
    if(native.current) { const rows=await nativeCall('midiOutList');setPorts(Array.isArray(rows)?rows as Port[]:[]);return; }
    const nav=navigator as unknown as {requestMIDIAccess():Promise<Access>};
    if(!access.current) access.current=await nav.requestMIDIAccess();
    const a=access.current;
    const update=()=>{setPorts([...a.outputs.values()].map(p=>({id:p.id,name:p.name ?? p.id})));if(output.current && !a.outputs.has(output.current.id)){output.current=null;setActive(null);}};
    a.onstatechange=update;update();
  },[]);
  const open = useCallback(async(id:string)=>{
    await close();
    if(native.current) await nativeCall('midiOutOpen',id);
    else { const p=access.current?.outputs.get(id);if(!p) throw new Error('MIDI OUT unavailable');await p.open();output.current=p; }
    // Initialize before exposing the output as connected (native and Web MIDI).
    for (const data of mixedExpressionMessages(expressionRef.current, mixRef.current)) {
      if (native.current) await nativeCall('midiOutSend', data, 0);
      else output.current?.send(data);
    }
    setActive(id);
  },[close]);
  const send = useCallback(async(data:number[], timestamp=performance.now())=>{
    if(native.current) await nativeCall('midiOutSend',data,Math.max(0,timestamp-performance.now()));
    else {if(!output.current) throw new Error('MIDI OUT unavailable');output.current.send(data,timestamp);}
  },[]);
  const changeExpression = useCallback((group: ExpressionGroup, value: number) => {
    expressionMessages(group, value); // Validate even when inaudible.
    const messages = expressionMessages(group, expressionAudible(group, mixRef.current) ? value : 0);
    expressionRef.current = { ...expressionRef.current, [group]: value };
    setExpression(expressionRef.current);
    if (active) for (const data of messages) void send(data).catch(() => undefined);
  }, [active, send]);
  const toggleExpression = useCallback((group: ExpressionGroup, kind: 'mute' | 'solo') => {
    const old = mixRef.current;
    const next = { ...old, [kind]: { ...old[kind], [group]: !old[kind][group] } };
    mixRef.current = next; setExpressionMix(next);
    // Re-send the touched strip even if the effective value stays zero (mute takes priority).
    if (active) for (const g of ['performance','guitar','bass','drums'] as const) {
      if (g === group || expressionAudible(g,old) !== expressionAudible(g,next))
        for (const data of expressionMessages(g, expressionAudible(g,next) ? expressionRef.current[g] : 0)) void send(data).catch(() => undefined);
    }
  }, [active,send]);
  return {supported,ports,active,scan,open,close,send,expression,changeExpression,expressionMix,toggleExpression};
}