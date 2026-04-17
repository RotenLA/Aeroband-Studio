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
import { ArrowLeft, ArrowRight, X } from "lucide-react";

type Props = {
  supported: boolean;
  connected: boolean;
  onConnect: (baud: number) => void;
  onDisconnect: () => void;
  onSend: (cmd: string) => void;
  // ordered list of algo IDs currently enabled on Tile 1 (signal-chain order)
  tile1Order: number[];
  setTile1Order: (next: number[]) => void;
  // Tile 0 fixed 3 slots, each true/false (index 0 = slot1, etc.)
  tile0Slots: [boolean, boolean, boolean];
  setTile0Slots: (next: [boolean, boolean, boolean]) => void;
};

const BAUDS = [115200, 230400, 9600, 19200, 38400, 57600];

export function ConnectionBar({
  supported,
  connected,
  onConnect,
  onDisconnect,
  onSend,
  tile1Order,
  setTile1Order,
  tile0Slots,
  setTile0Slots,
}: Props) {
  const [baud, setBaud] = useState(115200);

  const toggleTile1 = (id: number) => {
    if (tile1Order.includes(id)) {
      setTile1Order(tile1Order.filter((x) => x !== id));
    } else {
      setTile1Order([...tile1Order, id]);
    }
  };

  const moveTile1 = (idx: number, dir: -1 | 1) => {
    const j = idx + dir;
    if (j < 0 || j >= tile1Order.length) return;
    const next = tile1Order.slice();
    [next[idx], next[j]] = [next[j], next[idx]];
    setTile1Order(next);
  };

  const removeTile1 = (idx: number) => {
    setTile1Order(tile1Order.filter((_, i) => i !== idx));
  };

  const sendTile1 = () => {
    if (tile1Order.length === 0) {
      onSend("CD1ABEF00=0");
      return;
    }
    onSend(`CD1ABEF0${tile1Order.length}=${tile1Order.join(" ")}`);
  };

  const sendTile0 = () => {
    const slots = [
      tile0Slots[0] ? 1 : 0,
      tile0Slots[1] ? 2 : 0,
      tile0Slots[2] ? 3 : 0,
    ];
    if (!slots.some((s) => s !== 0)) {
      onSend("CD0ABEF00=0");
    } else {
      onSend(`CD0ABEF03=${slots.join(" ")}`);
    }
  };

  const setSlot = (i: 0 | 1 | 2, v: boolean) => {
    const next = [...tile0Slots] as [boolean, boolean, boolean];
    next[i] = v;
    setTile0Slots(next);
  };

  const algoName = (id: number) =>
    TILE1_ALGOS.find((a) => a.id === id)?.name ?? `#${id}`;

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
          <Button size="sm" disabled={!supported} onClick={() => onConnect(baud)}>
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

      <div className="grid grid-cols-1 md:grid-cols-2 gap-3 px-4 pb-3">
        {/* Tile 1 — ordered signal chain */}
        <div className="rounded-md border border-border bg-background/40 p-3">
          <div className="flex items-center justify-between mb-2">
            <div className="text-xs font-bold tracking-widest text-[hsl(var(--knob-glow))]">
              TILE 1 SIGNAL CHAIN (CD1ABEF…)
            </div>
            <Button size="sm" variant="outline" onClick={sendTile1}>
              Send
            </Button>
          </div>

          {/* Ordered chain (click to remove, arrows to reorder) */}
          {tile1Order.length > 0 ? (
            <div className="flex flex-wrap items-center gap-1.5 mb-2 p-2 rounded bg-background/60 border border-border/60">
              {tile1Order.map((id, idx) => (
                <div key={id} className="flex items-center gap-1">
                  <div className="flex items-center gap-1 px-2 py-1 rounded border border-[hsl(var(--knob-glow))] bg-[hsl(var(--knob-glow)/0.2)]">
                    <span className="text-[10px] font-mono opacity-70">{idx + 1}</span>
                    <span className="text-[11px] font-mono font-bold">
                      {id}: {algoName(id)}
                    </span>
                    <button
                      type="button"
                      onClick={() => moveTile1(idx, -1)}
                      disabled={idx === 0}
                      className="ml-1 disabled:opacity-30 hover:text-[hsl(var(--knob-glow))]"
                      title="Move left"
                    >
                      <ArrowLeft className="h-3 w-3" />
                    </button>
                    <button
                      type="button"
                      onClick={() => moveTile1(idx, 1)}
                      disabled={idx === tile1Order.length - 1}
                      className="disabled:opacity-30 hover:text-[hsl(var(--knob-glow))]"
                      title="Move right"
                    >
                      <ArrowRight className="h-3 w-3" />
                    </button>
                    <button
                      type="button"
                      onClick={() => removeTile1(idx)}
                      className="hover:text-destructive"
                      title="Remove"
                    >
                      <X className="h-3 w-3" />
                    </button>
                  </div>
                  {idx < tile1Order.length - 1 && (
                    <span className="text-muted-foreground text-xs">→</span>
                  )}
                </div>
              ))}
            </div>
          ) : (
            <div className="text-[11px] font-mono text-muted-foreground mb-2 px-2 py-2 rounded bg-background/60 border border-border/60">
              No algorithms — will send CD1ABEF00=0
            </div>
          )}

          {/* Picker */}
          <div className="flex flex-wrap gap-1.5">
            {TILE1_ALGOS.map((a) => {
              const on = tile1Order.includes(a.id);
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

        {/* Tile 0 — fixed 3 slots */}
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
            {TILE0_SLOTS.map((slot, i) => {
              const v = tile0Slots[i];
              return (
                <button
                  key={slot.slot}
                  type="button"
                  onClick={() => setSlot(i as 0 | 1 | 2, !v)}
                  className={cn(
                    "px-2 py-1 rounded text-[11px] font-mono border transition-colors",
                    v
                      ? "border-[hsl(var(--knob-glow))] bg-[hsl(var(--knob-glow)/0.2)] text-foreground"
                      : "border-border bg-background/60 text-muted-foreground hover:text-foreground",
                  )}
                >
                  {slot.slot}: {slot.name}
                </button>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
}
