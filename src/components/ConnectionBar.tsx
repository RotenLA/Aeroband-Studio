import { useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  TILE0_SLOTS,
  TILE1_ALGOS,
  TILE1_ALGO_PAGES,
  EFFECT_PAGES,
  BUS_SLOT_ALGOIDS,
  CHAIN_TILE,
  BUS_TILE,
  CHAIN_MAX_SLOTS,
  cmdSetSlotAlgoSelect,
  cmdSetSlotEnable,
} from "@/config/effects";
import { isExclusiveAlgo } from "@/config/categories";
import { cn } from "@/lib/utils";
import { MUSIC_MODE_NAMES, MANUAL_MODE, TILE0_MODES, type Tile0Mode } from "@/lib/protocol/xmos";
import { ArrowLeft, ArrowRight, Plug, Power, X, GripVertical, RefreshCw } from "lucide-react";

type Props = {
  supported: boolean;
  connected: boolean;
  onConnect: (baud: number) => void;
  onDisconnect: () => void;
  onSync: () => void;
  syncing: boolean;
  /** current device music mode (0=manual), null when unknown */
  musicMode: number | null;
  tile0Mode: Tile0Mode;
  onTile0Mode: (m: Tile0Mode) => void;
  onManualMode: () => void;
  onSend: (cmd: string) => void;
  tile1Order: number[];
  setTile1Order: (next: number[]) => void;
  tile0Slots: [boolean, boolean, boolean];
  setTile0Slots: (next: [boolean, boolean, boolean]) => void;
  /** active model per exclusive category (algoId → page id) */
  activeModel: Record<number, string>;
};

const BAUDS = [9600, 19200, 38400, 57600, 115200, 230400, 460800, 921600, 1000000, 1500000, 2000000];

const PAGE_BY_ID = new Map(EFFECT_PAGES.map((p) => [p.id, p]));

// Compute the algoId at each chain slot, given the order + active models.
function chainSlotAlgoIds(order: number[], activeModel: Record<number, string>): number[] {
  return order.map((catId) => {
    const ids = TILE1_ALGO_PAGES[catId] ?? [];
    if (ids.length === 0) return 0;
    const activePid =
      isExclusiveAlgo(catId) && ids.length > 1 ? activeModel[catId] ?? ids[0] : ids[0];
    return PAGE_BY_ID.get(activePid)?.algoId ?? 0;
  });
}

// Push the full chain definition (slot_algo_select + per-slot enable).
function buildChainCmds(order: number[], activeModel: Record<number, string>): string[] {
  const algoIds = chainSlotAlgoIds(order, activeModel);
  const cmds: string[] = [cmdSetSlotAlgoSelect(CHAIN_TILE, algoIds)];
  for (let s = 0; s < CHAIN_MAX_SLOTS; s++) {
    cmds.push(cmdSetSlotEnable(CHAIN_TILE, s, s < order.length));
  }
  return cmds;
}

// Push the bus tile (always slot select + per-slot enable).
function buildBusCmds(slots: [boolean, boolean, boolean]): string[] {
  return [
    cmdSetSlotAlgoSelect(BUS_TILE, BUS_SLOT_ALGOIDS),
    cmdSetSlotEnable(BUS_TILE, 0, slots[0]),
    cmdSetSlotEnable(BUS_TILE, 1, slots[1]),
    cmdSetSlotEnable(BUS_TILE, 2, slots[2]),
  ];
}

export function ConnectionBar({
  supported,
  connected,
  onConnect,
  onDisconnect,
  onSync,
  syncing,
  musicMode,
  tile0Mode,
  onTile0Mode,
  onManualMode,
  onSend,
  tile1Order,
  setTile1Order,
  tile0Slots,
  setTile0Slots,
  activeModel,
}: Props) {
  const [baud, setBaud] = useState(921600);
  const [dragIdx, setDragIdx] = useState<number | null>(null);
  const [dragOverIdx, setDragOverIdx] = useState<number | null>(null);
  const dragSrc = useRef<number | null>(null);

  const commitTile1 = (next: number[]) => {
    setTile1Order(next);

  };

  const commitTile0 = (next: [boolean, boolean, boolean]) => {
    setTile0Slots(next);

  };

  const TILE1_MAX = 5;
  const toggleTile1 = (id: number) => {
    if (tile1Order.includes(id)) {
      commitTile1(tile1Order.filter((x) => x !== id));
    } else {
      if (tile1Order.length >= TILE1_MAX) return;
      commitTile1([...tile1Order, id]);
    }
  };

  const moveTile1 = (idx: number, dir: -1 | 1) => {
    const j = idx + dir;
    if (j < 0 || j >= tile1Order.length) return;
    const next = tile1Order.slice();
    [next[idx], next[j]] = [next[j], next[idx]];
    commitTile1(next);
  };

  const removeTile1 = (idx: number) => {
    commitTile1(tile1Order.filter((_, i) => i !== idx));
  };

  const setSlot = (i: 0 | 1 | 2, v: boolean) => {
    const next = [...tile0Slots] as [boolean, boolean, boolean];
    next[i] = v;
    commitTile0(next);
  };

  // ---------- Drag reorder ----------
  const onDragStart = (idx: number) => (e: React.DragEvent) => {
    dragSrc.current = idx;
    setDragIdx(idx);
    e.dataTransfer.effectAllowed = "move";
    // Firefox needs setData to start drag
    e.dataTransfer.setData("text/plain", String(idx));
  };
  const onDragOverChip = (idx: number) => (e: React.DragEvent) => {
    e.preventDefault();
    e.dataTransfer.dropEffect = "move";
    if (dragOverIdx !== idx) setDragOverIdx(idx);
  };
  const onDropChip = (idx: number) => (e: React.DragEvent) => {
    e.preventDefault();
    const from = dragSrc.current;
    setDragIdx(null);
    setDragOverIdx(null);
    dragSrc.current = null;
    if (from === null || from === idx) return;
    const next = tile1Order.slice();
    const [moved] = next.splice(from, 1);
    next.splice(idx, 0, moved);
    commitTile1(next);
  };
  const onDragEnd = () => {
    setDragIdx(null);
    setDragOverIdx(null);
    dragSrc.current = null;
  };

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

        <Button size="sm" variant="outline" disabled={!connected || syncing} onClick={onSync} className="h-7 text-xs">
          <RefreshCw className="h-3 w-3 mr-1" />{syncing ? "读取中…" : "从设备读取"}
        </Button>
        <label className="flex items-center gap-1 text-xs text-muted-foreground">
          Tile 0 通道
          <select aria-label="Tile 0 通道" value={tile0Mode} onChange={e=>onTile0Mode(e.target.value as Tile0Mode)} className="h-7 rounded-md border border-border bg-background px-2 text-xs text-foreground">
            {TILE0_MODES.map(m=><option key={m.id} value={m.id}>{m.label}</option>)}
          </select>
        </label>
        <Button size="sm" variant={musicMode === MANUAL_MODE ? "secondary" : "outline"} disabled={!connected || syncing || musicMode === MANUAL_MODE} onClick={onManualMode} className="h-7 text-xs">
          {musicMode === MANUAL_MODE ? "已在手动挡" : "切到手动挡"}
        </Button>
        {connected && (
          <span className="text-[10px] font-mono text-muted-foreground">
            模式：{musicMode === null ? "未知" : (MUSIC_MODE_NAMES[musicMode] ?? `#${musicMode}`)}
          </span>
        )}
        <div className="ml-auto text-[10px] font-mono uppercase tracking-widest text-muted-foreground/70">
          v1.1 · AG02 OP 0x03
        </div>
      </div>

      {/* Row 2: TILE 0 — full algo palette as inline togglable chips */}
      <div className="px-4 py-1.5 flex items-start gap-3 border-b border-border/40">
        <span className="text-[10px] font-mono font-bold tracking-[0.2em] text-primary mt-1.5 shrink-0">
          TILE 0
        </span>
        <div className="flex flex-wrap items-center gap-1 flex-1 min-w-0">
          {TILE1_ALGOS.map((a) => {
            const orderIdx = tile1Order.indexOf(a.id);
            const on = orderIdx >= 0;
            const atMax = !on && tile1Order.length >= TILE1_MAX;
            return (
              <button
                key={a.id}
                type="button"
                onClick={() => toggleTile1(a.id)}
                disabled={atMax}
                className={cn(
                  "px-2 py-0.5 rounded-md text-[11px] font-mono border transition-all",
                  on
                    ? "border-primary bg-primary/20 text-foreground"
                    : "border-border bg-background/60 text-muted-foreground hover:text-foreground hover:border-primary/50",
                  atMax && "opacity-40 cursor-not-allowed hover:text-muted-foreground hover:border-border",
                )}
                title={
                  on
                    ? `Click to remove ${a.name}`
                    : atMax
                      ? `Max ${TILE1_MAX} algorithms — remove one first`
                      : `Click to add ${a.name}`
                }
              >
                {on && (
                  <span className="opacity-50 text-[9px] mr-1 tabular-nums">
                    {orderIdx + 1}
                  </span>
                )}
                {a.name}
              </button>
            );
          })}
          <span className="ml-1 text-[9px] font-mono text-muted-foreground/60 tabular-nums">
            {tile1Order.length}/{TILE1_MAX}
          </span>
        </div>
      </div>

      {/* Row 3: TILE 1 ordered chain (drag/arrow reorder) + TILE 0 slots */}
      <div className="px-4 py-1.5 flex items-center gap-3 flex-wrap">
        <span className="text-[10px] font-mono font-bold tracking-[0.2em] text-primary shrink-0">
          CHAIN
        </span>
        <div className="flex items-center gap-1 flex-wrap min-h-[26px] flex-1 min-w-0">
          {tile1Order.length === 0 ? (
            <span className="text-[10px] font-mono text-muted-foreground/70 italic px-1">
              empty — click any algorithm above to add
            </span>
          ) : (
            tile1Order.map((id, idx) => {
              const a = TILE1_ALGOS.find((x) => x.id === id);
              const isDragging = dragIdx === idx;
              const isOver = dragOverIdx === idx && dragIdx !== null && dragIdx !== idx;
              return (
                <div key={id} className="flex items-center">
                  <div
                    draggable
                    onDragStart={onDragStart(idx)}
                    onDragOver={onDragOverChip(idx)}
                    onDrop={onDropChip(idx)}
                    onDragEnd={onDragEnd}
                    className={cn(
                      "flex items-center gap-1 px-1.5 py-0.5 rounded-md border text-[11px] font-mono transition-all cursor-grab active:cursor-grabbing select-none",
                      "border-primary/60 bg-primary/15",
                      isDragging && "opacity-40",
                      isOver && "ring-2 ring-[hsl(var(--signal))] ring-offset-1 ring-offset-background",
                    )}
                    title="Drag to reorder"
                  >
                    <GripVertical className="h-3 w-3 opacity-50" />
                    <span className="opacity-50 text-[9px] tabular-nums">
                      {idx + 1}
                    </span>
                    <span className="font-semibold">{a?.name ?? (id === 0 ? "Bypass" : `#${id}`)}</span>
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
              );
            })
          )}
        </div>

        <div className="h-6 w-px bg-border/60" />

        <span className="text-[10px] font-mono font-bold tracking-[0.2em] text-[hsl(var(--knob-glow))] shrink-0">
          TILE 1
        </span>
        <div className="flex items-center gap-1">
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
        </div>

        {!supported && (
          <span className="ml-auto text-[10px] font-mono text-amber-400">
            Use Chrome/Edge — offline mode (commands logged only)
          </span>
        )}
      </div>
    </div>
  );
}
