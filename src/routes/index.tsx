import { MIXER_MAX, MIXER_PARTS, mixerGetMute, mixerGetValue, mixerMuteWrite, mixerPartsFor, mixerValueWrite, parseMixerMute, parseMixerValue, type MixerPart, type MixerState } from '@/lib/protocol/mixer';
import { LEFT_HAND_GET, LEFT_HAND_KEYS, LEFT_HAND_RESET, clampLeftHand, leftHandSet, parseLeftHand, type LeftHand } from '@/lib/protocol/leftHand';
import { builtinCatalog, canonicalCfgId, docTone, editingDiscDraft, newDisc, readDiscLibrary, saveDiscLibrary, type DiscDocument } from '@/lib/discLibrary';
import { auditionPlan, hardwareCommands, rowLimitError, savedStyleSelection, type AuditionPlan, type AuditionScope, type HardwareTone, type WriteProgress } from '@/lib/creationHardware';
import { kindForMode, fitDraft, EMPTY_TONE, type Draft } from '@/lib/creation';
import { SlotMirror } from '@/lib/protocol/xmos';
import { loadPresets, seedTonePresets } from '@/components/PresetBar';
import { validTimbre } from '@/lib/presetPolicy';
import { part1Chain, readStylePart1, samePart1, type Part1Tone } from '@/lib/stylePart1';
import { FACTORY_TONES } from '@/config/factoryPresets';
import { TIMBRES, GUITAR_TONE_SLOTS } from '@/config/timbres';
import { hasNativeHost } from '@/lib/nativeSerial';
import { createFileRoute } from "@tanstack/react-router";
import { usePresence } from '@/hooks/usePresence';
import { installExpand } from '@/lib/expand';
import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { Button } from '@/components/ui/button';
import { RefreshCw, FileDown, Minimize2 } from 'lucide-react';
import { toast } from 'sonner';
import { useLanguage } from '@/components/LanguageProvider';
import { preferredName } from '@/lib/i18n/translate';
import { presetEnables, presetToneCommand } from "@/lib/presetPolicy";
import { buildTileScript } from '@/lib/protocol/refresh';
import type { DeviceSnapshot } from '@/lib/protocol/xmos';
import { initializeToneCommands, INITIAL_TONE } from '@/lib/initializeTone';
import { type GuitarScene } from '@/lib/guitarScene';
import { offlineState, DISCONNECT_MS } from '@/lib/offlineState';
import { toneSlotRead, parseToneSlot } from '@/lib/toneSlots';
import { reconcileDevice } from '@/lib/deviceSync';
import { MANUAL_MODE } from '@/lib/protocol/xmos';
import { cn } from "@/lib/utils";
import { HardwareStatus } from "@/components/HardwareStatus";
import { ConnectionBar } from "@/components/ConnectionBar";
import { FirmwareWindow } from "@/components/firmware/FirmwareWindow";
import { DreamWindow } from "@/components/firmware/DreamWindow";
import { SerialPortPicker } from "@/components/SerialPortPicker";
import { useBackgroundEgg, BackgroundCard } from "@/components/BackgroundEgg";
import { CommandLog } from "@/components/CommandLog";
import { ALL_PAGES, buildCommand } from "@/components/EffectTab";
import { StudioEditor } from "@/components/StudioEditor";
import { GuitarHome, type ChainChip, type MixerStrip } from "@/components/home/GuitarHome";
import { rightHandSet, RIGHT_HAND_GET, parseRightHand, type Ag2Params } from "@/lib/ag2Curve";
import type { Command } from "@/lib/protocol/xmos";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { GainsMutesPanel } from "@/components/GainsMutesPanel";
import { CreationWindow } from "@/components/creation/CreationWindow";
import { DEFAULT_CHORDS, chordMidi, chordName } from "@/lib/chords";
import { createDraft } from "@/lib/creation";
import type { TrackTs } from "@/lib/chordTrack";
import { PresetBar, type Tile0Preset, type Tile1Preset, type PresetScope } from "@/components/PresetBar";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useSerial } from "@/hooks/useSerial";
import { drumEngine } from "@/lib/drumEngine";
import { useMidiIn } from "@/hooks/useMidiIn";
import { PedalPreview, PedalWindow, type LedState } from "@/components/pedal/PedalBoard";
import { CONTROL_IDS, PEDAL_CMD, dualPedalOn, isLatch, learnFrom, loadPedalConfig, matchMidi, midiText, savePedalConfig, stepCapo, tapBpm, stepSlot, actionReadout, drumSubLit, normalizePedalConfig, type ControlId, type PedalConfig } from "@/lib/pedal";
import {
  TILE0_SLOT_PAGES,
  TILE1_ALGO_PAGES,
  BUS_SLOT_ALGOIDS,
  CHAIN_TILE,
  BUS_TILE,
  CHAIN_MAX_SLOTS,
  cmdSetSlotAlgoSelect,
  cmdSetSlotEnable,
  cmdSetSlotClean,
  cmdSetGain,
  cmdSetAlgoParams,
  fromWireValues,
  slotForPage,
  categoryForPage,
  TILE1_ALGOS,
} from "@/config/effects";
import {
  isExclusiveAlgo,
  findOnOffKnobIndex,
  getAlgoModelPageIds,
  EXCLUSIVE_ALGO_IDS,
} from "@/config/categories";

export const Route = createFileRoute("/")({
  component: Index,
  head: () => ({
    meta: [
      { title: "Aeroband Studio — 吉他效果器工作台" },
      { property: "og:title", content: "Aeroband Studio — 吉他效果器工作台" },
      { property: "og:description", content: "AG02 五槽位吉他效果链、拟物调参、预设管理与设备同步。" },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
      {
        name: "description",
        content:
          "Aeroband Studio 吉他效果器工作台，支持五槽位效果链、单块与箱头调参、预设管理及串口连接。",
      },
    ],
  }),
});

const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

const PAGE_BY_ID = new Map(ALL_PAGES.map((p) => [p.id, p]));

// Compute the algoId per chain slot given order + active model selection.
function chainSlotAlgoIds(order: number[], activeModel: Record<number, string>): number[] {
  return order.map((catId) => {
    const ids = TILE1_ALGO_PAGES[catId] ?? [];
    if (ids.length === 0) return 0;
    const activePid =
      isExclusiveAlgo(catId) && ids.length > 1 ? activeModel[catId] ?? ids[0] : ids[0];
    return PAGE_BY_ID.get(activePid)?.algoId ?? 0;
  });
}

// Return a copy of `params` with every page belonging to `tile` reset to its
// knob defaults (ON/OFF knobs default to OFF), so loading a preset behaves like
// an implicit "Clear <tile>" first.
function withTilePagesReset(
  params: Record<string, number[]>,
  tile: number,
): Record<string, number[]> {
  const next = { ...params };
  ALL_PAGES.forEach((p) => {
    if (p.tile === tile) next[p.id] = p.knobs.map((k) => k.initial);
  });
  return next;
}

/**
 * Firmware "standard refresh" order:
 *   disable every slot -> clean every slot -> select algos -> write params ->
 *   enable the used slots.
 * The mute wrap (if any) stays outermost.
 */



function Index() {
  const { language } = useLanguage();
  useEffect(() => { const shell = document.querySelector('.studio-shell'); shell?.setAttribute('data-language-ready', ''); return () => {shell?.removeAttribute('data-language-ready');}; }, []);
  const { supported, connected, logs, connect, disconnect, send: sendStrict, clearLogs, log, readDevice, readToneEffects, switchToneSlot, syncing, musicMode, setMusicMode, storeToGuitar, writeResource, auditionKey, startAudition, stopAudition, request, query, debugGet, readToneSlotConfig, selectToneSlot, guitarSettings, liveToneName, toneRevision, chords, writeChords, writeChordTable, chordMode, chordBusy, setChordMode, serialPorts, serialPort, setSerialPort, scanSerial, applyScene, flushSlots, commitChain, syncProgress, finishInitialSync, reportScan, fretMap, stringPulse, upgradeFirmware } = useSerial();
  const send = useCallback((cmd:string) => sendStrict(cmd).catch(() => {}),[sendStrict]);
  const [snapshot, setSnapshot] = useState<DeviceSnapshot | null>(null);

  // tile1Order = the freely-orderable chain (firmware tile 0)
  const [tile1Order, setTile1Order] = useState<number[]>([]);
  // tile0Slots = fixed master bus (firmware tile 1: comp/eq/reverb)
  const [tile0Slots, setTile0Slots] = useState<[boolean, boolean, boolean]>([
    false,
    false,
    false,
  ]);

  const busRef=useRef(tile0Slots); busRef.current=tile0Slots;

  const [activeModel, setActiveModelState] = useState<Record<number, string>>(() => {
    const init: Record<number, string> = {};
    [1, 2, 8].forEach((aid) => {
      const ids = getAlgoModelPageIds(aid);
      if (ids.length) init[aid] = ids[0];
    });
    return init;
  });

  const [paramValues, setParamValues] = useState<Record<string, number[]>>(() => {
    const init: Record<string, number[]> = {};
    ALL_PAGES.forEach((p) => {
      init[p.id] = p.knobs.map((k) => k.initial);
    });
    return init;
  });

  const sendRef = useRef(sendStrict);
  sendRef.current = sendStrict;
  const paramValuesRef = useRef(paramValues);
  paramValuesRef.current = paramValues;
  // Bypassed physical chain slots (0..4): the slot keeps its bypass whatever effect is moved into it.
  const [timbre, setTimbre] = useState<string | null>(null);
  const handleTimbre = useCallback((code: string) => { setTimbre(code); send(`cmd_set_tone ${code}`); }, [send]);
  const [bypassed, setBypassed] = useState<Record<number, boolean>>({});
  const bypassedRef = useRef(bypassed);
  bypassedRef.current = bypassed;
  const tile1OrderRef = useRef(tile1Order);
  tile1OrderRef.current = tile1Order;
  const activeModelRef = useRef(activeModel);
  activeModelRef.current = activeModel;

  const [currentToneSlot, setCurrentToneSlot] = useState<number|null>(null);
  const [toneSlotNames, setToneSlotNames] = useState<Record<number,{zh:string;en:string}>>({});
  useEffect(() => {
    const slot=guitarSettings?.toneSlot;
    if(slot === undefined || guitarSettings?.toneNameZh === undefined) return;
    setToneSlotNames(names=>({...names,[slot]:{zh:guitarSettings.toneNameZh ?? '',en:guitarSettings.toneNameEn ?? ''}}));
  },[guitarSettings?.toneSlot,guitarSettings?.toneNameZh,guitarSettings?.toneNameEn]);
  const applyDevice = useCallback((raw: DeviceSnapshot, partial = false) => {
      if (raw.tone) setTimbre(raw.tone);
      setSnapshot(previous=> !partial || !previous ? raw : {
        ...previous,...raw,
        tiles:[...raw.tiles,...previous.tiles.filter(t=>!raw.tiles.some(r=>r.tile===t.tile))],
        gains:{...previous.gains,...raw.gains},mutes:{...previous.mutes,...raw.mutes},
      });
      const next=reconcileDevice(raw,{order:tile1OrderRef.current,active:activeModelRef.current,params:paramValuesRef.current,bypassed:bypassedRef.current,bus:busRef.current});
      setTile1Order(next.state.order);tile1OrderRef.current=next.state.order;
      setActiveModelState(next.state.active);activeModelRef.current=next.state.active;
      setBypassed(next.state.bypassed);bypassedRef.current=next.state.bypassed;
      setTile0Slots(next.state.bus);busRef.current=next.state.bus;
      setParamValues(next.state.params);paramValuesRef.current=next.state.params;
      for(const warning of next.warnings) log('info',warning);
      let prev:{gains?:Record<string,number>;mutes?:Record<string,boolean>}={};
      try {prev=JSON.parse(localStorage.getItem('xmos.gainsMutes.v1') ?? '{}') as typeof prev;} catch {prev={};}
      const io={gains:{...(prev.gains ?? {}),...raw.gains},mutes:{...(prev.mutes ?? {}),...raw.mutes}};
      localStorage.setItem('xmos.gainsMutes.v1',JSON.stringify(io));
      window.dispatchEvent(new CustomEvent('xmos-io-sync',{detail:io}));
      return next.warnings.length;
  },[log]);
  /** Connect: read the running state, then walk slots 1~20 for their names and return to the slot that was running. */
  const synchronize = useCallback(async () => {
    try {
      const raw = await readDevice(true);
      const warnings = applyDevice(raw);
      const names: Record<number,{zh:string;en:string}> = {};
      let askEn = true;
      for (let slot = 1; slot <= GUITAR_TONE_SLOTS; slot++) {
        const r = await selectToneSlot(slot, askEn);
        askEn = r.enOk;
        if (r.zh) names[slot] = {zh:r.zh, en:r.en ?? ''};
        reportScan(slot/GUITAR_TONE_SLOTS);
      }
      setToneSlotNames(names);
      const back = raw.presetName ? Number(Object.keys(names).find(k => names[Number(k)]?.zh === raw.presetName)) : NaN;
      if (Number.isInteger(back)) {await selectToneSlot(back, false);setCurrentToneSlot(back);}
      else { log('info','未能确定连接前所在槽位，已按吉他当前槽位重新同步'); applyDevice(await readDevice(false)); }
      toast.success(warnings?'已同步设备有效配置；未读到的项保持当前':'已从设备同步');
    } catch(e) {toast.error(String(e));}
    finally {finishInitialSync();}
  },[readDevice,applyDevice,selectToneSlot,finishInitialSync,reportScan,log]);
  /** Normal switching uses one command; 0xEC supplies names, and one coalesced FX refresh follows. */
  const loadToneSlot = useCallback(async (slot: number) => {
    await switchToneSlot(slot);
    const names=toneSlotNames[slot];
    return {zh:names?.zh ?? null,en:names?.en ?? null};
  },[switchToneSlot,toneSlotNames]);
  useEffect(()=>{ if(connected) void synchronize(); else {setSnapshot(null);setToneSlotNames({});setCurrentToneSlot(null);} },[connected,synchronize]);

  useEffect(() => {
    if (!connected || toneRevision === 0 || syncProgress !== null) return;
    let active = true;
    const timer = window.setTimeout(() => {
      void readToneEffects().then(raw => {if(active) applyDevice(raw,true);}).catch(e => {if(active) log('err',String(e));});
    }, 120);
    return () => {active = false; window.clearTimeout(timer);};
  }, [connected,toneRevision,syncProgress,readToneEffects,applyDevice,log]);

  const exportDevice = () => {
    if(!snapshot) return;
    for(const t of snapshot.tiles) {
      if (t.slots.some(r=>r.unread)) { toast.warning(`Tile ${t.tile} 未读到完整数据，跳过导出`); continue; }
      const commands=t.slots.map(row=>[row.slot,row.algo,...row.values].map(b=>b.toString(16).toUpperCase().padStart(2,'0')).join(' '));
      const preset={name:`设备_Tile${t.tile}`,tile:t.tile,commands,enabled:t.slots.map(row=>row.enabled)};
      const url=URL.createObjectURL(new Blob([JSON.stringify({preset},null,2)],{type:'application/json'}));
      const a=document.createElement('a');a.href=url;a.download=`设备_Tile${t.tile}.json`;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
    }
  };

  const [logsOpen, setLogsOpen] = useState(false);
  const [firmwareOpen, setFirmwareOpen] = useState(false);
  const [dreamOpen, setDreamOpen] = useState(false);

  const findExclusiveAlgoForPage = (pageId: string): number | null => {
    for (const aid of [1, 2, 8]) {
      const ids = getAlgoModelPageIds(aid);
      if (ids.includes(pageId)) return aid;
    }
    return null;
  };

  // Resolve the firmware slot for a page using current chain order.
  const slotForPageNow = (pageId: string): number | null => {
    const page = PAGE_BY_ID.get(pageId);
    if (!page) return null;
    return slotForPage(page, tile1OrderRef.current);
  };

  const commitChainSnapshot = useCallback(async () => {
    const order = tile1OrderRef.current, active = activeModelRef.current;
    const ids = chainSlotAlgoIds(order, active);
    const params = order.flatMap((cat, slot) => {
      const pid = active[cat] ?? TILE1_ALGO_PAGES[cat]?.[0];
      const page = pid ? PAGE_BY_ID.get(pid) : undefined;
      return page ? [{slot, algoId:page.algoId, values:paramValuesRef.current[page.id] ?? page.knobs.map(k => k.initial)}] : [];
    });
    await commitChain(buildTileScript({tile:0, slotCount:5, algoIds:ids, enables:ids.map((id, slot) => id !== 0 && !bypassedRef.current[slot]), params}));
  }, [commitChain]);

  const handleKnobChange = useCallback(
    (pageId: string, idx: number, v: number) => {
      const page = PAGE_BY_ID.get(pageId);
      if (!page) return;
      const cur = paramValuesRef.current[pageId];
      if (!cur || cur[idx] === v) return;

      const knob = page.knobs[idx];
      const isOnOff = knob.map.kind === "onoff";
      const isTurningOn = isOnOff && v === 0;
      const exclusiveAlgo = isTurningOn ? findExclusiveAlgoForPage(pageId) : null;

      const nextArr = cur.slice();
      nextArr[idx] = v;
      const updates: Record<string, number[]> = { [pageId]: nextArr };

      // Exclusive ON: this chain slot switches model. Follow the firmware
      // standard refresh order (disable -> clean -> select -> params -> enable)
      // instead of poking the outgoing model's OFF knob.
      if (exclusiveAlgo !== null) {
        const slot = slotForPageNow(pageId);
        const siblingIds = getAlgoModelPageIds(exclusiveAlgo).filter((sid) => sid !== pageId);
        siblingIds.forEach((sid) => {
          const sPage = PAGE_BY_ID.get(sid);
          if (!sPage) return;
          const sOffIdx = findOnOffKnobIndex(sPage);
          if (sOffIdx < 0) return;
          const sCur = paramValuesRef.current[sid];
          if (!sCur || sCur[sOffIdx] === 255) return;
          const sNext = sCur.slice();
          sNext[sOffIdx] = 255;
          updates[sid] = sNext;
        });

        setActiveModelState((s) => ({ ...s, [exclusiveAlgo]: pageId }));
        const nextActive = { ...activeModelRef.current, [exclusiveAlgo]: pageId };
        activeModelRef.current = nextActive;

        paramValuesRef.current = { ...paramValuesRef.current, ...updates };
        setParamValues(paramValuesRef.current);

        if (slot !== null && slot >= 0) {
          void commitChainSnapshot().catch(e => toast.error(String(e)));
          return;
        }
      }

      paramValuesRef.current = { ...paramValuesRef.current, ...updates };
      setParamValues(paramValuesRef.current);

      const slot = slotForPageNow(pageId);
      const cmd = buildCommand(page, nextArr, slot);
      if (page.tile === CHAIN_TILE && slot !== null && slot >= 0) void commitChainSnapshot().catch(e => toast.error(String(e)));
      else if (cmd) send(cmd);
    },
    [send, commitChainSnapshot],
  );

  // Tab change in EffectStack — purely UI, no serial.
  // Explicit model choice: within an exclusive category all siblings go OFF and the
  // chosen model goes ON, then the slot is refreshed — even if its switch byte was already ON.
  const setActiveModel = useCallback((algoId: number, newPageId: string) => {
    const page = PAGE_BY_ID.get(newPageId);
    if (!page || !isExclusiveAlgo(algoId)) {
      setActiveModelState((s) => ({ ...s, [algoId]: newPageId }));
      activeModelRef.current = { ...activeModelRef.current, [algoId]: newPageId };
      return;
    }
    const updates: Record<string, number[]> = {};
    for (const sid of getAlgoModelPageIds(algoId)) {
      const sPage = PAGE_BY_ID.get(sid);
      if (!sPage) continue;
      const offIdx = findOnOffKnobIndex(sPage);
      if (offIdx < 0) continue;
      const cur = paramValuesRef.current[sid]?.slice() ?? sPage.knobs.map((k) => k.initial);
      cur[offIdx] = sid === newPageId ? 0 : 255;
      updates[sid] = cur;
    }
    paramValuesRef.current = { ...paramValuesRef.current, ...updates };
    setParamValues(paramValuesRef.current);
    const nextActive = { ...activeModelRef.current, [algoId]: newPageId };
    activeModelRef.current = nextActive;
    setActiveModelState(nextActive);
    const slot = slotForPageNow(newPageId);
    if (slot === null || slot < 0) return;
    void commitChainSnapshot().catch(e => toast.error(String(e)));
  }, [commitChainSnapshot]);

  // Slot switch under each chain slot: physical slot bypass via slot enable. A device's own
  // footswitch/power switch is its ON/OFF parameter instead (sent through handleParamChange).
  const handleBypass = useCallback((slot: number) => {
    if (slot < 0 || slot >= CHAIN_MAX_SLOTS) return;
    const next = { ...bypassedRef.current, [slot]: !bypassedRef.current[slot] };
    bypassedRef.current = next;
    setBypassed(next);
    if (tile1OrderRef.current[slot]) void commitChainSnapshot().catch(e => toast.error(String(e)));
  }, [commitChainSnapshot]);

  // Chain order change wrapper.
  const handleSetTile1Order = useCallback(
    (next: number[]) => {
      const prev = tile1OrderRef.current;
      const added = next.filter((id) => !prev.includes(id));
      setTile1Order(next);
      tile1OrderRef.current = next;
      // A device newly placed in the chain starts with its own switch ON.
      let turnedOn = false;
      const withOn = { ...paramValuesRef.current };
      for (const cat of added) {
        const pid = activeModelRef.current[cat] ?? TILE1_ALGO_PAGES[cat]?.[0];
        const page = pid ? PAGE_BY_ID.get(pid) : undefined;
        const idx = page ? findOnOffKnobIndex(page) : -1;
        if (!page || idx < 0) continue;
        const cur = withOn[page.id]?.slice() ?? page.knobs.map((k) => k.initial);
        if (cur[idx] === 0) continue;
        cur[idx] = 0; withOn[page.id] = cur; turnedOn = true;
      }
      if (turnedOn) { paramValuesRef.current = withOn; setParamValues(withOn); }
      void commitChainSnapshot().catch(e => toast.error(String(e)));
    },
    [commitChainSnapshot],
  );

  const tile1Count = useMemo(() => {
    return tile1Order.reduce((acc, aid) => {
      const ids = TILE1_ALGO_PAGES[aid] ?? [];
      if (ids.length === 0) return acc;
      return acc + (isExclusiveAlgo(aid) && ids.length > 1 ? 1 : ids.length);
    }, 0);
  }, [tile1Order]);
  const tile0Count = tile0Slots.filter(Boolean).length;

  // ---- Soft-mute wrap helpers (baked into preset so firmware can replay) ----
  // Tile 0 chain -> gain_in_1 / I2S1 In; Tile 1 bus -> gain_in_2 / I2S2 In.
  const getMuteWrap = useCallback((s: PresetScope) => {
    const gainName = s === "tile1" ? "gain_in_1" : "gain_in_2";
    let restore = 127;
    try {
      const raw = localStorage.getItem("xmos.gainsMutes.v1");
      if (raw) {
        const parsed = JSON.parse(raw) as { gains?: Record<string, number> };
        const v = parsed?.gains?.[gainName];
        if (typeof v === "number") restore = v;
      }
    } catch {
      // ignore — fall back to 127
    }
    return {
      introCmd: cmdSetGain(gainName, 0),
      outroCmd: cmdSetGain(gainName, restore),
    };
  }, []);

  // ---- Preset wiring ----
  // Tile 0 chain (internal scope "tile1"): builds ordered command script.
  const buildTile1Preset = useCallback(() => {
    const subset: Record<string, number[]> = {};
    const order = [...tile1Order];
    // Active page id for each occupied slot
    const slotPageIds: (string | null)[] = order.map((catId) => {
      const ids = TILE1_ALGO_PAGES[catId] ?? [];
      if (ids.length === 0) return null;
      return isExclusiveAlgo(catId) && ids.length > 1
        ? activeModel[catId] ?? ids[0]
        : ids[0];
    });
    slotPageIds.forEach((pid) => {
      if (pid && paramValues[pid]) subset[pid] = paramValues[pid].slice();
    });

    const wrap = getMuteWrap("tile1");
    const algoIds = chainSlotAlgoIds(order, activeModel);
    const params: { slot: number; algoId: number; values: number[] }[] = [];
    slotPageIds.forEach((pid, i) => {
      if (!pid) return;
      const page = PAGE_BY_ID.get(pid);
      const vals = subset[pid];
      if (!page || !vals) return;
      params.push({ slot: i, algoId: page.algoId, values: vals });
    });
    const enabled = presetEnables(order, bypassed);
    const commands = buildTileScript({
      tile: CHAIN_TILE,
      slotCount: CHAIN_MAX_SLOTS,
      algoIds,
      enables: enabled,
      params,
      intro: wrap.introCmd,
      outro: wrap.outroCmd,
    });

    return {
      tile1Order: order,
      enabled,
      paramValues: subset,
      activeModel: { ...activeModel },
      commands,
      muteIntroCmd: wrap.introCmd,
      muteOutroCmd: wrap.outroCmd,
    };
  }, [paramValues, tile1Order, activeModel, bypassed]);

  // Tile 1 bus (internal scope "tile0"): builds ordered command script.
  const buildTile0Preset = useCallback(() => {
    const subset: Record<string, number[]> = {};
    for (let i = 0; i < 3; i++) {
      if (!tile0Slots[i]) continue;
      const pid = TILE0_SLOT_PAGES[i + 1];
      if (pid && paramValues[pid]) subset[pid] = paramValues[pid].slice();
    }

    const wrap = getMuteWrap("tile0");
    const params: { slot: number; algoId: number; values: number[] }[] = [];
    for (let i = 0; i < 3; i++) {
      if (!tile0Slots[i]) continue;
      const pid = TILE0_SLOT_PAGES[i + 1];
      const page = PAGE_BY_ID.get(pid);
      const vals = subset[pid];
      if (!page || !vals) continue;
      params.push({ slot: i, algoId: page.algoId, values: vals });
    }
    const commands = buildTileScript({
      tile: BUS_TILE,
      slotCount: 3,
      algoIds: [...BUS_SLOT_ALGOIDS],
      enables: [...tile0Slots],
      params,
      intro: wrap.introCmd,
      outro: wrap.outroCmd,
    });

    return {
      tile0Slots: [...tile0Slots] as [boolean, boolean, boolean],
      paramValues: subset,
      commands,
      muteIntroCmd: wrap.introCmd,
      muteOutroCmd: wrap.outroCmd,
    };
  }, [paramValues, tile0Slots]);

  const pushBus = async (slots: [boolean, boolean, boolean]) => {
    await sendRef.current(cmdSetSlotAlgoSelect(BUS_TILE, BUS_SLOT_ALGOIDS));
    await sendRef.current(cmdSetSlotEnable(BUS_TILE, 0, slots[0]));
    await sendRef.current(cmdSetSlotEnable(BUS_TILE, 1, slots[1]));
    await sendRef.current(cmdSetSlotEnable(BUS_TILE, 2, slots[2]));
  };

  // Replay a pre-baked command script verbatim — guarantees intro is first,
  // outro is last, and only the loaded modules' params hit the wire.
  const replayCommands = async (commands: string[]) => {
    const first=commands.find(cmd=>cmd.startsWith('cmd_xmos_set_slot_') || cmd.startsWith('cmd_xmos_set_algo_params'));
    const tile=Number(first?.split(/\s+/)[1] ?? 0);
    if (tile === 0) { await commitChain(commands); return; }
    const wrap=getMuteWrap(tile===0?'tile1':'tile0');
    // Tile 0: send only slot data (no gain mute wrap) — extra 0x78 disturbed the firmware sequence.
    // Tile 0: one transaction START → 0x22×N → END1 → END2. No SET TONE: presets change only the FX, never the current tone.
    const wrapped=tile===0 ? [...commands.filter(cmd=>!cmd.startsWith('cmd_xmos_set_gain_ctrl'))] : commands.some(cmd=>cmd.startsWith('cmd_xmos_set_gain_ctrl')) ? commands : [wrap.introCmd,...commands,wrap.outroCmd];
    // If the device rejects a slot write (e.g. ACK=09 outside manual mode), still
    // restore the input gain so the guitar is not left muted.
    const restore=[...wrapped].reverse().find(cmd=>cmd?.startsWith('cmd_xmos_set_gain_ctrl'));
    let restored=false;
    try {
      for (const cmd of wrapped) {
        if (!cmd) continue;
        await sendRef.current(cmd);
        if (cmd===restore) restored=true;
        // Tile 0 descriptors only update the slot mirror; no gap so they coalesce into one flush.
        if (tile!==0) await sleep(20);
      }
    } catch(e) {
      if (restore && !restored) await sendRef.current(restore).catch(()=>{});
      throw e;
    }
  };

  const applyTile1Preset = useCallback(async (preset: Tile1Preset) => {
    // Sync UI state regardless of replay mode. Reset this tile's pages first so
    // the previous preset's AMP/CAB/DIST model can't stay "on" alongside the new one.
    const nextOrder = [...preset.tile1Order];
    const enabled = preset.enabled ?? presetEnables(nextOrder, {});
    const nextBypassed = Object.fromEntries(Array.from({length:5}, (_, slot) => [slot, !!nextOrder[slot] && !enabled[slot]]));
    setBypassed(nextBypassed); bypassedRef.current = nextBypassed;
    const nextActive = { ...(preset.activeModel ?? {}) };
    setTile1Order(nextOrder);
    tile1OrderRef.current = nextOrder;
    const mergedParams = {
      ...withTilePagesReset(paramValuesRef.current, CHAIN_TILE),
      ...preset.paramValues,
    };
    paramValuesRef.current = mergedParams;
    setParamValues(mergedParams);
    setActiveModelState(nextActive);
    activeModelRef.current = nextActive;

    if (preset.commands && preset.commands.length > 0) {
      await commitChain(preset.commands);
      return;
    }

    const params = nextOrder.flatMap((cat,slot)=>{
      const pid=nextActive[cat] ?? TILE1_ALGO_PAGES[cat]?.[0];
      const page=pid ? PAGE_BY_ID.get(pid) : undefined;
      return page ? [{slot,algoId:page.algoId,values:mergedParams[page.id]}] : [];
    });
    await commitChain(buildTileScript({tile:0,slotCount:5,algoIds:chainSlotAlgoIds(nextOrder,nextActive),enables:enabled,params}));
  }, [commitChain]);

  const applyTonePreset = async (preset: Tile1Preset) => {
    const command = presetToneCommand('tone', preset.timbre);
    if (!command || !preset.timbre) throw new Error('音色预设缺少有效 Timbre');
    if (connected) await sendStrict(command);
    setTimbre(preset.timbre);
    await applyTile1Preset(preset);
    if (connected) await flushSlots();
  };

  const applyTile0Preset = useCallback(async (preset: Tile0Preset) => {
    const nextSlots = [...preset.tile0Slots] as [boolean, boolean, boolean];
    setTile0Slots(nextSlots);
    const mergedParams = {
      ...withTilePagesReset(paramValuesRef.current, BUS_TILE),
      ...preset.paramValues,
    };
    paramValuesRef.current = mergedParams;
    setParamValues(mergedParams);

    if (preset.commands && preset.commands.length > 0) {
      await replayCommands(preset.commands);
      return;
    }

    const params=nextSlots.flatMap((enabled,slot)=>{
      const page=PAGE_BY_ID.get(TILE0_SLOT_PAGES[slot+1]);
      return enabled && page ? [{slot,algoId:page.algoId,values:mergedParams[page.id]}] : [];
    });
    await replayCommands(buildTileScript({tile:1,slotCount:3,algoIds:BUS_SLOT_ALGOIDS.map((id,i)=>nextSlots[i]?id:0),enables:nextSlots,params}));
  }, []);

  const handleClearTile1 = useCallback(async () => {
    setTile1Order([]);
    tile1OrderRef.current = [];
    setBypassed({}); bypassedRef.current = {};
    setParamValues((prev) => {
      const next = { ...prev };
      ALL_PAGES.forEach((p) => {
        if (p.tile === CHAIN_TILE) next[p.id] = p.knobs.map((k) => k.initial);
      });
      paramValuesRef.current = next;
      return next;
    });
    await commitChainSnapshot();
  }, [commitChainSnapshot]);

  const handleClearTile0 = useCallback(async () => {
    for (let s = 0; s < 3; s++) {
      await sendRef.current(cmdSetSlotEnable(BUS_TILE, s, false));
    }
    for (let s = 0; s < 3; s++) {
      await sendRef.current(cmdSetSlotClean(BUS_TILE, s));
    }
    setTile0Slots([false, false, false]);
    setParamValues((prev) => {
      const next = { ...prev };
      ALL_PAGES.forEach((p) => {
        if (p.tile === BUS_TILE) next[p.id] = p.knobs.map((k) => k.initial);
      });
      paramValuesRef.current = next;
      return next;
    });
  }, []);

  const [selectedFx, setSelectedFx] = useState(0);
  const [resetSignal, setResetSignal] = useState(0);
  const [disconnecting, setDisconnecting] = useState(false);
  const wasConnected = useRef(false);
  const [view, setView] = useState<'home' | 'fx'>('home');
  // Only one window at a time: opening any window closes or collapses the others first.
  const [homeClose, setHomeClose] = useState(0);
  const [pedalOpen, setPedalOpen] = useState(false);
  const [creationOpen, setCreationOpen] = useState(false);
  const [creationDraft, setCreationDraft] = useState(createDraft);
  const [draftDirty, setDraftDirty] = useState(false);
  const [draftId, setDraftId] = useState<number | null>(null);
  const [catalog, setCatalog] = useState<DiscDocument[]>([]);
  const [localDiscs, setLocalDiscs] = useState<DiscDocument[]>([]);
  const [libraryReady, setLibraryReady] = useState(false);
  const [selectedDisc, setSelectedDisc] = useState<DiscDocument | null>(null);
  const [resourceBusy, setResourceBusy] = useState(false);
  const [resourceProgress, setResourceProgress] = useState<WriteProgress | null>(null);
  const resourceLock = useRef(false);
  /** What the creation window needs to put back when it closes. */
  const creationSession = useRef<{ entered: DiscDocument | null; mode: number | null; modeChanged: boolean; tried: boolean; written: DiscDocument | null; loaded: Set<number> } | null>(null);
  useEffect(() => {
    setCatalog(builtinCatalog());
    void readDiscLibrary().then(d => {setLocalDiscs(d);setLibraryReady(true);}).catch(e => toast.error(String(e)));
  }, []);
  const editDraft: typeof setCreationDraft = useCallback(update => {setDraftDirty(true);setCreationDraft(update);}, []);

  const fxPresence = usePresence(view === 'fx');
  const fxEgg = useBackgroundEgg();
  // The app is a control surface: the browser's right-click menu (reload, back…) stays hidden except in text fields.
  useEffect(() => {
    const block = (e: MouseEvent) => { if (!(e.target as HTMLElement | null)?.closest?.('input[type=text],input:not([type]),textarea')) e.preventDefault(); };
    document.addEventListener('contextmenu', block);
    return () => document.removeEventListener('contextmenu', block);
  }, []);
  const chipsOf = (order: number[], models: Record<number, string>, params: Record<string, number[]>, off: Record<number, boolean>): ChainChip[] => Array.from({ length: CHAIN_MAX_SLOTS }, (_, slot) => order[slot] ?? 0).map((cat, slot) => {
    const ids = TILE1_ALGO_PAGES[cat] ?? [];
    const page = cat ? PAGE_BY_ID.get(models[cat] ?? ids[0] ?? '') : undefined;
    const label = cat ? (TILE1_ALGOS.find(a => a.id === cat)?.name ?? '').toUpperCase() : 'EMPTY';
    return page ? { label, name: page.title, on: !off[slot], page, values: params[page.id] ?? page.knobs.map(k => k.initial) } : { label, name: '', on: !off[slot], values: [] };
  });
  const chain = chipsOf(tile1Order, activeModel, paramValues, bypassed);
  const sendGuitar = useCallback((commands: Command[]) => {
    if (!connected) { toast.info('未连接，设置未发送到琴', { id: 'guitar-offline' }); return; }
    void request(commands).catch(e => toast.error(String(e)));
  }, [connected, request]);
  const writeCurve = useCallback((p: Ag2Params) => {
    if (!connected) { toast.info('未连接，设置未发送到琴', { id: 'guitar-offline' }); return; }
    try { void request([rightHandSet(p)]).catch(e => toast.error(String(e))); }
    catch (e) { toast.error(String(e)); }
  }, [request, connected]);
  const readCurve = useCallback(async () => {
    const curve = parseRightHand(await query(RIGHT_HAND_GET));
    if (!curve) throw new Error('右手参数: 返回格式不匹配，保留当前值');
    return curve;
  }, [query]);
  // Timbre, effects and STORE all need manual mode, so entering the effects view switches the guitar to it first.
  const openEffects = useCallback(async () => {
    if (!connected) { toast.info('请先连接串口', { id: 'guitar-offline' }); return; }
    try { await setMusicMode(MANUAL_MODE); } catch (e) { toast.error(`切换自由模式失败: ${String(e)}`); }
    setPedalOpen(false); setCreationOpen(false); setHomeClose(n => n + 1);
    setView('fx');
  }, [connected, setMusicMode]);
  // ---- Foot controller: MIDI IN → mapped actions → guitar over serial ----
  const [pedalCfg, setPedalCfg] = useState<PedalConfig>(() => ({ inputs: {} as PedalConfig['inputs'], actions: {} as PedalConfig['actions'] }));
  const [pedalReady, setPedalReady] = useState(false);
  useEffect(() => { setPedalCfg(loadPedalConfig()); setPedalReady(true); }, []);
  useEffect(() => installExpand(), []);
  const updatePedal = useCallback((c: PedalConfig) => { const next = normalizePedalConfig(c); setPedalCfg(next); savePedalConfig(next); }, []);
  const pedalPresence = usePresence(pedalOpen);
  const creationPresence = usePresence(creationOpen);
  const logsPresence = usePresence(logsOpen);
  const [pedalSel, setPedalSel] = useState<ControlId | null>('A');
  const [learning, setLearning] = useState<ControlId | null>(null);
  const [expValue, setExpValue] = useState(0);
  const [flash, setFlash] = useState<Partial<Record<ControlId, boolean>>>({});
  const pedalState = useRef({ capo: 0, mode: 0, drum: false, dual: false, slot: 1 });
  const [latch, setLatch] = useState({ capo:0,mode:0,slot:1,drum: false, dual: false });
  const taps = useRef<number[]>([]);
  const [bpm, setBpm] = useState<number | null>(120);
  /** The tempo last known to be on the guitar; only a different app tempo is sent to it. */
  const guitarBpm = useRef<number | null>(null);
  useEffect(() => {
    if (guitarSettings?.bpm === undefined) return;
    guitarBpm.current = guitarSettings.bpm;
    drumEngine.setBpm(guitarSettings.bpm); setBpm(guitarSettings.bpm); taps.current = [];
  }, [guitarSettings?.bpm]);
  useEffect(() => {
    if(!guitarSettings) return;
    const next={...pedalState.current};
    if(guitarSettings.capo!==undefined) next.capo=guitarSettings.capo;
    if(guitarSettings.musicMode!==undefined) next.mode=guitarSettings.musicMode;
    if(guitarSettings.drum!==undefined) next.drum=guitarSettings.drum;
    if(guitarSettings.dual!==undefined) next.dual=guitarSettings.dual;
    if(guitarSettings.toneSlot!==undefined) {next.slot=guitarSettings.toneSlot;setCurrentToneSlot(guitarSettings.toneSlot);}
    pedalState.current=next;setLatch(next);
  },[guitarSettings]);
  useEffect(() => {if(musicMode!==null) {pedalState.current={...pedalState.current,mode:musicMode};setLatch(s=>({...s,mode:musicMode}));}},[musicMode]);
  useEffect(() => {
    const was = wasConnected.current; wasConnected.current = connected;
    if (connected) {setDisconnecting(false);return;}
    if (!was) return;
    setDisconnecting(true);
    const timer = window.setTimeout(() => {
      const next = offlineState();
      setSnapshot(null);setTimbre(next.timbre);setSelectedFx(next.selected);
      setTile1Order(next.order);tile1OrderRef.current=next.order;
      setActiveModelState(next.active);activeModelRef.current=next.active;
      setParamValues(next.params);paramValuesRef.current=next.params;
      setBypassed(next.bypassed);bypassedRef.current=next.bypassed;
      setTile0Slots(next.bus);busRef.current=next.bus;
      drumEngine.setBpm(next.bpm ?? 120);setBpm(next.bpm);taps.current=[];pedalState.current=next.pedal;setLatch(next.pedal);
      setFlash({});setExpValue(0);setLearning(null);setPedalSel('A');
      setResetSignal(n=>n+1);setDisconnecting(false);
      localStorage.setItem('xmos.gainsMutes.v1',JSON.stringify(next.io));
      window.dispatchEvent(new CustomEvent('xmos-io-sync',{detail:next.io}));
    }, DISCONNECT_MS);
    return ()=>window.clearTimeout(timer);
  },[connected]);
  const readToneSlot = useCallback(async(slot:number) => {
    const bytes=await readToneSlotConfig(toneSlotRead(slot));
    return parseToneSlot(slot,bytes)?.cfgId ?? null;
  },[readToneSlotConfig]);
  const sendPedal = useCallback((cmds: Command[]) => {
    if (!connected) { toast.info('未连接，踏板动作未发送到琴', { id: 'guitar-offline' }); return; }
    void request(cmds).catch(e => toast.error(String(e)));
  }, [connected, request]);
  const runControl = useCallback((id: ControlId, value?: number) => {
    const st = pedalState.current;
    for (const a of pedalCfg.actions[id] ?? []) {
      switch (a.type) {
        case 'capoDown': case 'capoUp': case 'capoZero': st.capo = a.type === 'capoZero' ? 0 : stepCapo(st.capo, a.type === 'capoUp' ? 1 : -1); sendPedal([PEDAL_CMD.capo(st.capo)]); break;
        case 'playMode': st.mode = (st.mode + 1) % 3; sendPedal([PEDAL_CMD.playMode(st.mode)]); break;
        case 'drumToggle': if (connected && !resourceLock.current) { const on = !st.drum; void request([PEDAL_CMD.drum(on, musicMode ?? 0)]).catch(e => toast.error(String(e))); } break;
        case 'dualToggle': st.dual = !st.dual; sendPedal(PEDAL_CMD.dual(st.dual)); break;
        case 'expDual': { const on = dualPedalOn(st.dual, value ?? 0); if (on !== st.dual) { st.dual = on; sendPedal(PEDAL_CMD.dual(on)); } break; }
        case 'timbreNext': case 'timbrePrev': case 'timbreSlot': {
          if (!connected) break;
          st.slot = a.type === 'timbreSlot' ? a.number ?? 1 : stepSlot(st.slot, a.type === 'timbreNext' ? 1 : -1);
          void loadToneSlot(st.slot).catch(e => toast.error(String(e)));
          break;
        }
        case 'fxBypass': handleBypass(a.number ?? 0); break;
        case 'tapTempo': { const now = performance.now(); const last = taps.current[taps.current.length - 1]; taps.current = last !== undefined && now - last > 1500 ? [now] : [...taps.current, now].slice(-3); const b = tapBpm(taps.current); if (b) { guitarBpm.current = b; drumEngine.setBpm(b); setBpm(b); sendPedal([PEDAL_CMD.bpm(b)]); } break; }
        case 'none': break;
      }
    }
    setLatch({...st});
    const first = pedalCfg.actions[id]?.[0];
    if (id !== 'EXP' && first && !isLatch(first.type) && first.type !== 'none') {
      setFlash(f => ({ ...f, [id]: true }));
      setTimeout(() => setFlash(f => ({ ...f, [id]: false })), 180);
    }
  }, [pedalCfg, sendPedal, handleBypass, connected, loadToneSlot, request, musicMode]);
  const onMidi = useCallback((data: Uint8Array) => {
    log('rx', midiText(data));
    if (learning) {
      const next = learnFrom(data, pedalCfg.inputs[learning]);
      if (next) { updatePedal({ ...pedalCfg, inputs: { ...pedalCfg.inputs, [learning]: next } }); setLearning(null); }
      return;
    }
    const hit = matchMidi(pedalCfg.inputs, data);
    if (!hit) return;
    if (hit.id === 'EXP') { setExpValue(hit.value); runControl('EXP', hit.value); }
    else if (hit.trigger) runControl(hit.id);
  }, [log, learning, pedalCfg, updatePedal, runControl]);
  const midi = useMidiIn(onMidi);
  // ---- Guitar mixer: every strip uses the guitar's own mixer commands ----
  const [mixer, setMixer] = useState<MixerState>({});
  const mixerRead = useRef({ key: '', run: 0 });
  useEffect(() => {
    if (!connected) { mixerRead.current = { key: '', run: mixerRead.current.run + 1 }; setMixer({}); return; }
    // Read once the connect sync is over, and again only when the play mode changes.
    if (syncing || syncProgress !== null || musicMode === null) return;
    const key = String(musicMode); if (mixerRead.current.key === key) return;
    const run = mixerRead.current.run + 1; mixerRead.current = { key, run };
    void (async () => {
      for (const part of mixerPartsFor(musicMode)) {
        try {
          const value = parseMixerValue(part, await query(mixerGetValue(part)));
          const muted = parseMixerMute(part, await query(mixerGetMute(part)));
          if (run !== mixerRead.current.run) return;
          if (value === null || muted === null) log('info', `调音台 ${part}: 返回格式不匹配，保留该项当前值`);
          setMixer(m => ({ ...m, [part]: { ...m[part], ...(value === null ? {} : { value }), ...(muted === null ? {} : { muted }) } }));
        } catch (e) { if (run !== mixerRead.current.run) return; log('err', `调音台 ${part}: 读取失败，继续其余项 (${String(e)})`); }
      }
    })();
  }, [connected, syncing, syncProgress, musicMode, query, log]);
  const changeMixer = useCallback((id: string, value: number) => {
    const part = MIXER_PARTS.find(p => p === id); if (!part) return;
    if (!connected) { toast.info('未连接，设置未发送到琴', { id: 'guitar-offline' }); return; }
    setMixer(m => ({ ...m, [part]: { ...m[part], value } }));
    void request(mixerValueWrite(part, value)).catch(e => toast.error(String(e)));
  }, [connected, request]);
  const toggleMixerMute = useCallback((id: string) => {
    const part = MIXER_PARTS.find(p => p === id); if (!part) return;
    if (!connected) { toast.info('未连接，设置未发送到琴', { id: 'guitar-offline' }); return; }
    const muted = !(mixer[part]?.muted ?? false);
    setMixer(m => ({ ...m, [part]: { ...m[part], muted } }));
    void request(mixerMuteWrite(part, muted)).catch(e => toast.error(String(e)));
  }, [connected, request, mixer]);
  const hardwareStrip = (part: MixerPart, label: string): MixerStrip => ({ id: part, label, value: connected ? mixer[part]?.value ?? null : null, max: MIXER_MAX, muted: mixer[part]?.muted ?? false });
  const beginner = connected && musicMode === 2;
  const mixerStrips: MixerStrip[] = [
    hardwareStrip('performance', beginner ? '声部1' : '演奏'),
    ...(beginner ? [hardwareStrip('part2', '声部2')] : []),
    hardwareStrip('bass', '贝斯'),
    hardwareStrip('drums', '鼓'),
  ];
  // ---- Left-hand tuning: a hardware setting read when its panel opens, written on release ----
  const [leftHand, setLeftHand] = useState<LeftHand | null>(null);
  const [leftHandStatus, setLeftHandStatus] = useState<'idle' | 'loading' | 'ready' | 'error'>('idle');
  const leftRun = useRef(0);
  useEffect(() => { if (!connected) { leftRun.current++; setLeftHand(null); setLeftHandStatus('idle'); } }, [connected]);
  const readLeftHand = useCallback(async () => {
    if (!connected) return;
    const run = ++leftRun.current; setLeftHandStatus(s => s === 'ready' ? s : 'loading');
    try {
      const raw = parseLeftHand(await query(LEFT_HAND_GET));
      if (run !== leftRun.current) return;
      if (!raw) { setLeftHandStatus('error'); log('err', '左手参数: 返回格式不匹配'); return; }
      const shown = clampLeftHand(raw);
      if (LEFT_HAND_KEYS.some(k => shown[k] !== raw[k])) log('info', `左手参数超出 1~100，界面按边界显示：回音=${raw.echo} 击弦=${raw.hammer} 勾弦=${raw.pull}`);
      setLeftHand(shown); setLeftHandStatus('ready');
    } catch (e) { if (run !== leftRun.current) return; setLeftHandStatus('error'); log('err', `左手参数读取失败: ${String(e)}`); }
  }, [connected, query, log]);
  const writeLeftHand = useCallback((p: LeftHand) => {
    if (!connected) { toast.info('未连接，设置未发送到琴', { id: 'guitar-offline' }); return; }
    setLeftHand(p);
    void request([leftHandSet(p)]).catch(e => toast.error(String(e)));
  }, [connected, request]);
  const resetLeftHand = useCallback(() => {
    if (!connected) { toast.info('未连接，设置未发送到琴', { id: 'guitar-offline' }); return; }
    void request([LEFT_HAND_RESET]).then(readLeftHand).catch(e => toast.error(String(e)));
  }, [connected, request, readLeftHand]);
  // The first seven one-touch chords as the guitar holds them; C major defaults while nothing has been read.
  const creationChords = useMemo(() => DEFAULT_CHORDS.map((fallback, i) => { const c = chords?.[i] ?? fallback; return { name: chordName(c), midi: chordMidi(c), chord: c }; }), [chords]);
  const { t } = useLanguage();
  const drumState = useSyncExternalStore(drumEngine.subscribe, drumEngine.getSnapshot, drumEngine.getSnapshot);
  useEffect(() => { setBpm(drumState.tempo); }, [drumState.tempo]);
  // One tempo everywhere: a change made anywhere in the app goes to the guitar, never during the read-only connect sync.
  useEffect(() => {
    const tempo = Math.round(drumState.tempo);
    if (!connected) { guitarBpm.current = null; return; }
    if (syncing || syncProgress !== null || tempo === guitarBpm.current) return;
    guitarBpm.current = tempo;
    sendPedal([PEDAL_CMD.bpm(tempo)]);
  }, [drumState.tempo]); // eslint-disable-line react-hooks/exhaustive-deps
  // Metre is shared by the chord track and the creation window (the guitar has no command for it).
  const [meter, setMeter] = useState<TrackTs>([4, 4]);
  // Every expandable module talks to the guitar, so none stays open without it.
  useEffect(() => { if (!connected) { setPedalOpen(false); setCreationOpen(false); setView('home'); setLearning(null); setSelectedDisc(null); creationSession.current = null; } }, [connected]);
  const drumOn = connected && latch.drum;
  const leds = useMemo(() => {
    const out = {} as Record<ControlId, LedState>;
    for (const id of CONTROL_IDS) {
      const a = pedalCfg.actions[id]?.[0];
      const on = a?.type === 'fxBypass' ? !!tile1Order[a.number ?? 0] && !bypassed[a.number ?? 0] : a?.type === 'drumToggle' ? drumOn : a?.type === 'dualToggle' || a?.type === 'expDual' ? latch.dual : false;
      out[id] = flash[id] ? 'flash' : on ? 'on' : 'off';
    }
    return out;
  }, [pedalCfg, tile1Order, bypassed, latch, flash, drumOn, drumState.display]);
  const onExp = useCallback((v: number) => { setExpValue(v); runControl('EXP', v); }, [runControl]);
  const readouts = useMemo(() => {
    const out: Partial<Record<ControlId,string>> = {};
    for(const id of CONTROL_IDS) { const a=pedalCfg.actions[id]?.[0]; if(a) out[id]=actionReadout(a,{...latch,drum:drumOn},!!tile1Order[a.number ?? 0] && !bypassed[a.number ?? 0],bpm ?? 120); }
    return out;
  },[pedalCfg,latch,tile1Order,bypassed,bpm,drumOn,drumState.display]);
  const allDiscs = useMemo(() => [...catalog, ...localDiscs], [catalog, localDiscs]);
  const allDiscsRef = useRef(allDiscs); allDiscsRef.current = allDiscs;
  const stopDiscPreview = () => { void stopAudition().catch(e => toast.error(String(e))); };
  const [auditionLoading, setAuditionLoading] = useState<string | null>(null);
  const soundingKey = auditionKey ?? auditionLoading;
  const previewId = soundingKey?.startsWith('disc:') ? Number(soundingKey.slice(5)) : null;
  /** Uploads one AUDITION plan and plays it; the guitar returns to what it held once it stops. */
  const audition = async (key: string, build: () => AuditionPlan | null) => {
    if (!connected) { toast.info(t('请先连接串口'), { id: 'audition' }); return; }
    if (resourceLock.current) return;
    resourceLock.current = true; setAuditionLoading(key);
    try {
      const plan = build();
      if (!plan) { toast.info(t('没有可播放的内容'), { id: 'audition' }); return; }
      if (plan.kind === 'style' && musicMode !== 2) await setMusicMode(2);
      await startAudition(key, plan, Math.round(drumEngine.getSnapshot().tempo));
    } catch (e) { toast.error(`${t('试听未能开始')}：${t(e instanceof Error ? e.message : String(e))}`); }
    finally { resourceLock.current = false; setAuditionLoading(null); }
  };
  const auditionDraft = (key: string, d: Draft, scope: AuditionScope) => {
    void audition(key, () => { const kind = kindForMode(musicMode); return auditionPlan({ kind, draft: d, tone: kind === 'style' ? resolveTone(d) : null }, scope); });
  };
  const useDiscDraft = (doc: DiscDocument | null) => {
    const next = doc ? editingDiscDraft(doc, language) : { ...createDraft(), bpm: drumEngine.getSnapshot().tempo, meter };
    setCreationDraft(next);setDraftDirty(false);setDraftId(doc?.cfgId ?? null);
  };
  // Reports select only exact app-owned identities. They never re-upload or replace a dirty/open editor.
  useEffect(() => {
    const r = guitarSettings?.resource;
    if (!connected || !r || resourceLock.current) return;
    const match = allDiscsRef.current.find(d => d.cfgId === canonicalCfgId(r.cfgId) && d.kind === r.kind);
    if (!match) return;
    const session = creationSession.current;
    if (session && !session.loaded.has(match.cfgId)) session.entered = match;
    setSelectedDisc(match);setMeter(match.draft.meter);
    if (!creationOpen && !draftDirty) useDiscDraft(match);
  }, [guitarSettings?.resource]); // eslint-disable-line react-hooks/exhaustive-deps
  const resolveTone = (d: Draft): HardwareTone | null => resolveToneName(d.tones.part1);
  const resolveToneName = (name: string | null | undefined): HardwareTone | null => {
    if (!name) return null;
    seedTonePresets();
    const p = loadPresets('tile1', 'tone').find(x => x.name === name) as Tile1Preset | undefined;
    if (!p || !validTimbre(p.timbre)) return null;
    const mirror = new SlotMirror();
    const order = p.tile1Order ?? [], active = p.activeModel ?? {};
    const commands = p.commands?.length ? p.commands : buildTileScript({ tile: 0, slotCount: 5, algoIds: chainSlotAlgoIds(order, active), enables: p.enabled ?? order.map(Boolean),
      params: order.flatMap((cat, slot) => { const pid = active[cat] ?? TILE1_ALGO_PAGES[cat]?.[0]; const page = pid ? PAGE_BY_ID.get(pid) : null; return page ? [{slot,algoId:page.algoId,values:p.paramValues[pid!] ?? page.knobs.map(k=>k.initial)}] : []; }) });
    for (const text of commands) if (text.startsWith('cmd_xmos_set_slot_') || text.startsWith('cmd_xmos_set_algo_params')) mirror.apply(text);
    return { timbre: p.timbre, fx: mirror.tile0Writes().map(c => c.payload) };
  };
  // ---- Beginner mode: the guitar plays style part 1, so the home tone card shows that ----
  const part1Of = (tone: HardwareTone | null): Part1Tone => ({ timbre: tone?.timbre ?? EMPTY_TONE, fx: tone?.fx.map(b => [...b]) ?? [] });
  const [part1Live, setPart1Live] = useState<Part1Tone | null>(null);
  const styleReport = guitarSettings?.resource?.kind === 'style' ? guitarSettings.resource : null;
  const guitarBusy = resourceBusy || !!soundingKey;
  const selectedDiscRef = useRef(selectedDisc); selectedDiscRef.current = selectedDisc;
  useEffect(() => {
    if (!connected) { setPart1Live(null); return; }
    // Read only once the guitar holds its own data again: not during a sync, a write or an audition.
    if (musicMode !== 2 || syncing || syncProgress !== null || guitarBusy) return;
    let active = true;
    const fallback = () => {
      const disc = styleReport ? allDiscsRef.current.find(d => d.kind === 'style' && d.cfgId === canonicalCfgId(styleReport.cfgId)) : selectedDiscRef.current;
      return disc?.kind === 'style' ? part1Of(docTone(disc)) : null;
    };
    const timer = window.setTimeout(() => {
      void readStylePart1(query).then(tone => { if (active) setPart1Live(tone ?? fallback()); })
        .catch(e => { if (!active) return; log('err', `声部1音色读取失败 (${String(e)})`); setPart1Live(fallback()); });
    }, 200);
    return () => { active = false; window.clearTimeout(timer); };
  }, [connected, musicMode, syncing, syncProgress, guitarBusy, styleReport, query, log]); // eslint-disable-line react-hooks/exhaustive-deps
  const playsPart1 = connected && kindForMode(musicMode) === 'style';
  // While a style pack is being edited the card follows the part 1 chosen in the draft.
  const draftChoice = playsPart1 && creationOpen && (creationDraft.tones.part1 || draftDirty) ? creationDraft.tones.part1 ?? '' : null;
  const part1Card = useMemo(() => {
    if (!playsPart1) return null;
    const tone = draftChoice === null ? part1Live : part1Of(resolveToneName(draftChoice));
    let name: string | null = null;
    if (tone && tone.timbre !== EMPTY_TONE) {
      seedTonePresets();
      const candidates = [draftChoice, selectedDisc?.draft.tones.part1, ...loadPresets('tile1', 'tone').map(p => p.name)];
      const match = candidates.find(n => { const x = resolveToneName(n); return !!x && samePart1(tone, part1Of(x)); });
      const factory = FACTORY_TONES.find(f => f.name === match);
      name = factory && language === 'en' ? factory.en : match ?? t(TIMBRES.find(x => x.code === tone.timbre)?.name ?? tone.timbre);
    }
    return { name, state: part1Chain(tone) };
  }, [playsPart1, draftChoice, part1Live, selectedDisc, language]); // eslint-disable-line react-hooks/exhaustive-deps
  const persistDraft = async (d: Draft): Promise<DiscDocument> => {
    if (!libraryReady) throw new Error(t('本地碟片尚未读取，不能覆盖文件'));
    const kind = kindForMode(musicMode), tone = kind === 'style' ? resolveTone(d) : null;
    const same = allDiscsRef.current.find(x => x.kind === kind && JSON.stringify(x.draft) === JSON.stringify(d) && JSON.stringify(x.tone) === JSON.stringify(tone ? {timbre:tone.timbre,fx:tone.fx.map(b=>[...b])} : null));
    if (same) return same;
    const doc = newDisc(d, kind, allDiscsRef.current, tone);
    // Validate the entire resource before saving or opening any session.
    hardwareCommands({...doc,tone:docTone(doc)}, undefined, true);
    const next = [...localDiscs, doc]; await saveDiscLibrary(next);
    setLocalDiscs(next);allDiscsRef.current = [...catalog, ...next];
    setDraftDirty(false);setDraftId(doc.cfgId);
    return doc;
  };
  const loadTemporary = async (doc: DiscDocument, done = '已加载到琴，可试弹', keepMode = false) => {
    if (!connected || resourceLock.current) return;
    const tooLong = rowLimitError(doc.draft, doc.kind);
    if (tooLong) {toast.error(t(tooLong));return;}
    const commands = hardwareCommands({...doc, tone: docTone(doc)});
    resourceLock.current = true;setResourceBusy(true);stopDiscPreview();
    try {
      if (!keepMode && doc.kind === 'style' && musicMode !== 2) await setMusicMode(2);
      await writeResource(commands, false, (done,total)=>setResourceProgress({done,total}));
      setSelectedDisc(doc);setMeter(doc.draft.meter);
      if (!drumEngine.getSnapshot().tempoLocked) drumEngine.setBpm(doc.draft.bpm);
      if (!draftDirty && !creationOpen) useDiscDraft(doc);
      toast.success(t(done));
    } catch(e) {toast.error(`${t('加载未完成，可能只写入部分内容')}：${t(e instanceof Error ? e.message : String(e))}`);}
    finally {resourceLock.current=false;setResourceBusy(false);setResourceProgress(null);}
  };
  /**
   * Leaving creation: a written document stays selected; otherwise the disc (and play mode) from before is put
   * back. Auditions need nothing here, the guitar restores itself; only 试弹 or a write changed its slot.
   */
  const leaveCreation = async (session: NonNullable<typeof creationSession.current>) => {
    await stopAudition().catch(e => toast.error(String(e)));
    const { written, entered, tried, mode, modeChanged } = session;
    if (written) {
      setSelectedDisc(written);
      // A style pack is already selected by the save; a drum file has to be loaded to be the one playing.
      if (written.kind === 'drum' || tried) await loadTemporary(written, '已切换到写入的碟片', true);
      return;
    }
    if (modeChanged && mode !== null && view !== 'fx') await setMusicMode(mode).catch(e => toast.error(String(e)));
    if (!tried) return;
    if (entered) await loadTemporary(entered, '已恢复进入创作前的碟片', true);
    else setSelectedDisc(null);
  };
  useEffect(() => {
    if (creationOpen) { creationSession.current ??= { entered: selectedDisc, mode: musicMode, modeChanged: false, tried: false, written: null, loaded: new Set() }; return; }
    const session = creationSession.current; creationSession.current = null;
    if (session && connected) void leaveCreation(session);
  }, [creationOpen]); // eslint-disable-line react-hooks/exhaustive-deps
  const tryDraft = async (d: Draft, slot?: number) => {
    if (!connected || resourceLock.current) return false;
    // Refused before anything is saved or sent, so the message never claims a partial write.
    const tooLong = rowLimitError(d, kindForMode(musicMode));
    if (tooLong) {toast.error(t(tooLong));return false;}
    resourceLock.current=true;setResourceBusy(true);stopDiscPreview();
    try {
      const doc = await persistDraft(d);
      const commands = hardwareCommands({...doc,tone:docTone(doc)},slot);
      if (doc.kind === 'style' && musicMode !== 2) await setMusicMode(2);
      const session = creationSession.current;
      if (session) { session.tried = true; session.loaded.add(doc.cfgId); }
      await writeResource(commands, slot !== undefined, (done,total)=>setResourceProgress({done,total}));
      if (slot !== undefined && doc.kind === 'style') await request([savedStyleSelection(slot)]);
      if (slot !== undefined && session) { session.written = doc; session.tried = false; }
      setSelectedDisc(doc);setMeter(d.meter);setDraftId(doc.cfgId);
      toast.success(t(slot === undefined ? '已加载到琴，可试弹' : '硬件已确认写入'));
      return true;
    } catch(e) {toast.error(`${t('写入未完成，可能只写入部分内容')}：${t(e instanceof Error ? e.message : String(e))}`);return false;}
    finally {resourceLock.current=false;setResourceBusy(false);setResourceProgress(null);}
  };
  const saveDraftOnly = async (d: Draft) => {
    if (resourceLock.current) return;
    resourceLock.current=true;setResourceBusy(true);
    try {await persistDraft(d);toast.success(t(hasNativeHost()?'已保存本地碟片':'已保存到本次预览，桌面版保存为文件'));}
    catch(e) {toast.error(t(e instanceof Error ? e.message : String(e)));}
    finally {resourceLock.current=false;setResourceBusy(false);}
  };
  const toggleHardware = () => { if (!connected || resourceLock.current) return;stopDiscPreview();void request([PEDAL_CMD.drum(!pedalState.current.drum, musicMode ?? 0)]).catch(e=>toast.error(String(e))); };
  const previewDisc = (doc: DiscDocument) => {
    if (latch.drum) return;
    if (previewId === doc.cfgId) {stopDiscPreview();return;}
    void audition(`disc:${doc.cfgId}`, () => auditionPlan({ kind: doc.kind, draft: doc.draft, tone: docTone(doc) }, { type: 'whole' }));
  };
  const currentChanged = !!selectedDisc && selectedDisc.cfgId !== draftId;
  const loadScene = useCallback((s: GuitarScene) => {
    if(connected) void applyScene(s).catch(e=>toast.error(`场景未完整同步：${String(e)}`));
  },[connected,applyScene]);
  const [initializing,setInitializing] = useState(false);
  const initializeTone = async () => {
    if(initializing) return; setInitializing(true);
    try {
      if(connected) await setMusicMode(MANUAL_MODE);
      for(const cmd of initializeToneCommands()) await sendStrict(cmd);
      await flushSlots();
      setTile1Order([]);tile1OrderRef.current=[];setBypassed({});bypassedRef.current={};setTimbre(INITIAL_TONE);
      const next = withTilePagesReset(paramValuesRef.current,CHAIN_TILE);paramValuesRef.current=next;setParamValues(next);
    } catch(e) {toast.error(`初始化未完成：${String(e)}`);}
    finally {setInitializing(false);}
  };
  return (
    <div className="studio-shell">
      {fxEgg.open && <BackgroundCard bg={fxEgg.bg} save={fxEgg.save} onClose={()=>fxEgg.setOpen(false)}/>}
      <SerialPortPicker />
      <FirmwareWindow open={firmwareOpen} onOpenChange={setFirmwareOpen} connected={connected} ready={!syncing && syncProgress === null && !resourceBusy}
        onUpgrade={upgradeFirmware} onReconnect={() => { void scanSerial().catch(() => undefined).then(() => connect(921600, serialPort || undefined)); }} />
      <DreamWindow open={dreamOpen} onOpenChange={setDreamOpen} />
      {resourceBusy && <div className="resource-write-status" role="status">{t('正在写入，请勿断开串口')} {resourceProgress ? `${Math.floor(resourceProgress.done / resourceProgress.total * 100)}%` : ''}</div>}
      <ConnectionBar serial={{ ports: serialPorts, value: serialPort, onChange: id => { setSerialPort(id); if(connected) void disconnect().then(()=>connect(921600,id)).catch(e=>toast.error(String(e))); }, onScan: () => { void scanSerial().catch(e => log('info', `串口扫描失败: ${String(e)}`)); }, native: typeof window !== 'undefined' && !!window.__JUCE__ }} supported={supported} connected={connected} onConnect={connect} onDisconnect={disconnect} logsOpen={logsOpen} onLogs={()=>setLogsOpen(v=>!v)} midi={{ supported: midi.supported, ports: midi.ports, active: midi.active, selected: midi.selected, onSelect: midi.select, onScan: () => { void midi.scan().catch(e => log('info', `MIDI 不可用: ${String(e)}`)); }, onOpen: id => { void midi.open(id).then(() => log('info', 'MIDI IN 已连接')).catch(e => toast.error(String(e))); }, onClose: () => { void midi.close().then(()=>log('info', 'MIDI IN 已断开')).catch(e=>toast.error(String(e)));  }}} onFirmware={() => { stopDiscPreview(); setLogsOpen(false); setView('home'); setPedalOpen(false); setCreationOpen(false); setHomeClose(n => n + 1); setFirmwareOpen(true); }} onDream={() => { stopDiscPreview(); setLogsOpen(false); setView('home'); setPedalOpen(false); setCreationOpen(false); setHomeClose(n => n + 1); setDreamOpen(true); }}><HardwareStatus connected={connected} settings={guitarSettings} /></ConnectionBar>
      {/* The effects editor is a window over the home page, which stays mounted and visible around it. */}
      <div className="home-view"><GuitarHome vinyl={{catalog:allDiscs,selected:selectedDisc,kind:kindForMode(musicMode),connected,busy:resourceBusy,hardwareOn:drumOn,previewId,onSelect:d=>{void loadTemporary(d).catch(e=>toast.error(String(e)));},onToggle:toggleHardware,onPreview:previewDisc}} ts={meter} onTs={setMeter} fretMap={fretMap} stringPulse={stringPulse} mixer={mixerStrips} onMixerValue={changeMixer} onMixerMute={toggleMixerMute} leftHand={leftHand} leftHandStatus={leftHandStatus} onLeftHandOpen={() => { void readLeftHand(); }} onLeftHand={writeLeftHand} onLeftHandReset={resetLeftHand} resetSignal={resetSignal} disconnecting={disconnecting} closeSignal={homeClose} onPanelOpen={() => { setView('home'); setPedalOpen(false); setCreationOpen(false); }} creating={creationOpen} onCreate={() => { if(resourceLock.current)return; if(!creationOpen) {stopDiscPreview(); if(!draftDirty)useDiscDraft(selectedDisc);} setView('home'); setPedalOpen(false); setHomeClose(n => n + 1); setCreationOpen(v => !v); }} connected={connected} lineSync={!connected && syncProgress === null ? 0 : syncProgress ?? 1} settings={guitarSettings} onApplyScene={loadScene} onSend={sendGuitar} onWriteCurve={writeCurve} onReadCurve={readCurve} chain={part1Card ? chipsOf(part1Card.state.order, part1Card.state.active, part1Card.state.params, part1Card.state.bypassed) : chain} part1={!!part1Card} toneName={part1Card ? part1Card.name : connected ? preferredName(guitarSettings?.toneNameZh !== undefined ? {zh:guitarSettings.toneNameZh,en:guitarSettings.toneNameEn ?? ''} : Object.values(toneSlotNames).find(n => n.zh === liveToneName || n.en === liveToneName), language, liveToneName ?? '') : null} onOpenEffects={() => { void openEffects(); }} onBypassSlot={handleBypass} musicMode={connected ? musicMode : null} onMusicMode={m => { void setMusicMode(m).catch(e => toast.error(`切换演奏模式失败: ${String(e)}`)); }} chords={chords} chordMode={chordMode} chordBusy={chordBusy} onChordMode={m => { void setChordMode(m).catch(e => toast.error(`切换一键和弦模式失败: ${String(e)}`)); }} onChords={(slot, chord) => { void writeChords(slot, chord).catch(e => toast.error(`写入一键和弦失败: ${String(e)}`)); }} onChordTable={writeChordTable}
          renderPedal={style => pedalReady ? <PedalPreview canOpen={connected} readouts={readouts} bpm={bpm} style={style} config={pedalCfg} leds={leds} exp={expValue} onPress={id => runControl(id)} onExp={onExp} onOpen={() => { setView('home'); setCreationOpen(false); setHomeClose(n => n + 1); setPedalOpen(true); }} /> : null} />
        {pedalPresence.shown && pedalReady && <PedalWindow readouts={readouts} bpm={bpm} closing={pedalPresence.closing} config={pedalCfg} onConfig={updatePedal} leds={leds} exp={expValue} onPress={id => runControl(id)} onExp={onExp} selected={pedalSel} onSelect={setPedalSel} learning={learning} onLearn={setLearning} midiActive={!!midi.active} onClose={() => { setPedalOpen(false); setLearning(null); }} />}
        {creationPresence.shown && <CreationWindow closing={creationPresence.closing} musicMode={connected ? musicMode : null} draft={creationDraft} onDraft={editDraft} busy={resourceBusy} progress={resourceProgress} currentChanged={currentChanged} onLoadCurrent={()=>useDiscDraft(selectedDisc)}
          onSave={d=>{void saveDraftOnly(d);}}
          onTry={d=>{void tryDraft(d);}} onWrite={tryDraft} auditionKey={soundingKey?.startsWith('creation:') ? soundingKey.slice(9) : null} onAudition={(key, d, scope) => auditionDraft(`creation:${key}`, d, scope)} onStopAudition={stopDiscPreview} bpm={Math.round(drumState.tempo)} onBpm={v => drumEngine.setBpm(v)} meter={meter} onMeter={setMeter} onMode={m => { if (creationSession.current) creationSession.current.modeChanged = true; void setMusicMode(m).catch(e => toast.error(`切换演奏模式失败: ${String(e)}`)); }} onClose={() => setCreationOpen(false)} chords={creationChords} />}
        <div className="window-dim" aria-hidden="true" />
        {fxPresence.shown && <div className={cn(fxEgg.bg ? "fx-window has-bg" : "fx-window", fxPresence.closing && 'closing')} style={fxEgg.style} role="dialog" aria-label="效果器" onClick={fxEgg.onShellClick}>
          <div className="fx-window-head">
            <span className="fx-window-title">效果器<small className={cn('fx-manual', musicMode === MANUAL_MODE && 'on')}>● 自由</small></span>
            <PresetBar library="tone" scope="tile1" buildCurrent={()=>({...buildTile1Preset(), ...(timbre ? {timbre} : {})})} onInitialize={()=>{void initializeTone();}} initializing={initializing}
              onLoad={(p) => { void applyTonePreset(p as Tile1Preset).catch(e=>toast.error(String(e))); }}
              onClearAll={handleClearTile1} getMuteWrap={getMuteWrap}/>
            <button type="button" className="fx-window-close fx-collapse" aria-label="收回效果器" onClick={() => setView('home')}><Minimize2 />收回</button>
          </div>
          <StudioEditor effectsPresets={<PresetBar scope="tile1" buildCurrent={buildTile1Preset} onLoad={p=>{void applyTile1Preset(p as Tile1Preset).catch(e=>toast.error(String(e)));}} />} selected={selectedFx} onSelected={setSelectedFx} onReadToneSlot={connected?readToneSlot:undefined} toneSlotNames={toneSlotNames} currentToneSlot={currentToneSlot} onLoadToneSlot={connected?loadToneSlot:undefined} order={tile1Order} activeModel={activeModel} values={paramValues}
            onOrderChange={handleSetTile1Order} onModelChange={setActiveModel} onChange={handleKnobChange}
            bypassed={bypassed} onBypass={handleBypass} timbre={timbre} presetName={snapshot?.presetName} onTimbre={handleTimbre} onStore={connected ? (slot,nameZh,nameEn) => storeToGuitar({slot,tone:timbre ?? '',nameZh,nameEn}) : undefined} onClearAll={() => { void handleClearTile1().catch(e=>toast.error(String(e))); }}/>
        </div>}
      </div>
      {logsPresence.shown && <div className={cn('float-card log-card', logsPresence.closing && 'closing')} role="dialog" aria-label="通讯日志"><div className="float-card-head"><span>通讯日志</span><button className="float-close" aria-label="关闭日志" onClick={()=>setLogsOpen(false)}>×</button></div><CommandLog logs={logs} onClear={clearLogs} connected={connected} onGet={debugGet}/></div>}
    </div>
  );
}
