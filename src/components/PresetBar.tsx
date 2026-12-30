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
import { Save, Trash2, FileDown, FileUp, ChevronLeft, ChevronRight, RotateCcw } from "lucide-react";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { toast } from "sonner";
import {
  cmdSetAlgoParams,
  fromWireValues,
  cmdSetSlotAlgoSelect,
  cmdSetSlotClean,
  cmdSetSlotEnable,
  EFFECT_PAGES,
  TILE0_SLOT_PAGES,
  BUS_SLOT_ALGOIDS,
  categoryForPage,
} from "@/config/effects";
import { buildTileScript } from '@/lib/protocol/refresh';
import { EXCLUSIVE_ALGO_IDS } from "@/config/categories";

import { seedToneLibrary, sortPresets, validTimbre, type PresetLibrary } from "@/lib/presetPolicy";
import { FACTORY_FX, FACTORY_TONES } from "@/config/factoryPresets";
import { useLanguage } from './LanguageProvider';

export type PresetScope = "tile1" | "tile0";

export type Tile1Preset = {
  timbre?: string;
  name: string;
  savedAt: number;
  tile1Order: number[];
  paramValues: Record<string, number[]>;
  activeModel?: Record<number, string>;
  muteIntroCmd?: string;
  muteOutroCmd?: string;
  /** Replay script — rebuilt on import from the minimal hex JSON. */
  commands?: string[];
  enabled?: boolean[];
};

export type Tile0Preset = {
  name: string;
  savedAt: number;
  tile0Slots: [boolean, boolean, boolean];
  paramValues: Record<string, number[]>;
  muteIntroCmd?: string;
  muteOutroCmd?: string;
  commands?: string[];
  enabled?: boolean[];
};

export type Preset = Tile1Preset | Tile0Preset;

const STORAGE_KEYS: Record<PresetScope, string> = {
  tile1: "xmos.presets.tile1.v1",
  tile0: "xmos.presets.tile0.v1",
};

// Internal scope key → firmware tile index + slot count.
//   scope "tile1" = UI Tile 0 = firmware tile 0, 5 slots
//   scope "tile0" = UI Tile 1 = firmware tile 1, 3 slots
const SCOPE_TILE: Record<PresetScope, 0 | 1> = { tile1: 0, tile0: 1 };
const SCOPE_SLOTS: Record<PresetScope, number> = { tile1: 5, tile0: 3 };

const TONE_SEED_KEY = "aeroband.presets.tone.seed.v3";
const libraryKey = (scope: PresetScope, library: PresetLibrary) => library === "tone" ? "aeroband.presets.tone.v1" : STORAGE_KEYS[scope];

export function loadPresets<T extends Preset = Preset>(scope: PresetScope, library: PresetLibrary = "fx"): T[] {
  try {
    const raw = localStorage.getItem(libraryKey(scope, library));
    if (!raw) return [];
    const arr = JSON.parse(raw);
    return Array.isArray(arr) ? (arr as T[]) : [];
  } catch {
    return [];
  }
}

export function savePresets(scope: PresetScope, list: Preset[], library: PresetLibrary = "fx") {
  localStorage.setItem(libraryKey(scope, library), JSON.stringify(list));
}

const FACTORY_ORDER: Record<PresetLibrary, readonly string[]> = { fx: FACTORY_FX.map(p => p.name), tone: FACTORY_TONES.map(p => p.name) };
/** The effects preset removed from the factory set; an untouched stored copy is dropped with it. */
const RETIRED_FX = { name: "现代失真4", commands: ["00 0A 78 D0 80 00", "01 06 80 60 BC BE 4C 80 00", "02 0C 00 19", "03 14 AA 20 80 00 CC 0C 00 60 80", "04 00"] };

type Props = {
  library?: PresetLibrary;
  scope: PresetScope;
  buildCurrent: () => Omit<Preset, "name" | "savedAt">;
  onLoad: (preset: Preset) => void;
  onClearAll?: () => void;
  onInitialize?: () => void;
  initializing?: boolean;
  getMuteWrap?: (scope: PresetScope) => { introCmd: string; outroCmd: string } | null;
};

const SCOPE_LABEL: Record<PresetScope, string> = {
  tile1: "TILE 0 PRESETS",
  tile0: "TILE 1 PRESETS",
};

const SCOPE_ACCENT: Record<PresetScope, string> = {
  tile1: "text-[hsl(var(--signal))]",
  tile0: "text-[hsl(var(--knob-glow))]",
};

const UI_TILE: Record<PresetScope, string> = { tile1: "tile0", tile0: "tile1" };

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

// ---------------------------------------------------------------------------
// Minimal hex JSON format (current firmware protocol).
//
//   {
//     "preset": {
//       "name": "大混响",
//       "commands": [
//         "00 14 AA 3A 80 00 FF 4B 64 60 80",  // slot 0: algo 0x14 + params
//         "01 00",                              // slot 1: empty (bypass)
//         "02 00",
//         "03 00",
//         "04 00"
//       ]
//     }
//   }
//
// One line per slot. Bytes are uppercase 2-digit hex (uint8 0x00–0xFF):
//   byte 0      = slot index
//   byte 1      = algo_id (0x00 = empty / bypass, no further bytes)
//   byte 2..N   = algorithm parameters
// Tile index is implicit (derived from PresetBar scope). Mute wrap and
// slot_enable are handled by firmware.
// ---------------------------------------------------------------------------

const hex8 = (n: number) => (n & 0xff).toString(16).toUpperCase().padStart(2, "0");

/**
 * Build the hex command lines for export by scanning the preset's saved
 * `cmd_xmos_*` script for `set_algo_params` rows. Missing slots → "<slot> 00".
 */
export function buildHexCommands(preset: Preset, scope: PresetScope): string[] {
  const tile = SCOPE_TILE[scope];
  const slotCount = SCOPE_SLOTS[scope];
  const perSlot: (string | null)[] = Array(slotCount).fill(null);

  const cmds = Array.isArray(preset.commands) ? preset.commands : [];
  for (const raw of cmds) {
    const parts = raw.trim().split(/\s+/);
    if (parts[0] !== "cmd_xmos_set_algo_params") continue;
    // cmd_xmos_set_algo_params <tile> <slot> <algo> <p…>
    const t = Number(parts[1]);
    const slot = Number(parts[2]);
    const algo = Number(parts[3]);
    if (t !== tile) continue;
    if (!Number.isInteger(slot) || slot < 0 || slot >= slotCount) continue;
    if (!Number.isInteger(algo) || algo <= 0) continue;
    const params = parts.slice(4).map((s) => Number(s));
    if (params.some((n) => !Number.isInteger(n) || n < 0 || n > 255)) continue;
    perSlot[slot] = [slot, algo, ...params].map(hex8).join(" ");
  }

  // One line per slot — no clear/init section; firmware or App handles reset.
  return perSlot.map((line, i) => line ?? `${hex8(i)} ${hex8(0)}`);
}

/**
 * Parse hex command lines back into a Preset stub (firmware-replay script).
 * Throws on malformed input.
 */
export function parseHexCommands(lines: unknown, scope: PresetScope, units: "wire" | "ui" = "wire"): {
  algoPerSlot: number[];
  paramsPerSlot: Record<number, number[]>;
} {
  if (!Array.isArray(lines)) throw new Error("commands must be an array");
  const slotCount = SCOPE_SLOTS[scope];
  let rows = lines;
  if (lines.length === slotCount * 2) {
    // New format: first N lines are the clear/init section (algo byte must be 0).
    for (let i = 0; i < slotCount; i++) {
      const l = lines[i];
      if (typeof l !== "string") throw new Error(`clear line ${i} not a string`);
      const t = l.trim().split(/\s+/).filter(Boolean);
      if (t.length !== 2 || parseInt(t[0], 16) !== i || parseInt(t[1], 16) !== 0) {
        throw new Error(`invalid clear line ${i}: "${l}"`);
      }
    }
    rows = lines.slice(slotCount);
  } else if (lines.length !== slotCount) {
    throw new Error(`expected ${slotCount} or ${slotCount * 2} lines, got ${lines.length}`);
  }
  const algoPerSlot: number[] = Array(slotCount).fill(0);
  const paramsPerSlot: Record<number, number[]> = {};

  for (let i = 0; i < rows.length; i++) {
    const line = rows[i];
    if (typeof line !== "string") throw new Error(`line ${i} not a string`);
    const tokens = line.trim().split(/\s+/).filter(Boolean);
    if (tokens.length < 2) throw new Error(`line ${i} too short`);
    const bytes = tokens.map((t) => {
      if (!/^[0-9A-Fa-f]{1,2}$/.test(t)) throw new Error(`line ${i} bad hex "${t}"`);
      return parseInt(t, 16);
    });
    if (bytes.some((b) => b < 0 || b > 255)) throw new Error(`line ${i} out of range`);
    const slot = bytes[0];
    const algo = bytes[1];
    if (slot !== i) throw new Error(`line ${i} slot mismatch (got ${slot})`);
    algoPerSlot[i] = algo;
    // Files hold real firmware bytes; convert to 0..255 UI values once here so
    // editor state and the replay script (which scales again) stay consistent.
    if (algo !== 0) paramsPerSlot[i] = units === "ui" ? bytes.slice(2) : fromWireValues(SCOPE_TILE[scope], algo, bytes.slice(2));
  }
  return { algoPerSlot, paramsPerSlot };
}

/** Rebuild a `cmd_xmos_*` script (used for serial replay) from parsed hex data. */
function rebuildScript(
  scope: PresetScope,
  algoPerSlot: number[],
  paramsPerSlot: Record<number, number[]>,
  enabled?: boolean[],
): string[] {
  const tile = SCOPE_TILE[scope];
  return buildTileScript({tile,slotCount:algoPerSlot.length,algoIds:algoPerSlot,
    enables:algoPerSlot.map((algo,i)=>algo!==0 && (enabled?.[i] ?? true)),
    params:algoPerSlot.flatMap((algo,slot)=>algo ? [{slot,algoId:algo,values:paramsPerSlot[slot] ?? []}] : [])});
}

// Reverse lookup: firmware algoId → chain page id (tile 0 pages only).
const CHAIN_ALGO_TO_PAGE: Record<number, string> = (() => {
  const map: Record<number, string> = {};
  for (const p of EFFECT_PAGES) {
    if (p.tile === 0) map[p.algoId] = p.id;
  }
  return map;
})();

// Bus slot index (0..2) → page id.
const BUS_SLOT_TO_PAGE: Record<number, string> = {
  0: TILE0_SLOT_PAGES[1],
  1: TILE0_SLOT_PAGES[2],
  2: TILE0_SLOT_PAGES[3],
};

// page id → knob count (for strict param length validation).
const PAGE_KNOB_COUNT: Record<string, number> = Object.fromEntries(
  EFFECT_PAGES.map((p) => [p.id, p.knobs.length]),
);

export function rebuildPresetFromHex(
  name: string,
  scope: PresetScope,
  algoPerSlot: number[],
  paramsPerSlot: Record<number, number[]>,
  commands: string[],
): Preset {
  const paramValues: Record<string, number[]> = {};
  const base = { name, savedAt: Date.now(), commands };

  if (scope === "tile0") {
    // Bus: 3 fixed slots. algoId (if set) must match BUS_SLOT_ALGOIDS[i].
    const tile0Slots: [boolean, boolean, boolean] = [false, false, false];
    for (let i = 0; i < 3; i++) {
      const algo = algoPerSlot[i];
      if (algo === 0) continue;
      if (algo !== BUS_SLOT_ALGOIDS[i]) {
        throw new Error(
          `slot ${i} algo 0x${algo.toString(16).toUpperCase()} not valid for bus slot ${i}`,
        );
      }
      tile0Slots[i] = true;
      const pageId = BUS_SLOT_TO_PAGE[i];
      const params = paramsPerSlot[i] ?? [];
      const expected = PAGE_KNOB_COUNT[pageId];
      if (params.length !== expected) {
        throw new Error(`slot ${i} (${pageId}) expected ${expected} params, got ${params.length}`);
      }
      paramValues[pageId] = params;
    }
    return { ...base, tile0Slots, paramValues } as Tile0Preset;
  }

  // Chain: 5 slots.
  const tile1Order: number[] = [];
  const activeModel: Record<number, string> = {};
  const seenCats = new Set<number>();
  for (let i = 0; i < 5; i++) {
    const algo = algoPerSlot[i];
    if (algo === 0) { tile1Order.push(0); continue; }
    const pageId = CHAIN_ALGO_TO_PAGE[algo];
    if (!pageId) {
      throw new Error(`slot ${i} unknown algoId 0x${algo.toString(16).toUpperCase()}`);
    }
    const catId = categoryForPage(pageId);
    if (catId == null) {
      throw new Error(`slot ${i} page ${pageId} has no chain category`);
    }
    if (seenCats.has(catId)) {
      throw new Error(`duplicate category ${catId} at slot ${i}`);
    }
    seenCats.add(catId);
    tile1Order.push(catId);
    if (EXCLUSIVE_ALGO_IDS.has(catId)) activeModel[catId] = pageId;
    const params = paramsPerSlot[i] ?? [];
    const expected = PAGE_KNOB_COUNT[pageId];
    if (params.length !== expected) {
      throw new Error(`slot ${i} (${pageId}) expected ${expected} params, got ${params.length}`);
    }
    paramValues[pageId] = params;
  }
  while(tile1Order.length && tile1Order[tile1Order.length-1]===0) tile1Order.pop();
  return { ...base, tile1Order, activeModel, paramValues } as Tile1Preset;
}

/** Factory bytes are the sheet's 0..255 UI values; "wire" rebuilds what 2.1.0 stored, only to recognise it. */
function factoryFx(name: string, commands: readonly string[], scope: PresetScope, units: "wire" | "ui" = "ui"): Tile1Preset {
  const { algoPerSlot, paramsPerSlot } = parseHexCommands([...commands], scope, units);
  return rebuildPresetFromHex(name, scope, algoPerSlot, paramsPerSlot, rebuildScript(scope, algoPerSlot, paramsPerSlot)) as Tile1Preset;
}
/** Shipped tone presets: a timbre plus one of the factory effects chains. */
export function factoryTonePresets(): (Tile1Preset & { timbre: string })[] {
  return FACTORY_TONES.map(tone => {
    const fx = FACTORY_FX.find(p => p.name === tone.fx)!;
    return { ...factoryFx(tone.name, fx.commands, "tile1"), savedAt: 0, timbre: tone.timbre };
  });
}
/** Swaps untouched copies that sent the sheet unscaled; edited or user-made entries are left alone. */
export function correctFactoryCopies<T extends Preset>(list: T[], library: PresetLibrary): T[] {
  return list.map(p => {
    const fxName = library === "tone" ? FACTORY_TONES.find(t => t.name === p.name)?.fx : p.name;
    const fx = FACTORY_FX.find(f => f.name === fxName);
    if (!fx) return p;
    const next = factoryFx(p.name, fx.commands, "tile1");
    const unscaled = JSON.stringify(factoryFx(p.name, fx.commands, "tile1", "wire").commands);
    if (JSON.stringify(p.commands) !== unscaled || unscaled === JSON.stringify(next.commands)) return p;
    return { ...p, commands: next.commands, paramValues: next.paramValues, activeModel: next.activeModel, tile1Order: next.tile1Order };
  });
}
function upgradeStoredFactory(library: PresetLibrary) {
  const stored = loadPresets("tile1", library), next = correctFactoryCopies(stored, library);
  if (next.some((p, i) => p !== stored[i])) savePresets("tile1", next, library);
}
/** Written once, so a shipped preset the user deletes stays deleted. */
export function seedTonePresets() {
  const scope: PresetScope = "tile1", library: PresetLibrary = "tone";
  upgradeStoredFactory(library);
  if (localStorage.getItem(TONE_SEED_KEY)) return;
  // Earlier versions copied the built-in effects chains here with GA000, and shipped two bare timbres.
  const copies = new Map([FACTORY_FX.find(p => p.name === "轻过载1")!, RETIRED_FX].map(b => [b.name, JSON.stringify(factoryFx(b.name, b.commands, scope, "wire").commands)] as const));
  const legacy = (p: Preset) => {
    const q = p as Tile1Preset & { timbre?: string };
    if (q.savedAt === 0 && (q.name === "拨片木吉他" || q.name === "钢琴") && !q.tile1Order?.length) return true;
    return q.timbre === "GA000" && copies.get(q.name) === JSON.stringify(q.commands);
  };
  savePresets(scope, sortPresets(seedToneLibrary(loadPresets(scope, library), factoryTonePresets(), legacy) as Preset[], FACTORY_ORDER.tone), library);
  localStorage.setItem(TONE_SEED_KEY, "1");
}

export function PresetBar({ library = "fx", scope, buildCurrent, onLoad, getMuteWrap, onInitialize, initializing }: Props) {
  const { t, language } = useLanguage();
  const label = library === "tone" ? "音色预设" : "效果预设";
  const [presets, setPresets] = useState<Preset[]>([]);
  const [selected, setSelected] = useState<string>("");
  const [name, setName] = useState("");
  const [saveOpen,setSaveOpen] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    // Effects library: seed the built-in chains once so they appear without importing a file.
    if (scope === "tile1" && library === "fx") {
      upgradeStoredFactory(library);
      const stored = loadPresets(scope, library);
      const retired = JSON.stringify(factoryFx(RETIRED_FX.name, RETIRED_FX.commands, scope, "wire").commands);
      const list = stored.filter((p) => !(p.name === RETIRED_FX.name && JSON.stringify(p.commands) === retired));
      const names = new Set(list.map((p) => p.name));
      const missing = FACTORY_FX.filter((b) => !names.has(b.name)).map((b) => factoryFx(b.name, b.commands, scope));
      if (missing.length || list.length !== stored.length) savePresets(scope, sortPresets<Preset>([...list, ...missing], FACTORY_ORDER.fx), library);
    }
    if (scope === "tile1" && library === "tone") seedTonePresets();
    setPresets(loadPresets(scope, library));
  }, [scope, library]);

  const handleSave = () => {
    const trimmed = name.trim();
    if (!trimmed) return;
    const cur = buildCurrent();
    const wrap = getMuteWrap ? getMuteWrap(scope) : null;
    if (library === "tone" && !validTimbre((cur as { timbre?: unknown }).timbre)) { toast.error(t("请先选择音质，再保存音色预设")); return; }
    const next = {
      name: trimmed,
      savedAt: Date.now(),
      ...cur,
      ...(wrap ? { muteIntroCmd: wrap.introCmd, muteOutroCmd: wrap.outroCmd } : {}),
    } as Preset;
    const list = loadPresets(scope, library).filter((p) => p.name !== trimmed);
    list.push(next);
    const ordered = sortPresets(list, FACTORY_ORDER[library]);
    savePresets(scope, ordered, library);
    setPresets(ordered);
    setSelected(trimmed);
    setName("");
    setSaveOpen(false);
  };

  const handleSelect = (val: string) => {
    setSelected(val);
    const p = presets.find((x) => x.name === val);
    if (p) onLoad(p);
  };

  const handleDelete = () => {
    if (!selected) return;
    const list = loadPresets(scope, library).filter((p) => p.name !== selected);
    savePresets(scope, list, library);
    setPresets(list);
    setSelected("");
  };

  // ---- Export / Import (minimal hex JSON only) ----
  const safeName = (s: string) =>
    s.replace(/[\\/:*?"<>|\x00-\x1f]+/g, "_").replace(/\s+/g, "_") || "preset";

  const minimalPreset = (p: Preset) => ({
    name: p.name,
    tile: SCOPE_TILE[scope],
    commands: buildHexCommands(p, scope),
    ...(library === "tone" && "timbre" in p && validTimbre(p.timbre) ? { timbre: p.timbre } : {}),
    enabled: Array.from({length:SCOPE_SLOTS[scope]},(_,i)=>{
      const command=p.commands?.find(cmd=>cmd.startsWith(`cmd_xmos_set_slot_enable ${SCOPE_TILE[scope]} ${i} 1`));
      return p.enabled?.[i] ?? !!command;
    }),
  });

  const handleExportSelected = () => {
    const p = presets.find((x) => x.name === selected);
    if (!p) return;
    downloadJSON(`${library === "tone" ? "tone" : UI_TILE[scope]}-${safeName(p.name)}.json`, {
      preset: minimalPreset(p),
    });
    toast.success(`Exported "${p.name}"`);
  };

  const handleExportAll = () => {
    if (presets.length === 0) return;
    downloadJSON(`${library === "tone" ? "tone" : UI_TILE[scope]}-all-presets.json`, {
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
      const data = JSON.parse(text);

      const items: { name: string; commands: unknown; tile?: number; enabled?: boolean[]; timbre?: unknown }[] = [];
      if (data?.preset && typeof data.preset === "object") {
        items.push({ name: data.preset.name, commands: data.preset.commands, tile:data.preset.tile, enabled:data.preset.enabled, timbre:data.preset.timbre });
      } else if (Array.isArray(data?.presets)) {
        for (const it of data.presets) items.push({ name: it?.name, commands: it?.commands, tile:it?.tile, enabled:it?.enabled, timbre:it?.timbre });
      } else {
        toast.error("Unsupported preset format");
        return;
      }

      const incoming: Preset[] = [];
      for (const it of items) {
        if (typeof it.name !== "string" || !it.name.trim()) {
          toast.error("Preset missing name");
          return;
        }
        try {
          const { algoPerSlot, paramsPerSlot } = parseHexCommands(it.commands, scope);
          if(it.tile !== undefined && it.tile !== SCOPE_TILE[scope]) throw new Error('预设Tile与当前导入目标不一致');
          if(it.enabled && (!Array.isArray(it.enabled) || it.enabled.length!==algoPerSlot.length || it.enabled.some(v=>typeof v!=='boolean'))) throw new Error('enabled格式错误');
          if (library === "tone" && !validTimbre(it.timbre)) throw new Error("音色预设需要有效的 timbre；旧文件请导入效果预设");
          const script = rebuildScript(scope, algoPerSlot, paramsPerSlot,it.enabled);
          incoming.push(
            {...rebuildPresetFromHex(it.name.trim(), scope, algoPerSlot, paramsPerSlot, script), ...(it.enabled ? {enabled:it.enabled} : {}), ...(library === "tone" && validTimbre(it.timbre) ? {timbre:it.timbre} : {})},
          );
        } catch (err) {
          console.error(err);
          toast.error(`"${it.name}": ${(err as Error).message}`);
          return;
        }
      }

      const map = new Map<string, Preset>();
      loadPresets(scope, library).forEach((p) => map.set(p.name, p));
      incoming.forEach((p) => map.set(p.name, p));
      const list = sortPresets(Array.from(map.values()), FACTORY_ORDER[library]);
      savePresets(scope, list, library);
      setPresets(list);
      const first = incoming[0];
      if (incoming.length === 1 && first) {
        setSelected(first.name);
        onLoad(first);
      }
      toast.success(`Imported ${incoming.length} preset(s)`);
    } catch (err) {
      console.error(err);
      toast.error("Failed to read preset file");
    }
  };

  /** Shipped presets follow the UI language; user names are shown as typed. */
  const displayName = (p: Preset) => {
    const factory = library === "fx" ? FACTORY_FX.find(b => b.name === p.name) : !p.savedAt ? FACTORY_TONES.find(b => b.name === p.name) : undefined;
    return factory ? (language === "en" ? factory.en : factory.name) : p.name;
  };
  const stepPreset=(direction:number)=>{if(!presets.length)return;const i=presets.findIndex(p=>p.name===selected);const next=presets[(i+direction+presets.length)%presets.length];if(next)handleSelect(next.name);};
  return <div className={`studio-presets ${library}-presets`} aria-label={label}>
    <Button variant="ghost" size="icon" aria-label="上一个预设" title="上一个预设" disabled={!presets.length} onClick={()=>stepPreset(-1)}><ChevronLeft/></Button>
    <Select value={selected} onValueChange={handleSelect}><SelectTrigger aria-label={label} className="preset-select"><SelectValue placeholder={`选择${label}`}/></SelectTrigger><SelectContent>{presets.map((p,i)=><SelectItem key={p.name} value={p.name}><span data-language-value="">{String(i+1).padStart(2,'0')} {displayName(p)}</span></SelectItem>)}</SelectContent></Select>
    <Button variant="ghost" size="icon" aria-label="下一个预设" title="下一个预设" disabled={!presets.length} onClick={()=>stepPreset(1)}><ChevronRight/></Button>
    {onInitialize && <Button variant="ghost" size="icon" title="初始化音色" aria-label="初始化音色" disabled={initializing} onClick={()=>{setSelected('');onInitialize();}}><RotateCcw/></Button>}
    <Dialog open={saveOpen} onOpenChange={setSaveOpen}><DialogTrigger asChild><Button variant="ghost" size="sm" title={`保存${label}`} aria-label={`保存${label}`}><Save/><span className="preset-action-label">保存</span></Button></DialogTrigger><DialogContent><DialogHeader><DialogTitle>保存{label}</DialogTitle></DialogHeader><Input aria-label={`${label}名称`} value={name} onChange={e=>setName(e.target.value)} placeholder={`${label}名称`} onKeyDown={e=>{if(e.key==='Enter')handleSave();}}/><Button disabled={!name.trim()} onClick={handleSave}><Save/>保存</Button></DialogContent></Dialog>
    <Button variant="ghost" size="sm" disabled={!selected} onClick={handleDelete} title={`删除${label}`} aria-label={`删除${label}`}><Trash2/><span className="preset-action-label">删除</span></Button>
    <Button variant="ghost" size="sm" onClick={handleImportClick} title={`导入${label}`} aria-label={`导入${label}`}><FileUp/><span className="preset-action-label">导入</span></Button>
    <Button variant="ghost" size="sm" disabled={!selected} onClick={handleExportSelected} title={`导出当前${label}`} aria-label={`导出当前${label}`}><FileDown/><span className="preset-action-label">导出当前</span></Button>
    <Button variant="ghost" size="sm" disabled={!presets.length} onClick={handleExportAll} title={`导出全部${label}`} aria-label={`导出全部${label}`}><FileDown/><span className="preset-action-label">导出全部</span></Button>
    <input ref={fileInputRef} type="file" accept=".json,application/json" className="hidden" onChange={handleImportFile}/>
  </div>;
}
