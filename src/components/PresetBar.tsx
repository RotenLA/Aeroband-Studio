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

// Tile 1 patch presets: hardware patch code -> human label
export const TILE1_PATCHES: { code: string; label: string }[] = [
  { code: "GA000", label: "木吉他1" },
  { code: "GA001", label: "木吉他2" },
  { code: "GE000", label: "电吉他1" },
  { code: "GE001", label: "电吉他2" },
  { code: "GA002", label: "古典吉他" },
  { code: "BE000", label: "电贝斯" },
  { code: "BA000", label: "原声贝斯" },
  { code: "KA000", label: "原声钢琴" },
  { code: "KE000", label: "电钢琴" },
  { code: "KE001", label: "FM电钢琴" },
  { code: "WP000", label: "琵琶" },
  { code: "WP001", label: "三味线" },
  { code: "WP002", label: "扬琴" },
  { code: "WP003", label: "古筝" },
  { code: "WB000", label: "二胡" },
  { code: "WB001", label: "马头琴" },
  { code: "WB002", label: "班卓琴" },
  { code: "SR000", label: "小提琴" },
  { code: "SR001", label: "大提琴" },
  { code: "SN000", label: "正弦波" },
  { code: "SN001", label: "合成管乐" },
  { code: "SN002", label: "合成贝斯" },
  { code: "SN003", label: "合成弹拨" },
];

// Build lookup maps between page id and its hardware module code (commandPrefix without "=")
const PAGE_ID_TO_CODE = new Map<string, string>(
  EFFECT_PAGES.map((p) => [p.id, p.commandPrefix.replace(/=$/, "")]),
);

// Encode "chorus" -> "chorus_CD1FB0104"
function encodeKey(pageId: string): string {
  const code = PAGE_ID_TO_CODE.get(pageId);
  return code ? `${pageId}_${code}` : pageId;
}

// Decode "chorus_CD1FB0104" -> "chorus" (tolerant if file used the bare id)
function decodeKey(key: string): string {
  if (PAGE_ID_TO_CODE.has(key)) return key;
  const us = key.lastIndexOf("_");
  if (us > 0) {
    const head = key.slice(0, us);
    if (PAGE_ID_TO_CODE.has(head)) return head;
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
};

export type Tile0Preset = {
  name: string;
  savedAt: number;
  tile0Slots: [boolean, boolean, boolean];
  paramValues: Record<string, number[]>;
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
};

const SCOPE_LABEL: Record<PresetScope, string> = {
  tile1: "TILE 1 PRESETS",
  tile0: "TILE 0 PRESETS",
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

export function PresetBar({ scope, buildCurrent, onLoad, onClearAll }: Props) {
  const [presets, setPresets] = useState<Preset[]>([]);
  const [selected, setSelected] = useState<string>("");
  const [name, setName] = useState("");
  const [patchCode, setPatchCode] = useState<string>(TILE1_PATCHES[0].code);
  const [patchIndex, setPatchIndex] = useState<string>("000");
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    setPresets(loadPresets(scope));
  }, [scope]);

  const sanitizeIndex = (v: string) => {
    const digits = v.replace(/\D/g, "").slice(0, 3);
    return digits;
  };

  const handleSave = () => {
    const trimmed = name.trim();
    if (!trimmed) return;
    let finalName = trimmed;
    if (scope === "tile1") {
      const idx = sanitizeIndex(patchIndex).padStart(3, "0");
      finalName = `${patchCode}_${trimmed}_${idx}`;
    }
    const cur = buildCurrent();
    const next = { name: finalName, savedAt: Date.now(), ...cur } as Preset;
    const list = loadPresets(scope).filter((p) => p.name !== finalName);
    list.push(next);
    list.sort((a, b) => a.name.localeCompare(b.name));
    savePresets(scope, list);
    setPresets(list);
    setSelected(finalName);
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

  // ---- Export / Import to JSON file ----
  const safeName = (s: string) => s.replace(/[^a-z0-9_\-]+/gi, "_");

  const handleExportSelected = () => {
    const p = presets.find((x) => x.name === selected);
    if (!p) return;
    const payload = {
      kind: "xmos-preset",
      scope,
      version: 1,
      preset: encodePresetForExport(p),
    };
    downloadJSON(`${scope}-${safeName(p.name)}.json`, payload);
    toast.success(`Exported "${p.name}"`);
  };

  const handleExportAll = () => {
    if (presets.length === 0) return;
    const payload = {
      kind: "xmos-preset-bundle",
      scope,
      version: 1,
      presets: presets.map(encodePresetForExport),
    };
    downloadJSON(`${scope}-all-presets.json`, payload);
    toast.success(`Exported ${presets.length} preset(s)`);
  };

  const handleImportClick = () => fileInputRef.current?.click();

  const handleImportFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    try {
      const text = await file.text();
      const data = JSON.parse(text);
      const incoming: Preset[] = [];
      if (data?.kind === "xmos-preset" && data.preset) {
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

      {scope === "tile1" && (
        <>
          <Select value={patchCode} onValueChange={setPatchCode}>
            <SelectTrigger className="h-7 w-40 text-[11px] font-mono" title="Patch">
              <SelectValue placeholder="Patch" />
            </SelectTrigger>
            <SelectContent>
              {TILE1_PATCHES.map((p) => (
                <SelectItem key={p.code} value={p.code} className="text-xs font-mono">
                  {p.code} / {p.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Input
            value={patchIndex}
            onChange={(e) => setPatchIndex(sanitizeIndex(e.target.value))}
            onBlur={() => setPatchIndex((v) => sanitizeIndex(v).padStart(3, "0"))}
            placeholder="000"
            inputMode="numeric"
            maxLength={3}
            className="h-7 w-14 text-[11px] font-mono text-center"
            title="Index 000–999"
          />
        </>
      )}
      <Input
        value={name}
        onChange={(e) => setName(e.target.value)}
        placeholder={scope === "tile1" ? "Patch name…" : "New preset name…"}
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
        accept="application/json,.json"
        className="hidden"
        onChange={handleImportFile}
      />

      <div className="h-5 w-px bg-border/60 mx-1" />

      <Button
        size="sm"
        variant="outline"
        onClick={onClearAll}
        title={`Disable all ${scope === "tile1" ? "Tile 1" : "Tile 0"} algos and reset their knobs`}
        className="h-7 text-[11px] font-mono"
      >
        <Power className="h-3 w-3 mr-1" />
        Clear {scope === "tile1" ? "Tile 1" : "Tile 0"}
      </Button>
    </div>
  );
}
