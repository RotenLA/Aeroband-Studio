import { useEffect, useRef } from "react";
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

const PREFIX: Record<LogEntry["dir"], string> = {
  tx: "→",
  rx: "←",
  info: "·",
  err: "!",
};

function fmtTime(ts: number) {
  const d = new Date(ts);
  return d.toTimeString().slice(0, 8) + "." + String(d.getMilliseconds()).padStart(3, "0");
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

  return (
    <div className="border-t border-border bg-card/60 backdrop-blur">
      <div className="flex items-center justify-between px-4 py-2 border-b border-border">
        <div className="text-xs font-mono uppercase tracking-widest text-muted-foreground">
          Serial Log ({logs.length})
        </div>
        <div className="flex gap-2">
          <Button size="sm" variant="outline" onClick={copyAll}>
            Copy
          </Button>
          <Button size="sm" variant="outline" onClick={onClear}>
            Clear
          </Button>
        </div>
      </div>
      <div
        ref={ref}
        className="h-48 overflow-y-auto px-4 py-2 font-mono text-xs leading-5"
      >
        {logs.length === 0 && (
          <div className="text-muted-foreground italic">No traffic yet…</div>
        )}
        {logs.map((l) => (
          <div key={l.id} className={cn("whitespace-pre-wrap break-all", COLORS[l.dir])}>
            <span className="text-muted-foreground/70">{fmtTime(l.ts)}</span>{" "}
            <span className="font-bold">{PREFIX[l.dir]}</span> {l.text}
          </div>
        ))}
      </div>
    </div>
  );
}
