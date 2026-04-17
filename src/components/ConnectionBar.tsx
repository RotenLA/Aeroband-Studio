import { useState } from "react";
import { Button } from "@/components/ui/button";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { TILE0_SLOTS, TILE1_ALGOS } from "@/config/effects";
import { cn } from "@/lib/utils";

type Props = {
  supported: boolean;
  connected: boolean;
  onConnect: (baud: number) => void;
  onDisconnect: () => void;
  onSend: (cmd: string) => void;
};

const BAUDS = [115200, 230400, 9600, 19200, 38400, 57600];

export function ConnectionBar({
  supported,
  connected,
  onConnect,
  onDisconnect,
  onSend,
}: Props) {
  const [baud, setBaud] = useState(115200);

  // Tile1 multi-select algo IDs
  const [tile1Algos, setTile1Algos] = useState<number[]>([]);
  // Tile0 fixed 3 slots
  const [tile0Slot1, setTile0Slot1] = useState(false);
  const [tile0Slot2, setTile0Slot2] = useState(false);
  const [tile0Slot3, setTile0Slot3] = useState(false);

  const toggleTile1 = (id: number) =>
    setTile1Algos((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id],
    );

  const sendTile1 = () => {
    if (tile1Algos.length === 0) {
      onSend("CD1ABEF00=0");
      return;
    }
    const n = tile1Algos.length;
    const ids = tile1Algos.join(" ");
    onSend(`CD1ABEF0${n}=${ids}`);
  };

  const sendTile0 = () => {
    const slots = [tile0Slot1 ? 1 : 0, tile0Slot2 ? 2 : 0, tile0Slot3 ? 3 : 0];
    const anyOn = slots.some((s) => s !== 0);
    if (!anyOn) {
      onSend("CD0ABEF00=0");
    } else {
      onSend(`CD0ABEF03=${slots.join(" ")}`);
    }
  };

  return (
    <div className="border-b border-border bg-card/60 backdrop-blur">
      <div className="flex flex-wrap items-center gap-3 px-4 py-3">
        <div className="flex items-center gap-2">
          <div
            className={cn(
              "h-2.5 w-2.5 rounded-full",
              connected
                ? "bg-emerald-400 shadow-[0_0_8px_hsl(142_76%_45%)]"
                : "bg-muted-foreground/40",
            )}
          />
          <span className="text-xs font-mono uppercase tracking-widest">
            {connected ? "Connected" : supported ? "Disconnected" : "Web Serial unavailable"}
          </span>
        </div>

        <Select value={String(baud)} onValueChange={(v) => setBaud(Number(v))}>
          <SelectTrigger className="w-32 h-8">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {BAUDS.map((b) => (
              <SelectItem key={b} value={String(b)}>
                {b} baud
              </SelectItem>
            ))}
          </SelectContent>
        </Select>

        {!connected ? (
          <Button
            size="sm"
            disabled={!supported}
            onClick={() => onConnect(baud)}
          >
            Connect
          </Button>
        ) : (
          <Button size="sm" variant="destructive" onClick={onDisconnect}>
            Disconnect
          </Button>
        )}

        {!supported && (
          <span className="text-xs text-amber-400">
            Use Chrome/Edge desktop. Offline mode: commands only logged.
          </span>
        )}
      </div>

      {/* Algo enable panels */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-3 px-4 pb-3">
        {/* Tile 1 */}
        <div className="rounded-md border border-border bg-background/40 p-3">
          <div className="flex items-center justify-between mb-2">
            <div className="text-xs font-bold tracking-widest text-[hsl(var(--knob-glow))]">
              TILE 1 ALGORITHMS (CD1ABEF…)
            </div>
            <Button size="sm" variant="outline" onClick={sendTile1}>
              Send
            </Button>
          </div>
          <div className="flex flex-wrap gap-1.5">
            {TILE1_ALGOS.map((a) => {
              const on = tile1Algos.includes(a.id);
              return (
                <button
                  key={a.id}
                  type="button"
                  onClick={() => toggleTile1(a.id)}
                  className={cn(
                    "px-2 py-1 rounded text-[11px] font-mono border transition-colors",
                    on
                      ? "border-[hsl(var(--knob-glow))] bg-[hsl(var(--knob-glow)/0.2)] text-foreground"
                      : "border-border bg-background/60 text-muted-foreground hover:text-foreground",
                  )}
                >
                  {a.id}: {a.name}
                </button>
              );
            })}
          </div>
        </div>

        {/* Tile 0 */}
        <div className="rounded-md border border-border bg-background/40 p-3">
          <div className="flex items-center justify-between mb-2">
            <div className="text-xs font-bold tracking-widest text-[hsl(var(--knob-glow))]">
              TILE 0 SLOTS (CD0ABEF…)
            </div>
            <Button size="sm" variant="outline" onClick={sendTile0}>
              Send
            </Button>
          </div>
          <div className="flex flex-wrap gap-1.5">
            {[
              { v: tile0Slot1, set: setTile0Slot1, slot: TILE0_SLOTS[0] },
              { v: tile0Slot2, set: setTile0Slot2, slot: TILE0_SLOTS[1] },
              { v: tile0Slot3, set: setTile0Slot3, slot: TILE0_SLOTS[2] },
            ].map(({ v, set, slot }) => (
              <button
                key={slot.slot}
                type="button"
                onClick={() => set(!v)}
                className={cn(
                  "px-2 py-1 rounded text-[11px] font-mono border transition-colors",
                  v
                    ? "border-[hsl(var(--knob-glow))] bg-[hsl(var(--knob-glow)/0.2)] text-foreground"
                    : "border-border bg-background/60 text-muted-foreground hover:text-foreground",
                )}
              >
                {slot.slot}: {slot.name}
              </button>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
