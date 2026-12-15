/** Device preferences do not open ports; only an explicit user action does. */
export type MidiPort = { id: string; name: string };
export function rememberedMidiPort(ports: MidiPort[], key: string): string {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return '';
    let saved: { id?: string; name?: string };
    try { saved = JSON.parse(raw); } catch { saved = { name: raw }; }
    return ports.find(p => p.id === saved?.id)?.id ?? ports.find(p => p.name === saved?.name)?.id ?? '';
  } catch { return ''; }
}
export function rememberMidiPort(ports: MidiPort[], key: string, id: string) {
  const port = ports.find(p => p.id === id);
  if (port) try { localStorage.setItem(key, JSON.stringify(port)); } catch { /* preference storage unavailable */ }
}
export type MidiOutputPort = { id: string; name?: string | null; open(): Promise<unknown>; close(): Promise<unknown>; send(data: number[], timestamp?: number): void; clear?: () => void };
/** Some Web MIDI hosts omit clear; cleanup must still release notes and close. */
export async function closeMidiOutput(port: MidiOutputPort) {
  try {
    if (typeof port.clear === 'function') port.clear();
    for (let ch = 0; ch < 16; ch++) for (const cc of [64, 123]) port.send([0xB0 | ch, cc, 0]);
  } finally { await port.close(); }
}
