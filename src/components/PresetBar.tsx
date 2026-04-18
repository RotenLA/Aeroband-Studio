import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Save, Trash2, Download, Power } from "lucide-react";

export type Preset = {
  name: string;
  savedAt: number;
  tile0Slots: [boolean, boolean, boolean];
  tile1Order: number[];
  paramValues: Record<string, number[]>;
  // Active model per multi-model algo id (AMP/Cab/Dist). Optional for backward compat.
  activeModel?: Record<number, string>;
};

const STORAGE_KEY = "xmos.presets.v1";

export function loadPresets(): Preset[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const arr = JSON.parse(raw);
    return Array.isArray(arr) ? arr : [];
  } catch {
    return [];
  }
}

export function savePresets(list: Preset[]) {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(list));
}

type Props = {
  buildCurrent: () => Omit<Preset, "name" | "savedAt">;
  onLoad: (preset: Preset) => void;
  onClearAll: () => void;
};

export function PresetBar({ buildCurrent, onLoad, onClearAll }: Props) {
  const [presets, setPresets] = useState<Preset[]>([]);
  const [selected, setSelected] = useState<string>("");
  const [name, setName] = useState("");

  useEffect(() => {
    setPresets(loadPresets());
  }, []);

  const refresh = () => {
    const list = loadPresets();
    setPresets(list);
    return list;
  };

  const handleSave = () => {
    const trimmed = name.trim();
    if (!trimmed) return;
    const cur = buildCurrent();
    const next: Preset = { name: trimmed, savedAt: Date.now(), ...cur };
    const list = loadPresets().filter((p) => p.name !== trimmed);
    list.push(next);
    list.sort((a, b) => a.name.localeCompare(b.name));
    savePresets(list);
    setPresets(list);
    setSelected(trimmed);
    setName("");
  };

  const handleLoad = () => {
    const p = presets.find((x) => x.name === selected);
    if (p) onLoad(p);
  };

  const handleDelete = () => {
    if (!selected) return;
    const list = loadPresets().filter((p) => p.name !== selected);
    savePresets(list);
    setPresets(list);
    setSelected("");
  };

  return (
    <div className="rounded-md border border-border bg-background/40 p-3">
      <div className="flex items-center justify-between mb-2">
        <div className="text-xs font-bold tracking-widest text-[hsl(var(--knob-glow))]">
          PRESETS
        </div>
        <span className="text-[10px] font-mono text-muted-foreground">
          {presets.length} saved · localStorage
        </span>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <Input
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="New preset name..."
          className="h-8 w-48 text-xs font-mono"
          onKeyDown={(e) => {
            if (e.key === "Enter") handleSave();
          }}
        />
        <Button size="sm" variant="outline" onClick={handleSave} disabled={!name.trim()}>
          <Save className="h-3 w-3 mr-1" />
          Save current
        </Button>

        <div className="h-6 w-px bg-border mx-1" />

        <Select value={selected} onValueChange={setSelected}>
          <SelectTrigger className="h-8 w-56 text-xs font-mono">
            <SelectValue placeholder={presets.length ? "Select preset…" : "No presets yet"} />
          </SelectTrigger>
          <SelectContent>
            {presets.map((p) => (
              <SelectItem key={p.name} value={p.name} className="text-xs font-mono">
                {p.name}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Button size="sm" onClick={handleLoad} disabled={!selected}>
          <Download className="h-3 w-3 mr-1" />
          Load
        </Button>
        <Button size="sm" variant="destructive" onClick={handleDelete} disabled={!selected}>
          <Trash2 className="h-3 w-3" />
        </Button>

        <div className="h-6 w-px bg-border mx-1" />

        <Button size="sm" variant="outline" onClick={onClearAll} title="Disable all algos and reset all knobs to defaults">
          <Power className="h-3 w-3 mr-1" />
          Clear all
        </Button>
      </div>
      <div className="text-[10px] font-mono text-muted-foreground mt-2">
        Load = clear all algos → enable saved chain → push all knob values (≈20ms between cmds). Clear all = send CD0ABEF00=0 + CD1ABEF00=0 and reset knobs.
      </div>
    </div>
  );
}
