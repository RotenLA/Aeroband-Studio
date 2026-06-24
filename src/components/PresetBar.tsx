import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Save, Trash2, Power, FileDown, FileUp } from "lucide-react";
import { toast } from "sonner";
import { EFFECT_PAGES } from "@/config/effects";

// Build lookup maps between page id and its xmos algo id.
const PAGE_ID_TO_ALGO = new Map<string, number>(
  EFFECT_PAGES.map((p) => [p.id, p.algoId]),
);

// Encode "chorus" -> "chorus_a3" (a<algoId>) so hardware-side reader can map back.
function encodeKey(pageId: string): string {
  const algo = PAGE_ID_TO_ALGO.get(pageId);
  return algo !== undefined ? `${pageId}_a${algo}` : pageId;
}

// Decode "chorus_a3" -> "chorus" (tolerant if file used the bare id or legacy "_CDxFB..." form)
function decodeKey(key: string): string {
  if (PAGE_ID_TO_ALGO.has(key)) return key;
  const us = key.lastIndexOf("_");
  if (us > 0) {
    const head = key.slice(0, us);
    if (PAGE_ID_TO_ALGO.has(head)) return head;
  }
  return key;
}

function encodeParamValues(pv: Record<string, number[]>): Record<string, number[]> {
  const out: Record<string, number[]> = {};
  for (const [k, v] of Object.entries(pv)) out[encodeKey(k)] = v;
  return out;
}

function decodeParamValues(pv: Record<string, number[]>): Record<string, number[]> {
  const out: Record<string, number[]> = {};
  for (const [k, v] of Object.entries(pv)) out[decodeKey(k)] = v;
  return out;
}

function encodePresetForExport(p: Preset): Preset {
  return { ...p, paramValues: encodeParamValues(p.paramValues) } as Preset;
}

function decodePresetFromImport(p: Preset): Preset {
  return { ...p, paramValues: decodeParamValues(p.paramValues) } as Preset;
}

export type PresetScope = "tile1" | "tile0";

export type Tile1Preset = {
  name: string;
  savedAt: number;
  tile1Order: number[];
  paramValues: Record<string, number[]>;
  activeModel?: Record<number, string>;
  /** Soft-mute wrappers baked into the preset so the firmware can replay them. */
  muteIntroCmd?: string;
  muteOutroCmd?: string;
  /** Ordered command script — authoritative wire order: intro → algo_select → slot_enable → params → outro. */
  commands?: string[];
};

export type Tile0Preset = {
  name: string;
  savedAt: number;
  tile0Slots: [boolean, boolean, boolean];
  paramValues: Record<string, number[]>;
  muteIntroCmd?: string;
  muteOutroCmd?: string;
  commands?: string[];
};

export type Preset = Tile1Preset | Tile0Preset;

const STORAGE_KEYS: Record<PresetScope, string> = {
  tile1: "xmos.presets.tile1.v1",
  tile0: "xmos.presets.tile0.v1",
};

export function loadPresets<T extends Preset = Preset>(scope: PresetScope): T[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEYS[scope]);
    if (!raw) return [];
    const arr = JSON.parse(raw);
    return Array.isArray(arr) ? (arr as T[]) : [];
  } catch {
    return [];
  }
}

export function savePresets(scope: PresetScope, list: Preset[]) {
  localStorage.setItem(STORAGE_KEYS[scope], JSON.stringify(list));
}

type Props = {
  scope: PresetScope;
  buildCurrent: () => Omit<Preset, "name" | "savedAt">;
  onLoad: (preset: Preset) => void;
  onClearAll: () => void;
  /** Returns the soft-mute wrap commands to bake into a freshly-saved preset. */
  getMuteWrap?: (scope: PresetScope) => { introCmd: string; outroCmd: string } | null;
};

// NOTE: internal scope keys are kept as legacy names so saved presets keep
// loading. The user-visible label reflects the actual firmware tile:
//   scope "tile1" -> Tile 0 (signal chain)
//   scope "tile0" -> Tile 1 (master bus)
const SCOPE_LABEL: Record<PresetScope, string> = {
  tile1: "TILE 0 PRESETS",
  tile0: "TILE 1 PRESETS",
};

const SCOPE_ACCENT: Record<PresetScope, string> = {
  tile1: "text-[hsl(var(--signal))]",
  tile0: "text-[hsl(var(--knob-glow))]",
};

function downloadJSON(filename: string, data: unknown) {
  const blob = new Blob([JSON.stringify(data, null, 2)], {
    type: "application/json",
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function downloadText(filename: string, text: string) {
  const blob = new Blob([text], { type: "text/plain;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

// UI-facing tile name (internal scope keys are historically swapped).
const UI_TILE: Record<PresetScope, string> = { tile1: "tile0", tile0: "tile1" };

/** Render one preset as the firmware text-script format shown in screenshot 2. */
function presetToScript(p: Preset, scope: PresetScope): string {
  const header = `preset:${UI_TILE[scope]}_${p.name}`;
  const cmds = Array.isArray(p.commands) ? p.commands : [];
  const lines = cmds.map((c, i) => `${i}.${c}`);
  return [header, ...lines].join("\n");
}

/** Parse one or more `preset:<tile>_<name>` segments back into Preset stubs. */
function parseScriptText(text: string, scope: PresetScope): Preset[] {
  const out: Preset[] = [];
  const lines = text.split(/\r?\n/);
  let cur: { name: string; cmds: string[] } | null = null;
  const flush = () => {
    if (!cur) return;
    const base = {
      name: cur.name,
      savedAt: Date.now(),
      paramValues: {},
      commands: cur.cmds,
      muteIntroCmd: cur.cmds[0],
      muteOutroCmd: cur.cmds[cur.cmds.length - 1],
    };
    if (scope === "tile1") {
      out.push({ ...base, tile1Order: [], activeModel: {} } as Tile1Preset);
    } else {
      out.push({ ...base, tile0Slots: [false, false, false] } as Tile0Preset);
    }
    cur = null;
  };
  for (const raw of lines) {
    const line = raw.trim();
    if (!line) continue;
    const m = line.match(/^preset:([a-z0-9]+)_(.+)$/i);
    if (m) {
      flush();
      cur = { name: m[2].trim(), cmds: [] };
      continue;
    }
    if (!cur) continue;
    // Strip leading "<num>." prefix if present.
    const cmd = line.replace(/^\d+\.\s*/, "").trim();
    if (cmd) cur.cmds.push(cmd);
  }
  flush();
  return out;
}

export function PresetBar({ scope, buildCurrent, onLoad, onClearAll, getMuteWrap }: Props) {
  const [presets, setPresets] = useState<Preset[]>([]);
  const [selected, setSelected] = useState<string>("");
  const [name, setName] = useState("");
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    setPresets(loadPresets(scope));
  }, [scope]);

  const handleSave = () => {
    const trimmed = name.trim();
    if (!trimmed) return;
    const cur = buildCurrent();
    const wrap = getMuteWrap ? getMuteWrap(scope) : null;
    const next = {
      name: trimmed,
      savedAt: Date.now(),
      ...cur,
      ...(wrap ? { muteIntroCmd: wrap.introCmd, muteOutroCmd: wrap.outroCmd } : {}),
    } as Preset;
    const list = loadPresets(scope).filter((p) => p.name !== trimmed);
    list.push(next);
    list.sort((a, b) => a.name.localeCompare(b.name));
    savePresets(scope, list);
    setPresets(list);
    setSelected(trimmed);
    setName("");
  };

  const handleSelect = (val: string) => {
    setSelected(val);
    const p = presets.find((x) => x.name === val);
    if (p) onLoad(p);
  };

  const handleDelete = () => {
    if (!selected) return;
    const list = loadPresets(scope).filter((p) => p.name !== selected);
    savePresets(scope, list);
    setPresets(list);
    setSelected("");
  };

  // ---- Export / Import (JSON, includes ordered `commands` script) ----
  // Only strip characters that are actually illegal in filenames; keep
  // CJK / unicode letters so 中文预设名 survives the round-trip.
  const safeName = (s: string) =>
    s.replace(/[\\/:*?"<>|\x00-\x1f]+/g, "_").replace(/\s+/g, "_") || "preset";

  // Minimal export shape: only { preset: { name, commands } } — firmware just
  // replays the script in order. UI-only fields stay in localStorage.
  const minimalPreset = (p: Preset) => ({
    name: p.name,
    commands: Array.isArray(p.commands) ? p.commands : [],
  });

  const handleExportSelected = () => {
    const p = presets.find((x) => x.name === selected);
    if (!p) return;
    downloadJSON(`${UI_TILE[scope]}-${safeName(p.name)}.json`, {
      preset: minimalPreset(p),
    });
    toast.success(`Exported "${p.name}"`);
  };

  const handleExportAll = () => {
    if (presets.length === 0) return;
    downloadJSON(`${UI_TILE[scope]}-all-presets.json`, {
      presets: presets.map(minimalPreset),
    });
    toast.success(`Exported ${presets.length} preset(s)`);
  };


  const handleImportClick = () => fileInputRef.current?.click();

  const handleImportFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    try {
      const text = await file.text();
      const incoming: Preset[] = [];
      const trimmed = text.trim();
      const looksLikeJson = trimmed.startsWith("{") || trimmed.startsWith("[");
      if (looksLikeJson) {
        const data = JSON.parse(trimmed);
        const fromMinimal = (obj: { name?: unknown; commands?: unknown }): Preset | null => {
          if (!obj || typeof obj.name !== "string" || !Array.isArray(obj.commands)) return null;
          const cmds = (obj.commands as unknown[]).filter((c): c is string => typeof c === "string");
          const base = {
            name: obj.name,
            savedAt: Date.now(),
            paramValues: {},
            commands: cmds,
            muteIntroCmd: cmds[0],
            muteOutroCmd: cmds[cmds.length - 1],
          };
          return scope === "tile1"
            ? ({ ...base, tile1Order: [], activeModel: {} } as Tile1Preset)
            : ({ ...base, tile0Slots: [false, false, false] } as Tile0Preset);
        };

        if (data?.preset && typeof data.preset === "object" && Array.isArray(data.preset.commands) && !data.kind) {
          // New minimal single-preset format
          const p = fromMinimal(data.preset);
          if (!p) { toast.error("Invalid preset payload"); return; }
          incoming.push(p);
          toast.message("Loaded minimal JSON — UI panels will reset (script only replays commands)");
        } else if (Array.isArray(data?.presets) && !data.kind) {
          // New minimal bundle format
          for (const item of data.presets) {
            const p = fromMinimal(item);
            if (p) incoming.push(p);
          }
          if (incoming.length === 0) { toast.error("No valid presets in bundle"); return; }
          toast.message("Loaded minimal JSON — UI panels will reset (script only replays commands)");
        } else if (data?.kind === "xmos-preset" && data.preset) {
          if (data.scope && data.scope !== scope) {
            toast.error(`Wrong scope: file is for ${data.scope}, this bar is ${scope}`);
            return;
          }
          incoming.push(decodePresetFromImport(data.preset as Preset));
        } else if (data?.kind === "xmos-preset-bundle" && Array.isArray(data.presets)) {
          if (data.scope && data.scope !== scope) {
            toast.error(`Wrong scope: file is for ${data.scope}, this bar is ${scope}`);
            return;
          }
          incoming.push(...(data.presets as Preset[]).map(decodePresetFromImport));
        } else {
          toast.error("Unrecognized preset file format");
          return;
        }
      } else {
        // Firmware text-script format (.txt)
        const parsed = parseScriptText(text, scope);
        if (parsed.length === 0) {
          toast.error("No preset segments found in this script");
          return;
        }
        incoming.push(...parsed);
        toast.message("Loaded from script — UI panels will reset (script only replays commands)");
      }

      const map = new Map<string, Preset>();
      loadPresets(scope).forEach((p) => map.set(p.name, p));
      incoming.forEach((p) => map.set(p.name, p));
      const list = Array.from(map.values()).sort((a, b) => a.name.localeCompare(b.name));
      savePresets(scope, list);
      setPresets(list);
      if (incoming.length === 1) setSelected(incoming[0].name);
      toast.success(`Imported ${incoming.length} preset(s)`);
    } catch (err) {
      console.error(err);
      toast.error("Failed to read preset file");
    }
  };

  return (
    <div className="px-4 py-2 flex items-center gap-2 flex-wrap bg-card/30 border-t border-border/40">
      <span className={`text-[10px] font-mono font-bold tracking-[0.2em] ${SCOPE_ACCENT[scope]}`}>
        {SCOPE_LABEL[scope]}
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

      <Select value={selected} onValueChange={handleSelect}>
        <SelectTrigger className="h-7 w-48 text-[11px] font-mono">
          <SelectValue placeholder={presets.length ? "Select preset to load…" : "No presets"} />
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
        onClick={handleExportSelected}
        disabled={!selected}
        title="Export selected preset to a JSON file"
        className="h-7 text-[11px] font-mono"
      >
        <FileDown className="h-3 w-3 mr-1" />
        Export
      </Button>
      <Button
        size="sm"
        variant="outline"
        onClick={handleExportAll}
        disabled={presets.length === 0}
        title="Export ALL presets in this scope as one JSON file"
        className="h-7 text-[11px] font-mono"
      >
        <FileDown className="h-3 w-3 mr-1" />
        Export All
      </Button>
      <Button
        size="sm"
        variant="outline"
        onClick={handleImportClick}
        title="Import preset(s) from a JSON file"
        className="h-7 text-[11px] font-mono"
      >
        <FileUp className="h-3 w-3 mr-1" />
        Import
      </Button>
      <input
        ref={fileInputRef}
        type="file"
        accept=".txt,.json,text/plain,application/json"
        className="hidden"
        onChange={handleImportFile}
      />

      <div className="h-5 w-px bg-border/60 mx-1" />

      <Button
        size="sm"
        variant="outline"
        onClick={onClearAll}
        title={`Disable all ${scope === "tile1" ? "Tile 0" : "Tile 1"} algos and reset their knobs`}
        className="h-7 text-[11px] font-mono"
      >
        <Power className="h-3 w-3 mr-1" />
        Clear {scope === "tile1" ? "Tile 0" : "Tile 1"}
      </Button>
    </div>
  );
}
