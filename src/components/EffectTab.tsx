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

  const renderControl = (idx: number) => {
    const k = page.knobs[idx];
    const raw = values[idx];

    if (isSwitch(k.map)) {
      // 0 = ON, 255 = OFF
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

  if (page.groups) {
    return (
      <div className="space-y-4">
        {page.groups.map((g) => (
          <div
            key={g.title}
            className="rounded-md border border-border bg-card/40 p-4"
          >
            <div className="text-xs font-bold tracking-widest text-[hsl(var(--knob-glow))] mb-3">
              {g.title}
            </div>
            <div className="flex flex-wrap items-end gap-x-4 gap-y-5">
              {g.knobIndices.map(renderControl)}
            </div>
          </div>
        ))}
      </div>
    );
  }

  return (
    <div className="rounded-md border border-border bg-card/40 p-4">
      <div className="flex flex-wrap items-end gap-x-4 gap-y-5">
        {page.knobs.map((_, i) => renderControl(i))}
      </div>
    </div>
  );
}

export const ALL_PAGES = EFFECT_PAGES;
