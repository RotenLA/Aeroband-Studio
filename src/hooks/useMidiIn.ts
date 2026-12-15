import { useCallback, useEffect, useRef, useState } from 'react';
import { hasNativeHost, nativeCall, onNativeEvent } from '@/lib/nativeSerial';

import { rememberedMidiPort, rememberMidiPort, type MidiPort as Port } from '@/lib/midiPort';
type MidiInputLike = { id: string; name?: string | null; onmidimessage: ((e: { data: Uint8Array }) => void) | null };
type AccessLike = { inputs: Map<string, MidiInputLike>; onstatechange: (() => void) | null };
const KEY = 'aeroband.midiIn';

/** One MIDI input source: the desktop host's native MIDI (CoreMIDI/WinMM, no permission prompt) or Web MIDI in browsers. */
interface Source { list(): Promise<Port[]>; open(id: string): Promise<void>; close(): Promise<void> }

function nativeSource(emit: (d: Uint8Array) => void): Source {
  onNativeEvent('midiIn', d => { if (Array.isArray(d)) emit(Uint8Array.from(d as number[])); });
  return {
    list: async () => {
      const rows = await nativeCall('midiList');
      return Array.isArray(rows) ? rows.map(r => { const o = r as { id?: string; name?: string }; return { id: String(o.id ?? ''), name: String(o.name ?? o.id ?? '') }; }).filter(p => p.id) : [];
    },
    open: async id => { await nativeCall('midiOpen', id); },
    close: async () => { await nativeCall('midiClose'); },
  };
}

function webSource(emit: (d: Uint8Array) => void, onChange: () => void): Source {
  let access: AccessLike | null = null;
  const ensure = async () => {
    if (access) return access;
    const nav = navigator as unknown as { requestMIDIAccess: () => Promise<AccessLike> };
    access = await nav.requestMIDIAccess(); access.onstatechange = onChange;
    return access;
  };
  return {
    list: async () => Array.from((await ensure()).inputs.values()).map(p => ({ id: p.id, name: p.name ?? p.id })),
    open: async id => {
      const a = await ensure();
      a.inputs.forEach(p => { p.onmidimessage = null; });
      const p = a.inputs.get(id); if (!p) throw new Error('找不到该 MIDI 输入口');
      p.onmidimessage = e => emit(e.data);
    },
    close: async () => { access?.inputs.forEach(p => { p.onmidimessage = null; }); },
  };
}

/** MIDI input: list ports, open one, forward its messages. Nothing is requested until scan/open is called. */
export function useMidiIn(onMessage: (data: Uint8Array) => void) {
  const [supported, setSupported] = useState(false);
  const [ports, setPorts] = useState<Port[]>([]);
  const [selected, setSelected] = useState('');
  const portsRef = useRef<Port[]>([]);
  const operations = useRef<Promise<unknown>>(Promise.resolve());
  const [active, setActive] = useState<string | null>(null);
  const cb = useRef(onMessage); cb.current = onMessage;
  const src = useRef<Source | null>(null);
  const refresh = useCallback(async () => { if (src.current) { const list=await src.current.list(); portsRef.current=list; setPorts(list); setSelected(cur=>list.some(p=>p.id===cur)?cur:rememberedMidiPort(list,KEY)); setActive(cur=>list.some(p=>p.id===cur)?cur:null); } }, []);
  useEffect(() => {
    const emit = (d: Uint8Array) => cb.current(d);
    if (hasNativeHost()) src.current = nativeSource(emit);
    else if (typeof navigator !== 'undefined' && 'requestMIDIAccess' in navigator) src.current = webSource(emit, () => { void refresh(); });
    setSupported(!!src.current);
  }, [refresh]);

  const select = useCallback((id:string) => { setSelected(id); rememberMidiPort(portsRef.current,KEY,id); },[]);
  const open = useCallback((id: string) => {
    const run=operations.current.catch(()=>undefined).then(async()=>{
      const s = src.current; if (!s) throw new Error('此环境不支持 MIDI');
      await s.close(); setActive(null); await s.open(id); setActive(id); select(id);
    }); operations.current=run; return run;
  }, [select]);
  const close = useCallback(() => {
    const run=operations.current.catch(()=>undefined).then(async()=>{await src.current?.close(); setActive(null);});
    operations.current=run; return run;
  }, []);
  /** Restore selection only; scanning never opens a MIDI device. */
  const scan = refresh;
  return { supported, ports, active, selected, select, open, close, scan };
}
