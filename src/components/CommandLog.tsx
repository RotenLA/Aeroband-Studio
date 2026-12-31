import { SettingSelect } from "@/components/ui/setting-select";
import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import type { LogEntry } from "@/hooks/useSerial";
import { GET_CATALOG, buildDebugGet } from "@/lib/protocol/getDebug";
import type { Command } from "@/lib/protocol/xmos";
import { cn } from "@/lib/utils";
import { useLanguage } from './LanguageProvider';
import { hasNativeHost } from '@/lib/nativeSerial';
import { openLogFolder } from '@/lib/diagnostics';

type Props = {
  logs: LogEntry[];
  onClear: () => void;
  connected: boolean;
  onGet: (command: Command, label: string) => Promise<void>;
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

export function CommandLog({ logs, onClear, connected, onGet }: Props) {
  const { t } = useLanguage();
  const [selected, setSelected] = useState('03-AA');
  const item = GET_CATALOG.find(i => i.id === selected);
  const [payload, setPayload] = useState('00 00');
  const [flags, setFlags] = useState(64);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [desktop, setDesktop] = useState(false);
  useEffect(() => { setDesktop(hasNativeHost()); }, []);
  const get = async () => {
    if (!item || busy || !connected) return;
    if (item.destructive && !window.confirm(t('此获取会读取埋点记录；协议说明下次读取将删除上一条记录，是否继续？'))) return;
    setError('');
    try {
      const command = buildDebugGet(item, payload, flags);
      setBusy(true);
      await onGet(command, `${item.label} (${item.id} ${item.name})`);
    } catch(e) { setError(e instanceof Error ? e.message : String(e)); }
    finally { setBusy(false); }
  };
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
          {desktop && <Button size="sm" variant="outline" onClick={() => { setError(''); void openLogFolder().catch(() => setError(t('无法打开日志文件夹'))); }} className="h-6 px-2 text-[10px] font-mono" aria-label={t('打开日志文件夹')}>{t('打开日志文件夹')}</Button>}
          <Button size="sm" variant="outline" onClick={copyAll} className="h-6 px-2 text-[10px] font-mono">
            Copy
          </Button>
          <Button size="sm" variant="outline" onClick={onClear} className="h-6 px-2 text-[10px] font-mono">
            Clear
          </Button>
        </div>
      </div>

      <div className="shrink-0 border-b border-border/60 px-3 py-2 flex flex-wrap items-center gap-2">
        <Button size="sm" variant="outline" disabled={!connected || busy || !item} onClick={() => void get()}>{busy ? '获取中…' : '获取'}</Button>
        <SettingSelect aria-label="获取内容" disabled={busy} value={selected} onChange={e => { const next = GET_CATALOG.find(i => i.id === e.target.value); if(next) { setSelected(next.id); setPayload(next.defaults); setError(''); } }} className="min-w-0 flex-1 basis-56 rounded border border-border bg-background text-foreground px-2 py-1 text-xs">
          {Array.from(new Set(GET_CATALOG.map(i=>i.group))).map(group => <optgroup key={group} label={group}>{GET_CATALOG.filter(i=>i.group===group).map(i=><option key={i.id} value={i.id}>{i.id} · {i.label}</option>)}</optgroup>)}
        </SettingSelect>
        <SettingSelect aria-label="请求 Flags" disabled={busy} value={flags} onChange={e=>setFlags(Number(e.target.value))} className="rounded border border-border bg-background text-foreground px-2 py-1 text-xs"><option value={0}>Flags 00</option><option value={64}>Flags 40 · ACK</option></SettingSelect>
        <input aria-label="请求参数 HEX" disabled={busy} value={payload} onChange={e=>setPayload(e.target.value)} placeholder="无参数" className="w-32 rounded border border-border bg-background text-foreground px-2 py-1 text-xs font-mono" />
        {item && <div className="w-full text-xs text-muted-foreground break-words whitespace-pre-wrap">{item.name} · 请求参数：{item.request || '无'}</div>}
        {error && <div role="alert" className="w-full text-xs text-destructive">{error}</div>}
      </div>
      {/* Compact counters */}
      <div className="border-b border-border/60 shrink-0 px-3 py-1.5 flex items-center gap-3 text-[9px] font-mono uppercase tracking-widest text-muted-foreground/70">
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
            <span data-language-value="" className="min-w-0">{l.dir === 'rx' || l.dir === 'tx' ? l.text : t(l.text)}</span>
          </div>
        ))}
      </div>
    </div>
  );
}
