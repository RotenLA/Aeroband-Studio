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
    <div className="px-4 py-2 flex items-center gap-2 flex-wrap bg-card/30 border-t border-border/40">
      <span className="text-[10px] font-mono font-bold tracking-[0.2em] text-[hsl(var(--signal))]">
        PRESETS
      </span>
      <span className="text-[10px] font-mono text-muted-foreground/70">
        {presets.length} saved
      </span>

      <div className="h-5 w-px bg-border/60 mx-1" />

      <Input
        value={name}
        onChange={(e) => setName(e.target.value)}
        placeholder="New preset name…"
        className="h-7 w-44 text-[11px] font-mono"
        onKeyDown={(e) => {
          if (e.key === "Enter") handleSave();
        }}
      />
      <Button
        size="sm"
        variant="outline"
        onClick={handleSave}
        disabled={!name.trim()}
        className="h-7 text-[11px] font-mono"
      >
        <Save className="h-3 w-3 mr-1" />
        Save
      </Button>

      <div className="h-5 w-px bg-border/60 mx-1" />

      <Select value={selected} onValueChange={setSelected}>
        <SelectTrigger className="h-7 w-48 text-[11px] font-mono">
          <SelectValue placeholder={presets.length ? "Select preset…" : "No presets"} />
        </SelectTrigger>
        <SelectContent>
          {presets.map((p) => (
            <SelectItem key={p.name} value={p.name} className="text-xs font-mono">
              {p.name}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
      <Button
        size="sm"
        onClick={handleLoad}
        disabled={!selected}
        className="h-7 text-[11px] font-mono"
      >
        <Download className="h-3 w-3 mr-1" />
        Load
      </Button>
      <Button
        size="sm"
        variant="destructive"
        onClick={handleDelete}
        disabled={!selected}
        className="h-7 px-2"
      >
        <Trash2 className="h-3 w-3" />
      </Button>

      <div className="h-5 w-px bg-border/60 mx-1" />

      <Button
        size="sm"
        variant="outline"
        onClick={onClearAll}
        title="Disable all algos and reset all knobs to defaults"
        className="h-7 text-[11px] font-mono"
      >
        <Power className="h-3 w-3 mr-1" />
        Clear all
      </Button>
    </div>
  );
}
