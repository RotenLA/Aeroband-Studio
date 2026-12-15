import { useCallback, useEffect, useRef, useState } from 'react';
import { DEFAULT_EXPRESSION, createExpressionMix, expressionAudible, mixedExpressionMessages, expressionMessages, EXPRESSION_GROUPS, type ExpressionGroup } from '@/lib/midiExpression';
import { drumEngine } from '@/lib/drumEngine';
import { hasNativeHost, nativeCall } from '@/lib/nativeSerial';
import { closeMidiOutput, rememberedMidiPort, rememberMidiPort, type MidiPort as Port, type MidiOutputPort as Output } from '@/lib/midiPort';
const KEY = 'aeroband.midiOut';
type Access = { outputs: Map<string, Output>; onstatechange: (() => void) | null };
export function useMidiOut() {
  const [supported,setSupported] = useState(false);
  const [ports,setPorts] = useState<Port[]>([]);
  const [selected,setSelected] = useState('');
  const portsRef = useRef<Port[]>([]);
  const operations = useRef<Promise<unknown>>(Promise.resolve());
  const [active,setActive] = useState<string | null>(null);
  const [expression, setExpression] = useState({ ...DEFAULT_EXPRESSION });
  const expressionRef = useRef({ ...DEFAULT_EXPRESSION });
  const [expressionMix, setExpressionMix] = useState(createExpressionMix);
  const mixRef = useRef(expressionMix);
  const access = useRef<Access | null>(null);
  const output = useRef<Output | null>(null);
  const native = useRef(false);
  useEffect(() => { native.current = hasNativeHost(); setSupported(native.current || 'requestMIDIAccess' in navigator); return () => { const p=output.current; if(p) void closeMidiOutput(p).catch(()=>undefined); if(access.current) access.current.onstatechange=null; if(native.current) void nativeCall('midiOutClose').catch(()=>undefined); }; },[]);
  const close = useCallback(async () => {
    if(native.current) await nativeCall('midiOutClose');
    else if(output.current) { const p=output.current; output.current=null; setActive(null); await closeMidiOutput(p); }
    setActive(null);
  },[]);
  const select = useCallback((id:string) => { setSelected(id); rememberMidiPort(portsRef.current, KEY, id); }, []);
  const updatePorts = useCallback((list:Port[]) => { portsRef.current=list; setPorts(list); setSelected(cur=>list.some(p=>p.id===cur)?cur:rememberedMidiPort(list,KEY)); },[]);
  const scan = useCallback(async () => {
    if(native.current) { const rows=await nativeCall('midiOutList');updatePorts(Array.isArray(rows)?rows as Port[]:[]);return; }
    const nav=navigator as unknown as {requestMIDIAccess():Promise<Access>};
    if(!access.current) access.current=await nav.requestMIDIAccess();
    const a=access.current;
    const update=()=>{updatePorts([...a.outputs.values()].map(p=>({id:p.id,name:p.name ?? p.id})));if(output.current && !a.outputs.has(output.current.id)){output.current=null;setActive(null);}};
    a.onstatechange=update;update();
  },[updatePorts]);
  const open = useCallback((id:string)=>{
    const run = operations.current.catch(()=>undefined).then(async()=>{
    await close();
    if(native.current) await nativeCall('midiOutOpen',id);
    else { const p=access.current?.outputs.get(id);if(!p) throw new Error('MIDI OUT unavailable');await p.open();output.current=p; }
    // Initialize before exposing the output as connected (native and Web MIDI).
    for (const data of mixedExpressionMessages(expressionRef.current, mixRef.current)) {
      if (native.current) await nativeCall('midiOutSend', data, 0);
      else output.current?.send(data);
    }
    setActive(id); select(id);
    });
    operations.current=run; return run;
  },[close,select]);
  const disconnect = useCallback(() => { const run=operations.current.catch(()=>undefined).then(close); operations.current=run; return run; },[close]);
  const send = useCallback(async(data:number[], timestamp=performance.now())=>{
    if(native.current) await nativeCall('midiOutSend',data,Math.max(0,timestamp-performance.now()));
    else {if(!output.current) throw new Error('MIDI OUT unavailable');output.current.send(data,timestamp);}
  },[]);
  // Read refs at the actual start, never captured initial values; mute remains effective.
  useEffect(() => {
    const initialize = () => {
      if (active) for (const data of mixedExpressionMessages(expressionRef.current, mixRef.current)) void send(data).catch(() => undefined);
    };
    drumEngine.onBeforeStart = initialize;
    return () => { if (drumEngine.onBeforeStart === initialize) drumEngine.onBeforeStart = null; };
  }, [active, send]);
  const changeExpression = useCallback((group: ExpressionGroup, value: number) => {
    expressionMessages(group, value); // Validate even when inaudible.
    const messages = expressionMessages(group, expressionAudible(group, mixRef.current) ? value : 0);
    expressionRef.current = { ...expressionRef.current, [group]: value };
    setExpression(expressionRef.current);
    if (active) for (const data of messages) void send(data).catch(() => undefined);
  }, [active, send]);
  const toggleExpression = useCallback((group: ExpressionGroup, kind: 'mute') => {
    const old = mixRef.current;
    const next = { ...old, [kind]: { ...old[kind], [group]: !old[kind][group] } };
    mixRef.current = next; setExpressionMix(next);
    // Re-send the touched strip even if the effective value stays zero (mute takes priority).
    if (active) for (const g of EXPRESSION_GROUPS) {
      if (g === group || expressionAudible(g,old) !== expressionAudible(g,next))
        for (const data of expressionMessages(g, expressionAudible(g,next) ? expressionRef.current[g] : 0)) void send(data).catch(() => undefined);
    }
  }, [active,send]);
  return {supported,ports,active,selected,select,scan,open,close:disconnect,send,expression,changeExpression,expressionMix,toggleExpression};
}