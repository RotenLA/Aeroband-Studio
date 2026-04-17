// CSS-only "device illustrations" — used as the left visual panel of DevicePanel.
// Each variant is purely decorative; styling is driven by the accent hue.

import { cn } from "@/lib/utils";
import type { DeviceMeta } from "@/config/deviceMeta";

type Props = {
  meta: DeviceMeta;
  className?: string;
};

export function DeviceArt({ meta, className }: Props) {
  const hue = meta.accentHue ?? 38;
  const accent = `hsl(${hue} 90% 55%)`;
  const accentSoft = `hsl(${hue} 60% 35% / 0.35)`;

  return (
    <div
      className={cn(
        "relative w-full aspect-square rounded-md overflow-hidden select-none",
        "bg-gradient-to-br from-[hsl(220_15%_18%)] to-[hsl(220_15%_8%)]",
        "border border-border shadow-inner",
        className,
      )}
      style={{ ["--art-accent" as string]: accent, ["--art-accent-soft" as string]: accentSoft }}
    >
      {meta.kind === "amp" && <AmpHead meta={meta} />}
      {meta.kind === "cab" && <Cabinet meta={meta} />}
      {meta.kind === "stomp" && <Stompbox meta={meta} />}
      {meta.kind === "rack-eq" && <Rack meta={meta} variant="eq" />}
      {meta.kind === "rack-comp" && <Rack meta={meta} variant="comp" />}
      {meta.kind === "rack-reverb" && <Rack meta={meta} variant="reverb" />}
      {meta.kind === "rack-delay" && <Rack meta={meta} variant="delay" />}
      {meta.kind === "modulation" && <Rack meta={meta} variant="mod" />}
      {meta.kind === "gate" && <Rack meta={meta} variant="gate" />}

      {/* faceplate label */}
      <div className="absolute left-2 right-2 bottom-2 flex items-center justify-between text-[9px] font-mono uppercase tracking-[0.2em] text-foreground/70 pointer-events-none">
        <span className="truncate">{meta.brand ?? "XMOS"}</span>
        <span className="text-[hsl(var(--knob-glow))]">●</span>
      </div>
    </div>
  );
}

/* ---------------- AMP HEAD ---------------- */
function AmpHead({ meta }: { meta: DeviceMeta }) {
  return (
    <div className="absolute inset-3 rounded-sm flex flex-col"
         style={{
           background:
             "repeating-linear-gradient(45deg, hsl(30 25% 18%) 0 4px, hsl(30 30% 14%) 4px 8px)",
         }}>
      {/* control panel */}
      <div className="h-[42%] m-2 rounded-sm border border-black/40 bg-gradient-to-b from-[hsl(45_60%_75%)] to-[hsl(45_55%_55%)] relative shadow-[inset_0_-2px_4px_rgba(0,0,0,0.3)]">
        {/* knobs row */}
        <div className="absolute inset-x-2 top-1/2 -translate-y-1/2 flex justify-between">
          {Array.from({ length: 5 }).map((_, i) => (
            <div key={i} className="w-3 h-3 rounded-full bg-gradient-to-br from-zinc-200 to-zinc-700 border border-black/40 shadow" />
          ))}
        </div>
        <div className="absolute top-1 left-2 right-2 flex justify-between text-[6px] font-mono text-black/70 uppercase">
          <span>Gain</span><span>Bass</span><span>Mid</span><span>Treble</span><span>Vol</span>
        </div>
        {/* power lamp */}
        <div className="absolute top-1 right-1 w-1.5 h-1.5 rounded-full" style={{ background: "var(--art-accent)", boxShadow: "0 0 6px var(--art-accent)" }} />
      </div>
      {/* grille cloth */}
      <div className="flex-1 m-2 rounded-sm border border-black/40 relative overflow-hidden"
           style={{
             background:
               "repeating-linear-gradient(0deg, hsl(0 0% 8%) 0 2px, hsl(0 0% 14%) 2px 4px), repeating-linear-gradient(90deg, hsl(0 0% 8%) 0 2px, hsl(0 0% 14%) 2px 4px)",
             backgroundBlendMode: "multiply",
           }}>
        <div className="absolute inset-0 opacity-40" style={{
          background: "radial-gradient(circle at 50% 50%, transparent 30%, rgba(0,0,0,0.6) 100%)",
        }} />
        <div className="absolute inset-0 flex items-center justify-center text-[10px] font-mono font-bold tracking-[0.3em]"
             style={{ color: "var(--art-accent)", textShadow: "0 0 8px var(--art-accent-soft)" }}>
          {meta.brand?.split(" ")[0]?.toUpperCase() ?? "AMP"}
        </div>
      </div>
    </div>
  );
}

/* ---------------- CABINET ---------------- */
function Cabinet({ meta }: { meta: DeviceMeta }) {
  const cfg = meta.cabConfig ?? "2x12";
  const cols = cfg === "4x12" ? 2 : cfg === "2x12" ? 2 : 1;
  const rows = cfg === "4x12" ? 2 : cfg === "2x12" ? 1 : 1;
  const total = cols * rows;
  return (
    <div className="absolute inset-3 rounded-sm p-2"
         style={{
           background:
             "repeating-linear-gradient(0deg, hsl(20 15% 12%) 0 3px, hsl(20 12% 8%) 3px 6px)",
         }}>
      <div className="w-full h-full rounded-sm border border-black/60 p-2 grid gap-2 relative"
           style={{
             gridTemplateColumns: `repeat(${cols}, 1fr)`,
             gridTemplateRows: `repeat(${rows}, 1fr)`,
             background:
               "repeating-linear-gradient(45deg, hsl(0 0% 5%) 0 3px, hsl(0 0% 10%) 3px 6px)",
           }}>
        {Array.from({ length: total }).map((_, i) => (
          <div key={i} className="rounded-full bg-gradient-radial from-zinc-700 to-black border border-black/80 relative shadow-[inset_0_2px_6px_rgba(0,0,0,0.6)]">
            <div className="absolute inset-[20%] rounded-full bg-gradient-to-br from-zinc-500 to-zinc-900 border border-black/50">
              <div className="absolute inset-[35%] rounded-full" style={{ background: "var(--art-accent)", opacity: 0.5 }} />
            </div>
          </div>
        ))}
        <div className="absolute top-1 right-2 text-[7px] font-mono uppercase tracking-widest text-foreground/60">{cfg}</div>
      </div>
    </div>
  );
}

/* ---------------- STOMPBOX ---------------- */
function Stompbox({ meta }: { meta: DeviceMeta }) {
  return (
    <div className="absolute inset-4 rounded-md border-2 border-black/40 flex flex-col items-center justify-between py-3"
         style={{
           background: `linear-gradient(160deg, hsl(${meta.accentHue ?? 38} 70% 50%), hsl(${meta.accentHue ?? 38} 60% 30%))`,
           boxShadow: "inset 0 2px 4px rgba(255,255,255,0.2), inset 0 -3px 6px rgba(0,0,0,0.4)",
         }}>
      {/* knobs */}
      <div className="flex gap-3">
        {Array.from({ length: 3 }).map((_, i) => (
          <div key={i} className="w-5 h-5 rounded-full bg-gradient-to-br from-zinc-200 to-zinc-700 border border-black/60 relative shadow">
            <div className="absolute top-0.5 left-1/2 -translate-x-1/2 w-px h-1.5 bg-black/80" />
          </div>
        ))}
      </div>
      {/* brand strip */}
      <div className="text-[9px] font-mono font-bold uppercase tracking-widest text-black/80 text-center px-2 leading-tight">
        {meta.brand ?? "DRIVE"}
      </div>
      {/* footswitch */}
      <div className="w-7 h-7 rounded-full bg-gradient-to-br from-zinc-300 to-zinc-700 border-2 border-black/50 shadow-[inset_0_-2px_4px_rgba(0,0,0,0.5)] relative">
        <div className="absolute inset-2 rounded-full bg-black/40" />
      </div>
    </div>
  );
}

/* ---------------- RACK ---------------- */
function Rack({ meta, variant }: { meta: DeviceMeta; variant: "eq" | "comp" | "reverb" | "delay" | "mod" | "gate" }) {
  const lcdLabel = {
    eq: "EQ",
    comp: "COMP",
    reverb: "REVERB",
    delay: "DELAY",
    mod: "MOD",
    gate: "GATE",
  }[variant];

  return (
    <div className="absolute inset-3 rounded-sm flex flex-col bg-gradient-to-b from-[hsl(220_8%_28%)] to-[hsl(220_8%_18%)] border border-black/40">
      {/* mounting screws */}
      <div className="flex justify-between p-1.5">
        {[0, 1].map((i) => (
          <div key={i} className="w-2 h-2 rounded-full bg-gradient-to-br from-zinc-400 to-zinc-700 border border-black/50">
            <div className="w-full h-full" style={{
              background: "conic-gradient(from 45deg, transparent 0 45deg, rgba(0,0,0,0.5) 45deg 55deg, transparent 55deg)",
            }} />
          </div>
        ))}
      </div>
      <div className="flex-1 mx-2 mb-2 flex items-center gap-2">
        {/* LCD readout */}
        <div className="flex-1 h-12 rounded-sm border border-black/60 px-2 flex flex-col justify-center"
             style={{
               background: `linear-gradient(180deg, hsl(${meta.accentHue ?? 38} 60% 25%), hsl(${meta.accentHue ?? 38} 70% 12%))`,
               boxShadow: "inset 0 2px 4px rgba(0,0,0,0.6)",
             }}>
          <div className="text-[14px] font-mono font-bold leading-none"
               style={{ color: "var(--art-accent)", textShadow: "0 0 6px var(--art-accent-soft)" }}>
            {lcdLabel}
          </div>
          <div className="text-[7px] font-mono opacity-60 mt-0.5" style={{ color: "var(--art-accent)" }}>
            ◉ ACTIVE
          </div>
        </div>
        {/* tiny knobs column */}
        <div className="grid grid-cols-2 gap-1">
          {Array.from({ length: 4 }).map((_, i) => (
            <div key={i} className="w-3 h-3 rounded-full bg-gradient-to-br from-zinc-300 to-zinc-700 border border-black/50" />
          ))}
        </div>
      </div>
    </div>
  );
}
