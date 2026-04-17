import { useCallback } from "react";
import { Knob } from "./Knob";
import { EFFECT_PAGES, formatMapped, type EffectPage } from "@/config/effects";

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

  const renderKnob = (idx: number) => {
    const k = page.knobs[idx];
    const display = formatMapped(k.name, values[idx], k.map);
    return (
      <Knob
        key={idx}
        value={values[idx]}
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
            <div className="flex flex-wrap gap-x-4 gap-y-5">
              {g.knobIndices.map(renderKnob)}
            </div>
          </div>
        ))}
      </div>
    );
  }

  return (
    <div className="rounded-md border border-border bg-card/40 p-4">
      <div className="flex flex-wrap gap-x-4 gap-y-5">
        {page.knobs.map((_, i) => renderKnob(i))}
      </div>
    </div>
  );
}

export const ALL_PAGES = EFFECT_PAGES;
