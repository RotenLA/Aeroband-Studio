import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import type { LogEntry } from "@/hooks/useSerial";
import { cn } from "@/lib/utils";

type Props = {
  logs: LogEntry[];
  onClear: () => void;
};

const COLORS: Record<LogEntry["dir"], string> = {
  tx: "text-[hsl(var(--knob-glow))]",
  rx: "text-emerald-400",
  info: "text-muted-foreground",
  err: "text-red-400",
};

const BG: Record<LogEntry["dir"], string> = {
  tx: "bg-[hsl(var(--knob-glow))]",
  rx: "bg-emerald-400",
  info: "bg-muted-foreground/50",
  err: "bg-red-400",
};

const PREFIX: Record<LogEntry["dir"], string> = {
  tx: "TX",
  rx: "RX",
  info: "··",
  err: "!!",
};

function fmtTime(ts: number) {
  const d = new Date(ts);
  return (
    d.toTimeString().slice(0, 8) +
    "." +
    String(d.getMilliseconds()).padStart(3, "0")
  );
}

// ----- Mini activity scope (rolling 30-bucket histogram of TX/RX volume) -----
function ActivityScope({ logs }: { logs: LogEntry[] }) {
  const [tick, setTick] = useState(0);
  useEffect(() => {
    const t = setInterval(() => setTick((n) => n + 1), 250);
    return () => clearInterval(t);
  }, []);

  const buckets = 30;
  const windowMs = 6000;
  const now = Date.now();
  const bin = new Array<number>(buckets).fill(0);
  for (let i = logs.length - 1; i >= 0; i--) {
    const dt = now - logs[i].ts;
    if (dt > windowMs) break;
    const idx = Math.min(buckets - 1, Math.floor(((windowMs - dt) / windowMs) * buckets));
    bin[idx] += 1;
  }
  const peak = Math.max(1, ...bin);

  return (
    <div className="flex items-end gap-[2px] h-7 px-3 py-1" data-tick={tick}>
      {bin.map((v, i) => {
        const h = Math.max(2, (v / peak) * 24);
        const lit = v > 0;
        return (
          <div
            key={i}
            className={cn(
              "w-1 rounded-sm transition-all",
              lit
                ? "bg-[hsl(var(--signal))]"
                : "bg-border/50",
            )}
            style={{
              height: h,
              boxShadow: lit
                ? "0 0 4px hsl(var(--signal) / 0.6)"
                : undefined,
            }}
          />
        );
      })}
    </div>
  );
}

export function CommandLog({ logs, onClear }: Props) {
  const ref = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (ref.current) ref.current.scrollTop = ref.current.scrollHeight;
  }, [logs]);

  const copyAll = () => {
    const text = logs
      .map((l) => `${fmtTime(l.ts)} ${PREFIX[l.dir]} ${l.text}`)
      .join("\n");
    navigator.clipboard?.writeText(text);
  };

  // simple counts for header
  const counts = logs.reduce(
    (acc, l) => {
      acc[l.dir] = (acc[l.dir] || 0) + 1;
      return acc;
    },
    {} as Record<LogEntry["dir"], number>,
  );

  return (
    <div className="flex flex-col h-full min-h-0 bg-card/40 backdrop-blur">
      {/* Header */}
      <div className="flex items-center justify-between px-3 py-2 border-b border-border/60 shrink-0">
        <div className="flex items-center gap-2">
          <span className="text-[10px] font-mono font-bold tracking-[0.2em] text-[hsl(var(--signal))]">
            SERIAL · LOG
          </span>
          <span className="text-[10px] font-mono text-muted-foreground/70 tabular-nums">
            {logs.length}
          </span>
        </div>
        <div className="flex gap-1">
          <Button size="sm" variant="outline" onClick={copyAll} className="h-6 px-2 text-[10px] font-mono">
            Copy
          </Button>
          <Button size="sm" variant="outline" onClick={onClear} className="h-6 px-2 text-[10px] font-mono">
            Clear
          </Button>
        </div>
      </div>

      {/* Scope */}
      <div className="border-b border-border/60 shrink-0">
        <ActivityScope logs={logs} />
        <div className="px-3 pb-1.5 flex items-center gap-3 text-[9px] font-mono uppercase tracking-widest text-muted-foreground/70">
          <span className="flex items-center gap-1">
            <span className="h-1.5 w-1.5 rounded-sm bg-[hsl(var(--knob-glow))]" />
            TX <span className="tabular-nums text-foreground/70">{counts.tx ?? 0}</span>
          </span>
          <span className="flex items-center gap-1">
            <span className="h-1.5 w-1.5 rounded-sm bg-emerald-400" />
            RX <span className="tabular-nums text-foreground/70">{counts.rx ?? 0}</span>
          </span>
          <span className="flex items-center gap-1">
            <span className="h-1.5 w-1.5 rounded-sm bg-red-400" />
            ERR <span className="tabular-nums text-foreground/70">{counts.err ?? 0}</span>
          </span>
          <span className="ml-auto text-[8px]">6s rolling</span>
        </div>
      </div>

      {/* Log body */}
      <div
        ref={ref}
        className="flex-1 min-h-0 overflow-y-auto px-3 py-2 font-mono text-[11px] leading-5"
      >
        {logs.length === 0 && (
          <div className="text-muted-foreground italic text-[11px]">No traffic yet…</div>
        )}
        {logs.map((l) => (
          <div
            key={l.id}
            className={cn(
              "whitespace-pre-wrap break-all flex gap-2 py-px",
              COLORS[l.dir],
            )}
          >
            <span className={cn("inline-block w-1 shrink-0 rounded-full", BG[l.dir])} />
            <span className="text-muted-foreground/60 shrink-0 tabular-nums">{fmtTime(l.ts)}</span>
            <span className="font-bold shrink-0 opacity-80">{PREFIX[l.dir]}</span>
            <span className="min-w-0">{l.text}</span>
          </div>
        ))}
      </div>
    </div>
  );
}
