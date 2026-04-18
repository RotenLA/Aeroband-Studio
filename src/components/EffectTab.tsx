import { useCallback } from "react";
import { Knob } from "./Knob";
import { Switch } from "@/components/ui/switch";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  EFFECT_PAGES,
  formatMapped,
  isSwitch,
  isEnum,
  type EffectPage,
} from "@/config/effects";
import { getDeviceMeta } from "@/config/deviceMeta";
import { DeviceArt } from "./DeviceArt";
import { EQCurve, CompTransferCurve } from "./curves/EQCurve";

type Props = {
  page: EffectPage;
  values: number[];
  onChange: (idx: number, v: number) => void;
};

export function buildCommand(page: EffectPage, values: number[]): string {
  return page.commandPrefix + values.join(" ");
}

export function EffectTab({ page, values, onChange }: Props) {
  const handleChange = useCallback(
    (idx: number, v: number) => onChange(idx, v),
    [onChange],
  );

  const meta = getDeviceMeta(page.id);

  const renderControl = (idx: number) => {
    const k = page.knobs[idx];
    const raw = values[idx];

    if (isSwitch(k.map)) {
      const on = raw < 128;
      return (
        <div
          key={idx}
          className="flex flex-col items-center justify-center gap-2 min-w-[84px] py-2"
        >
          <Switch
            checked={on}
            onCheckedChange={(checked) => handleChange(idx, checked ? 0 : 255)}
          />
          <div className="text-[10px] font-mono text-center text-foreground/90 leading-tight max-w-[110px] break-words">
            {k.name}: {on ? "ON" : "OFF"}
          </div>
        </div>
      );
    }

    if (isEnum(k.map)) {
      const opts = k.map.options;
      return (
        <div
          key={idx}
          className="flex flex-col items-center justify-center gap-2 min-w-[100px] py-2"
        >
          <Select
            value={String(raw)}
            onValueChange={(v) => handleChange(idx, Number(v))}
          >
            <SelectTrigger className="h-8 w-[110px] text-xs font-mono">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {opts.map((o) => (
                <SelectItem
                  key={o.value}
                  value={String(o.value)}
                  className="text-xs font-mono"
                >
                  {o.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <div className="text-[10px] font-mono text-center text-foreground/90 leading-tight max-w-[110px] break-words">
            {k.name}
          </div>
        </div>
      );
    }

    const display = formatMapped(k.name, raw, k.map);
    return (
      <Knob
        key={idx}
        value={raw}
        initial={k.initial}
        onChange={(v) => handleChange(idx, v)}
        label={k.name}
        display={display}
      />
    );
  };

  // Optional curve visualizations for EQ / Comp pages
  const renderCurve = () => {
    if (page.id === "eq_t0" || page.id === "eq_t1") {
      return (
        <div className="rounded-md border border-border bg-background/50 p-3 mb-4">
          <div className="text-[10px] font-mono uppercase tracking-widest text-muted-foreground mb-1">
            Frequency response · approx
          </div>
          <EQCurve values={values} height={140} />
        </div>
      );
    }
    if (page.id === "comp_t0") {
      // 3-band: low (idx 4,5), mid (9,10), hi (14,15) — threshold/ratio
      const bands: { label: string; thrIdx: number; ratIdx: number }[] = [
        { label: "LOW", thrIdx: 4, ratIdx: 5 },
        { label: "MID", thrIdx: 9, ratIdx: 10 },
        { label: "HIGH", thrIdx: 14, ratIdx: 15 },
      ];
      return (
        <div className="rounded-md border border-border bg-background/50 p-3 mb-4">
          <div className="text-[10px] font-mono uppercase tracking-widest text-muted-foreground mb-1">
            Compression transfer · per band
          </div>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-2">
            {bands.map((b) => {
              const thrDb = -96 + (96 * values[b.thrIdx]) / 255;
              return (
                <CompTransferCurve
                  key={b.label}
                  threshold={thrDb}
                  ratio={values[b.ratIdx]}
                  label={b.label}
                  height={120}
                />
              );
            })}
          </div>
        </div>
      );
    }
    if (page.id === "compressor") {
      const thrDb = -96 + (96 * values[5]) / 255;
      return (
        <div className="rounded-md border border-border bg-background/50 p-3 mb-4">
          <div className="text-[10px] font-mono uppercase tracking-widest text-muted-foreground mb-1">
            Compression transfer · approx
          </div>
          <CompTransferCurve threshold={thrDb} ratio={values[4]} label="single-band" height={130} />
        </div>
      );
    }
    return null;
  };

  const ControlsBody = () => {
    if (page.groups) {
      return (
        <div className="space-y-3">
          {page.groups.map((g) => (
            <div
              key={g.title}
              className="rounded-md border border-border bg-background/40 p-3"
            >
              <div className="text-xs font-bold tracking-widest text-[hsl(var(--knob-glow))] mb-2">
                {g.title}
              </div>
              <div className="flex flex-wrap items-end gap-x-4 gap-y-4">
                {g.knobIndices.map(renderControl)}
              </div>
            </div>
          ))}
        </div>
      );
    }
    return (
      <div className="flex flex-wrap items-end gap-x-4 gap-y-5">
        {page.knobs.map((_, i) => renderControl(i))}
      </div>
    );
  };

  return (
    <div className="rounded-lg border border-border bg-card/60 overflow-hidden shadow-lg">
      <div className="grid grid-cols-[88px_1fr] gap-3 p-3 bg-gradient-to-br from-card to-background/40">
        {/* Left: compact device art */}
        <div className="flex flex-col gap-1.5">
          <DeviceArt meta={meta} />
          <div className="text-[9px] font-mono uppercase tracking-[0.2em] text-muted-foreground/70 text-center leading-tight">
            Tile {page.tile}
          </div>
        </div>

        {/* Right: title + curve + controls inline */}
        <div className="flex flex-col min-w-0 gap-2">
          <div className="flex items-baseline gap-2 flex-wrap">
            <span className="text-xl font-bold font-mono tracking-tight text-foreground">
              {page.title}
            </span>
            <span className="text-[10px] font-mono text-muted-foreground truncate">
              {meta.subtitle}
            </span>
            <span className="text-[10px] font-mono text-muted-foreground/60 ml-auto">
              {page.commandPrefix} · {page.knobs.length}p
            </span>
          </div>
          {renderCurve()}
          <ControlsBody />
        </div>
      </div>
    </div>
  );
}

export const ALL_PAGES = EFFECT_PAGES;
