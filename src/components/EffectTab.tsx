import { useCallback, useState } from "react";
import { Knob } from "./Knob";
import { Switch } from "@/components/ui/switch";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  EFFECT_PAGES,
  formatMapped,
  isSwitch,
  isEnum,
  cmdSetAlgoParams,
  type EffectPage,
} from "@/config/effects";
import { EQCurve, CompTransferCurve } from "./curves/EQCurve";
import { findOnOffKnobIndex } from "@/config/categories";
import { cn } from "@/lib/utils";

type Props = {
  embedded?: boolean;
  page: EffectPage;
  values: number[];
  onChange: (idx: number, v: number) => void;
};

/**
 * Build the shell command for sending this page's params.
 * `slot` is the firmware slot index: dynamic for chain pages, fixed for bus pages.
 * Returns empty string if slot is unknown (page not currently mounted in a slot).
 */
export function buildCommand(page: EffectPage, values: number[], slot: number | null): string {
  if (slot === null || slot < 0) return "";
  return cmdSetAlgoParams(page.tile, slot, page.algoId, values);
}

// Pages that should render their groups as band-tabs (one band visible at a time)
const BAND_TABBED_PAGES = new Set(["eq_t0", "eq_t1", "comp_t0"]);

export function EffectTab({ page, values, onChange, embedded }: Props) {
  const handleChange = useCallback(
    (idx: number, v: number) => onChange(idx, v),
    [onChange],
  );

  // Determine if this effect is currently "ON" — if it has an on/off knob and value is 0.
  const onIdx = findOnOffKnobIndex(page);
  const isOn = onIdx >= 0 ? values[onIdx] === 0 : true;

  const renderControl = (idx: number) => {
    const k = page.knobs[idx];
    const raw = values[idx];

    // Every control occupies the same vertical envelope so knobs/switches/selects align.
    // Slot 1 (88px tall): the control itself, vertically centered.
    // Slot 2 (auto): the label below.
    if (isSwitch(k.map)) {
      const on = raw < 128;
      return (
        <div
          key={idx}
          className="flex flex-col items-center gap-1 w-[104px]"
        >
          <div
            className="font-mono font-semibold text-foreground/85 text-center leading-tight whitespace-nowrap overflow-hidden text-ellipsis w-full"
            style={{ fontSize: k.name.length > 12 ? 9 : 10 }}
            title={k.name}
          >
            {k.name}
          </div>
          <div className="h-[88px] flex items-center justify-center">
            <Switch
              checked={on}
              onCheckedChange={(checked) => handleChange(idx, checked ? 0 : 255)}
            />
          </div>
          <div className="text-[10px] font-mono text-center text-muted-foreground leading-tight tabular-nums">
            {on ? "ON" : "OFF"}
          </div>
        </div>
      );
    }

    if (isEnum(k.map)) {
      const opts = k.map.options;
      return (
        <div
          key={idx}
          className="flex flex-col items-center gap-1 w-[104px]"
        >
          <div
            className="font-mono font-semibold text-foreground/85 text-center leading-tight whitespace-nowrap overflow-hidden text-ellipsis w-full"
            style={{ fontSize: k.name.length > 12 ? 9 : 10 }}
            title={k.name}
          >
            {k.name}
          </div>
          <div className="h-[88px] flex items-center justify-center">
            <Select
              value={String(raw)}
              onValueChange={(v) => handleChange(idx, Number(v))}
            >
              <SelectTrigger className="h-7 w-[100px] text-[11px] font-mono">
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
          </div>
          {/* spacer to match knob value line height */}
          <div className="text-[10px] font-mono leading-tight">&nbsp;</div>
        </div>
      );
    }

    const display = formatMapped(k.name, raw, k.map);
    return (
      <div
        key={idx}
        className="flex flex-col items-center w-[104px]"
      >
        <Knob
          value={raw}
          initial={k.initial}
          onChange={(v) => handleChange(idx, v)}
          label={k.name}
          display={display}
          format={(v) => formatMapped(k.name, v, k.map)}
        />
      </div>
    );
  };

  // Curve visualizations for EQ / Comp pages.
  // Curves render with viewBox + preserveAspectRatio="none" so the SVG
  // stretches vertically to match the controls' height (set via h-full).
  const renderCurve = () => {
    if (page.id === "eq_t0" || page.id === "eq_t1") {
      return (
        <CurveCard label="Frequency Response">
          <div className="flex-1 min-h-[160px]">
            <EQCurve values={values} height={300} />
          </div>
        </CurveCard>
      );
    }
    if (page.id === "comp_t0") {
      const bands: { label: string; thrIdx: number; ratIdx: number }[] = [
        { label: "LOW", thrIdx: 4, ratIdx: 5 },
        { label: "MID", thrIdx: 9, ratIdx: 10 },
        { label: "HIGH", thrIdx: 14, ratIdx: 15 },
      ];
      return (
        <CurveCard label="Compression · 3-band">
          <div className="grid grid-cols-3 gap-2 flex-1 min-h-[160px]">
            {bands.map((b) => {
              const thrDb = -96 + (96 * values[b.thrIdx]) / 255;
              return (
                <CompTransferCurve
                  key={b.label}
                  threshold={thrDb}
                  ratio={values[b.ratIdx]}
                  label={b.label}
                  height={300}
                />
              );
            })}
          </div>
        </CurveCard>
      );
    }
    if (page.id === "compressor") {
      const thrDb = -96 + (96 * values[5]) / 255;
      return (
        <CurveCard label="Compression Transfer">
          <div className="flex-1 min-h-[160px]">
            <CompTransferCurve
              threshold={thrDb}
              ratio={values[4]}
              label="single-band"
              height={300}
            />
          </div>
        </CurveCard>
      );
    }
    return null;
  };

  // Persist band-tab selection across re-renders (the previous defaultValue
  // approach reset whenever ControlsBody remounted on parent updates).
  const [bandTab, setBandTab] = useState<string>(
    page.groups && BAND_TABBED_PAGES.has(page.id) ? page.groups[0].title : "",
  );

  // Render controls — for EQ / 3-band Comp use band tabs, otherwise wrap-flex.
  const renderControlsBody = () => {
    if (page.groups && BAND_TABBED_PAGES.has(page.id)) {
      // Reserve height for the band with the most controls so the card
      // doesn't shrink/grow when switching bands.
      const maxKnobs = Math.max(...page.groups.map((g) => g.knobIndices.length));
      // Each control well ≈ 136px tall (label + 88 knob + value + gaps).
      // Up to 4 per row at width 104 + gap 12.
      const rows = Math.ceil(maxKnobs / 4);
      const reservedHeight = rows * 136 + (rows - 1) * 8;
      return (
        <Tabs value={bandTab} onValueChange={setBandTab} className="w-full">
          <TabsList className="h-auto bg-card/40 border border-border/60 p-0.5 mb-2 rounded-md gap-0.5">
            {page.groups.map((g) => (
              <TabsTrigger
                key={g.title}
                value={g.title}
                className="text-[10px] font-mono font-bold tracking-[0.18em] px-3 py-1 rounded data-[state=active]:bg-[hsl(var(--knob-glow)/0.18)] data-[state=active]:text-[hsl(var(--knob-glow))] data-[state=active]:shadow-[0_0_0_1px_hsl(var(--knob-glow)/0.5)]"
              >
                {g.title}
              </TabsTrigger>
            ))}
          </TabsList>
          {page.groups.map((g) => (
            <TabsContent key={g.title} value={g.title} className="mt-0">
              <div
                className="rounded-lg border border-border/60 bg-background/30 p-2.5"
                style={{ minHeight: reservedHeight + 20 }}
              >
                <div className="flex flex-wrap items-start justify-center gap-x-3 gap-y-2">
                  {g.knobIndices.map(renderControl)}
                </div>
              </div>
            </TabsContent>
          ))}
        </Tabs>
      );
    }
    if (page.groups) {
      return (
        <div className="space-y-2">
          {page.groups.map((g) => (
            <div
              key={g.title}
              className="rounded-lg border border-border/60 bg-background/30 p-2.5"
            >
              <div className="text-[10px] font-bold tracking-[0.2em] text-[hsl(var(--knob-glow))] mb-2 uppercase">
                {g.title}
              </div>
              <div className="flex flex-wrap items-start justify-center gap-x-3 gap-y-2">
                {g.knobIndices.map(renderControl)}
              </div>
            </div>
          ))}
        </div>
      );
    }
    return (
      <div className="flex flex-wrap items-start justify-center gap-x-3 gap-y-2">
        {page.knobs.map((_, i) => renderControl(i))}
      </div>
    );
  };

  const curve = renderCurve();
  const hasCurve = curve !== null;

  if (embedded) return <div className="embedded-controls">{curve}{renderControlsBody()}</div>;

  return (
    <div
      className={cn(
        "card-in relative rounded-2xl border bg-card/60 overflow-hidden shadow-[0_4px_20px_-8px_rgba(0,0,0,0.5)] transition-colors",
        isOn
          ? "border-[hsl(var(--knob-glow)/0.4)]"
          : "border-border/70",
      )}
    >
      {/* Active glow side bar */}
      <div
        className={cn(
          "absolute left-0 top-0 bottom-0 w-[3px] transition-all",
          isOn
            ? "bg-gradient-to-b from-[hsl(var(--knob-glow))] via-primary to-[hsl(var(--signal))] shadow-[0_0_12px_hsl(var(--knob-glow)/0.7)]"
            : "bg-border/40",
        )}
      />

      {/* Header strip */}
      <div className="flex items-center gap-3 px-4 py-2 border-b border-border/40 bg-gradient-to-r from-background/40 to-transparent">
        <span
          className={cn(
            "h-1.5 w-1.5 rounded-full transition-all",
            isOn
              ? "bg-[hsl(var(--knob-glow))] shadow-[0_0_8px_hsl(var(--knob-glow))]"
              : "bg-muted-foreground/30",
          )}
        />
        <span className="text-sm font-semibold tracking-tight text-foreground">
          {page.title}
        </span>
        <span className="ml-auto text-[10px] font-mono text-muted-foreground/60 tabular-nums">
          algo {page.algoId} · {page.knobs.length}p · T{page.tile}
        </span>
      </div>

      {/* Body — curve + controls (curve auto-stretches to controls' height) */}
      <div className="p-3">
        {hasCurve ? (
          <div
            className="grid gap-3 items-stretch"
            style={{ gridTemplateColumns: "minmax(0, 3fr) minmax(0, 2fr)" }}
          >
            <div className="min-w-0 flex">{curve}</div>
            <div className="min-w-0">{renderControlsBody()}</div>
          </div>
        ) : (
          renderControlsBody()
        )}
      </div>
    </div>
  );
}

function CurveCard({
  label,
  children,
}: {
  label: string;
  children: React.ReactNode;
}) {
  return (
    <div className="rounded-lg border border-border/60 bg-background/40 p-2.5 h-full w-full flex flex-col">
      <div className="text-[9px] font-mono uppercase tracking-[0.25em] text-muted-foreground/80 mb-1.5">
        {label}
      </div>
      {children}
    </div>
  );
}

export const ALL_PAGES = EFFECT_PAGES;
