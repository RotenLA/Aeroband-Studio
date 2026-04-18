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
import { ArrowLeft, ArrowRight, Plug, Power, X, Send } from "lucide-react";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";

type Props = {
  supported: boolean;
  connected: boolean;
  onConnect: (baud: number) => void;
  onDisconnect: () => void;
  onSend: (cmd: string) => void;
  tile1Order: number[];
  setTile1Order: (next: number[]) => void;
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
    <div className="bg-card/40 backdrop-blur-md">
      {/* Row 1: brand + connection — 48px compact bar */}
      <div className="h-12 px-4 flex items-center gap-3 border-b border-border/60">
        <div className="flex items-center gap-2">
          <div
            className="h-6 w-6 rounded-md grid place-items-center"
            style={{
              background:
                "linear-gradient(135deg, var(--primary), color-mix(in oklab, var(--primary) 60%, hsl(var(--knob-glow))))",
              boxShadow:
                "0 0 14px color-mix(in oklab, var(--primary) 50%, transparent)",
            }}
          >
            <span className="text-[10px] font-bold text-white">X</span>
          </div>
          <h1 className="text-sm font-bold tracking-[0.18em] text-foreground">
            XMOS<span className="text-muted-foreground/70 font-normal mx-1.5">·</span>
            <span className="text-[hsl(var(--knob-glow))]">CONSOLE</span>
          </h1>
        </div>

        <div className="h-5 w-px bg-border/70" />

        <div className="flex items-center gap-2">
          <span
            className={cn(
              "h-2 w-2 rounded-full transition-all",
              connected
                ? "bg-emerald-400 shadow-[0_0_10px_hsl(142_76%_45%)]"
                : supported
                  ? "bg-muted-foreground/40"
                  : "bg-amber-500/70",
            )}
          />
          <span className="text-[11px] font-mono uppercase tracking-widest text-muted-foreground">
            {connected ? "Online" : supported ? "Offline" : "No Web Serial"}
          </span>
        </div>

        <Select value={String(baud)} onValueChange={(v) => setBaud(Number(v))}>
          <SelectTrigger className="w-[110px] h-7 text-[11px] font-mono">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {BAUDS.map((b) => (
              <SelectItem key={b} value={String(b)} className="text-xs font-mono">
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
            className="h-7 text-[11px] font-mono"
          >
            <Plug className="h-3 w-3 mr-1" /> Connect
          </Button>
        ) : (
          <Button
            size="sm"
            variant="destructive"
            onClick={onDisconnect}
            className="h-7 text-[11px] font-mono"
          >
            <Power className="h-3 w-3 mr-1" /> Disconnect
          </Button>
        )}

        <div className="ml-auto text-[10px] font-mono uppercase tracking-widest text-muted-foreground/70">
          v0.6 · Web Serial
        </div>
      </div>

      {/* Row 2: workbench chips — Tile 1 chain + Tile 0 slots, all in 56px */}
      <div className="px-4 py-2 flex items-center gap-3 flex-wrap">
        {/* Tile 1 chain */}
        <ChipSection
          label="TILE 1"
          accent="primary"
          extra={
            <Popover>
              <PopoverTrigger asChild>
                <button className="text-[10px] font-mono px-2 py-0.5 rounded border border-border/70 hover:border-primary/70 hover:text-primary transition-colors">
                  + Add
                </button>
              </PopoverTrigger>
              <PopoverContent className="w-72 p-2" align="start">
                <div className="text-[10px] font-mono uppercase tracking-widest text-muted-foreground mb-2">
                  Tile 1 algorithms
                </div>
                <div className="flex flex-wrap gap-1">
                  {TILE1_ALGOS.map((a) => {
                    const on = tile1Order.includes(a.id);
                    return (
                      <button
                        key={a.id}
                        type="button"
                        onClick={() => toggleTile1(a.id)}
                        className={cn(
                          "px-2 py-1 rounded text-[11px] font-mono border transition-all",
                          on
                            ? "border-primary bg-primary/20 text-foreground"
                            : "border-border bg-background/60 text-muted-foreground hover:text-foreground hover:border-primary/50",
                        )}
                      >
                        {a.name}
                      </button>
                    );
                  })}
                </div>
              </PopoverContent>
            </Popover>
          }
          onSend={sendTile1}
        >
          {tile1Order.length === 0 ? (
            <span className="text-[10px] font-mono text-muted-foreground/70 italic px-1">
              empty chain
            </span>
          ) : (
            tile1Order.map((id, idx) => (
              <div key={id} className="flex items-center">
                <div className="flex items-center gap-1 px-1.5 py-0.5 rounded-md border border-primary/60 bg-primary/15 text-[11px] font-mono">
                  <span className="opacity-50 text-[9px]">{idx + 1}</span>
                  <span className="font-semibold">{algoName(id)}</span>
                  <button
                    type="button"
                    onClick={() => moveTile1(idx, -1)}
                    disabled={idx === 0}
                    className="ml-0.5 disabled:opacity-30 hover:text-primary"
                    title="Move left"
                  >
                    <ArrowLeft className="h-2.5 w-2.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => moveTile1(idx, 1)}
                    disabled={idx === tile1Order.length - 1}
                    className="disabled:opacity-30 hover:text-primary"
                    title="Move right"
                  >
                    <ArrowRight className="h-2.5 w-2.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => removeTile1(idx)}
                    className="hover:text-destructive"
                    title="Remove"
                  >
                    <X className="h-2.5 w-2.5" />
                  </button>
                </div>
                {idx < tile1Order.length - 1 && (
                  <span className="text-[hsl(var(--signal))]/60 text-[10px] mx-0.5">
                    →
                  </span>
                )}
              </div>
            ))
          )}
        </ChipSection>

        <div className="h-6 w-px bg-border/60" />

        {/* Tile 0 slots */}
        <ChipSection label="TILE 0" accent="amber" onSend={sendTile0}>
          {TILE0_SLOTS.map((slot, i) => {
            const v = tile0Slots[i];
            return (
              <button
                key={slot.slot}
                type="button"
                onClick={() => setSlot(i as 0 | 1 | 2, !v)}
                className={cn(
                  "px-2 py-0.5 rounded-md text-[11px] font-mono border transition-all",
                  v
                    ? "border-[hsl(var(--knob-glow))] bg-[hsl(var(--knob-glow)/0.18)] text-foreground"
                    : "border-border bg-background/60 text-muted-foreground hover:text-foreground hover:border-[hsl(var(--knob-glow)/0.6)]",
                )}
              >
                {slot.name}
              </button>
            );
          })}
        </ChipSection>

        {!supported && (
          <span className="ml-auto text-[10px] font-mono text-amber-400">
            Use Chrome/Edge — offline mode (commands logged only)
          </span>
        )}
      </div>
    </div>
  );
}

function ChipSection({
  label,
  accent,
  children,
  onSend,
  extra,
}: {
  label: string;
  accent: "primary" | "amber";
  children: React.ReactNode;
  onSend: () => void;
  extra?: React.ReactNode;
}) {
  const accentClass =
    accent === "primary"
      ? "text-primary"
      : "text-[hsl(var(--knob-glow))]";
  return (
    <div className="flex items-center gap-1.5">
      <span className={cn("text-[10px] font-mono font-bold tracking-[0.2em]", accentClass)}>
        {label}
      </span>
      <div className="flex items-center gap-1 flex-wrap min-h-[24px]">
        {children}
      </div>
      {extra}
      <button
        type="button"
        onClick={onSend}
        title="Send chain command"
        className="h-6 px-2 rounded-md border border-border/70 hover:border-[hsl(var(--signal))] hover:text-[hsl(var(--signal))] text-[10px] font-mono transition-colors flex items-center gap-1"
      >
        <Send className="h-2.5 w-2.5" /> Send
      </button>
    </div>
  );
}
