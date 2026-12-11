import { useCallback, useEffect, useRef, useState } from 'react';
import { hasNativeHost, nativeCall, onNativeEvent } from '@/lib/nativeSerial';

type Port = { id: string; name: string };
type MidiInputLike = { id: string; name?: string | null; onmidimessage: ((e: { data: Uint8Array }) => void) | null };
type AccessLike = { inputs: Map<string, MidiInputLike>; onstatechange: (() => void) | null };
const KEY = 'aeroband.midiIn';

/** One MIDI input source: the desktop host's native MIDI (CoreMIDI/WinMM, no permission prompt) or Web MIDI in browsers. */
interface Source { list(): Promise<Port[]>; open(id: string): Promise<void>; close(): void }

function nativeSource(emit: (d: Uint8Array) => void): Source {
  onNativeEvent('midiIn', d => { if (Array.isArray(d)) emit(Uint8Array.from(d as number[])); });
  return {
    list: async () => {
      const rows = await nativeCall('midiList');
      return Array.isArray(rows) ? rows.map(r => { const o = r as { id?: string; name?: string }; return { id: String(o.id ?? ''), name: String(o.name ?? o.id ?? '') }; }).filter(p => p.id) : [];
    },
    open: async id => { await nativeCall('midiOpen', id); },
    close: () => { void nativeCall('midiClose').catch(() => undefined); },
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
    close: () => { access?.inputs.forEach(p => { p.onmidimessage = null; }); },
  };
}

/** MIDI input: list ports, open one, forward its messages. Nothing is requested until scan/open is called. */
export function useMidiIn(onMessage: (data: Uint8Array) => void) {
  const [supported, setSupported] = useState(false);
  const [ports, setPorts] = useState<Port[]>([]);
  const [active, setActive] = useState<string | null>(null);
  const cb = useRef(onMessage); cb.current = onMessage;
  const src = useRef<Source | null>(null);
  const refresh = useCallback(async () => { if (src.current) setPorts(await src.current.list()); }, []);
  useEffect(() => {
    const emit = (d: Uint8Array) => cb.current(d);
    if (hasNativeHost()) src.current = nativeSource(emit);
    else if (typeof navigator !== 'undefined' && 'requestMIDIAccess' in navigator) src.current = webSource(emit, () => { void refresh(); });
    setSupported(!!src.current);
  }, [refresh]);

  const open = useCallback(async (id: string) => {
    const s = src.current; if (!s) throw new Error('此环境不支持 MIDI');
    await s.open(id);
    const name = ports.find(p => p.id === id)?.name ?? id;
    setActive(id); try { localStorage.setItem(KEY, name); } catch { /* ignore */ }
  }, [ports]);
  const close = useCallback(() => { src.current?.close(); setActive(null); }, []);
  /** Load the port list and reopen the last used port when it is present. */
  const scan = useCallback(async () => {
    const s = src.current; if (!s) throw new Error('此环境不支持 MIDI');
    const list = await s.list(); setPorts(list);
    let last: string | null = null; try { last = localStorage.getItem(KEY); } catch { /* ignore */ }
    const hit = list.find(p => p.name === last);
    if (hit && !active) { await s.open(hit.id); setActive(hit.id); }
  }, [active]);
  return { supported, ports, active, open, close, scan };
}
