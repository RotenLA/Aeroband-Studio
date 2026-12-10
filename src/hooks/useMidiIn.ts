import { useCallback, useEffect, useRef, useState } from 'react';

type Port = { id: string; name: string };
type MidiInputLike = { id: string; name?: string | null; onmidimessage: ((e: { data: Uint8Array }) => void) | null };
type AccessLike = { inputs: Map<string, MidiInputLike>; onstatechange: (() => void) | null };
const KEY = 'aeroband.midiIn';

/** Web MIDI input: list ports, open one, forward its messages. */
export function useMidiIn(onMessage: (data: Uint8Array) => void) {
  const [supported, setSupported] = useState(false);
  const [ports, setPorts] = useState<Port[]>([]);
  const [active, setActive] = useState<string | null>(null);
  const accessRef = useRef<AccessLike | null>(null);
  const cb = useRef(onMessage); cb.current = onMessage;
  useEffect(() => { setSupported(typeof navigator !== 'undefined' && 'requestMIDIAccess' in navigator); }, []);

  const refresh = useCallback(() => {
    const a = accessRef.current; if (!a) return;
    setPorts(Array.from(a.inputs.values()).map(p => ({ id: p.id, name: p.name ?? p.id })));
  }, []);
  const ensure = useCallback(async () => {
    if (accessRef.current) return accessRef.current;
    const nav = navigator as unknown as { requestMIDIAccess: () => Promise<AccessLike> };
    const a = await nav.requestMIDIAccess();
    accessRef.current = a; a.onstatechange = refresh; refresh();
    return a;
  }, [refresh]);
  const open = useCallback(async (id: string) => {
    const a = await ensure();
    a.inputs.forEach(p => { p.onmidimessage = null; });
    const p = a.inputs.get(id); if (!p) throw new Error('找不到该 MIDI 输入口');
    p.onmidimessage = e => cb.current(e.data);
    setActive(id); try { localStorage.setItem(KEY, p.name ?? id); } catch { /* ignore */ }
  }, [ensure]);
  const close = useCallback(() => {
    accessRef.current?.inputs.forEach(p => { p.onmidimessage = null; }); setActive(null);
  }, []);
  /** Load the port list and reopen the last used port when it is present. */
  const scan = useCallback(async () => {
    const a = await ensure();
    let last: string | null = null; try { last = localStorage.getItem(KEY); } catch { /* ignore */ }
    const hit = Array.from(a.inputs.values()).find(p => (p.name ?? p.id) === last);
    if (hit && !active) await open(hit.id);
  }, [ensure, open, active]);
  return { supported, ports, active, open, close, scan };
}
