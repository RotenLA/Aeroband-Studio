/** Captured OP05/CMD09 exchange; its firmware meaning is not verified. */
export function startUsbProbe(
  request: () => Promise<Uint8Array | null>,
  active: () => boolean,
  log: (text: string) => void,
  interval = 4000,
) {
  let stopped = false, busy = false;
  const tick = async () => {
    if (stopped || busy || !active()) return;
    busy = true;
    try {
      const bytes = await request();
      if (stopped || !active() || bytes === null) return;
      log(`USB probe OP05 CMD09 RX [${Array.from(bytes,b=>b.toString(16).padStart(2,'0').toUpperCase()).join(' ')}]`);
    } catch (error) {
      if (!stopped && active()) log(`USB probe OP05 CMD09: ${String(error)}`);
    } finally { busy = false; }
  };
  const timer = setInterval(() => { void tick(); }, interval);
  return () => { stopped = true; clearInterval(timer); };
}