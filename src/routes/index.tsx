import { createFileRoute } from "@tanstack/react-router";
import { useCallback, useMemo, useRef, useState } from "react";
import { ConnectionBar } from "@/components/ConnectionBar";
import { SerialPortPicker } from "@/components/SerialPortPicker";
import { CommandLog } from "@/components/CommandLog";
import { ALL_PAGES, buildCommand } from "@/components/EffectTab";
import { EffectStack } from "@/components/EffectStack";
import { GainsMutesPanel } from "@/components/GainsMutesPanel";
import { PresetBar, type Tile0Preset, type Tile1Preset, type PresetScope } from "@/components/PresetBar";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useSerial } from "@/hooks/useSerial";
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
  slotForPage,
  categoryForPage,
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
      { title: "XMOS Serial Console — Web Edition" },
      {
        name: "description",
        content:
          "Browser-based serial console for XMOS audio DSP boards. Tile 0 signal chain (5 slots), Tile 1 master bus (Comp/EQ/Reverb), master gains & mutes.",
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
function buildTileScript(opts: {
  tile: 0 | 1;
  slotCount: number;
  algoIds: number[];
  enables: boolean[];
  params: { slot: number; algoId: number; values: number[] }[];
  intro?: string;
  outro?: string;
}): string[] {
  const { tile, slotCount, algoIds, enables, params, intro, outro } = opts;
  const out: string[] = [];
  if (intro) out.push(intro);
  for (let s = 0; s < slotCount; s++) out.push(cmdSetSlotEnable(tile, s, false));
  for (let s = 0; s < slotCount; s++) out.push(cmdSetSlotClean(tile, s));
  out.push(cmdSetSlotAlgoSelect(tile, algoIds));
  for (const p of params) out.push(cmdSetAlgoParams(tile, p.slot, p.algoId, p.values));
  for (let s = 0; s < slotCount; s++) out.push(cmdSetSlotEnable(tile, s, !!enables[s]));
  if (outro) out.push(outro);
  return out;
}


function Index() {
  const { supported, connected, logs, connect, disconnect, send, clearLogs } = useSerial();

  // tile1Order = the freely-orderable chain (firmware tile 0)
  const [tile1Order, setTile1Order] = useState<number[]>([]);
  // tile0Slots = fixed master bus (firmware tile 1: comp/eq/reverb)
  const [tile0Slots, setTile0Slots] = useState<[boolean, boolean, boolean]>([
    false,
    false,
    false,
  ]);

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

  const sendRef = useRef(send);
  sendRef.current = send;
  const paramValuesRef = useRef(paramValues);
  paramValuesRef.current = paramValues;
  const tile1OrderRef = useRef(tile1Order);
  tile1OrderRef.current = tile1Order;
  const activeModelRef = useRef(activeModel);
  activeModelRef.current = activeModel;

  const [activeTile, setActiveTile] = useState<"0" | "1" | "io">("0");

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
          const algoIds = chainSlotAlgoIds(tile1OrderRef.current, nextActive);
          void (async () => {
            await sendRef.current(cmdSetSlotEnable(CHAIN_TILE, slot, false));
            await sendRef.current(cmdSetSlotClean(CHAIN_TILE, slot));
            await sendRef.current(cmdSetSlotAlgoSelect(CHAIN_TILE, algoIds));
            const cmd = buildCommand(page, nextArr, slot);
            if (cmd) await sendRef.current(cmd);
            await sendRef.current(cmdSetSlotEnable(CHAIN_TILE, slot, true));
          })();
          return;
        }
      }

      paramValuesRef.current = { ...paramValuesRef.current, ...updates };
      setParamValues(paramValuesRef.current);

      const slot = slotForPageNow(pageId);
      const cmd = buildCommand(page, nextArr, slot);
      if (cmd) send(cmd);
    },
    [send],
  );

  // Tab change in EffectStack — purely UI, no serial.
  const setActiveModel = useCallback((algoId: number, newPageId: string) => {
    setActiveModelState((s) => ({ ...s, [algoId]: newPageId }));
  }, []);

  // Push every model's ON/OFF state for an exclusive category (used on chain add / preset load).
  const syncExclusiveAlgoModels = useCallback(
    async (algoId: number, activePageId?: string) => {
      const ids = getAlgoModelPageIds(algoId);
      if (ids.length === 0) return;
      const active = activePageId ?? activeModelRef.current[algoId] ?? ids[0];
      const nextActive = { ...activeModelRef.current, [algoId]: active };
      activeModelRef.current = nextActive;
      const algoIds = chainSlotAlgoIds(tile1OrderRef.current, nextActive);

      // UI: only the active model stays ON.
      const nextParams = { ...paramValuesRef.current };
      for (const pid of ids) {
        const page = PAGE_BY_ID.get(pid);
        if (!page) continue;
        const offIdx = findOnOffKnobIndex(page);
        if (offIdx < 0) continue;
        const cur = nextParams[pid]?.slice() ?? page.knobs.map((k) => k.initial);
        cur[offIdx] = pid === active ? 0 : 255;
        nextParams[pid] = cur;
      }
      paramValuesRef.current = nextParams;
      setParamValues(nextParams);

      // Serial: standard refresh for this one slot.
      const activePage = PAGE_BY_ID.get(active);
      const slot = slotForPageNow(active);
      if (!activePage || slot === null || slot < 0) return;
      await sendRef.current(cmdSetSlotEnable(CHAIN_TILE, slot, false));
      await sleep(20);
      await sendRef.current(cmdSetSlotClean(CHAIN_TILE, slot));
      await sleep(20);
      await sendRef.current(cmdSetSlotAlgoSelect(CHAIN_TILE, algoIds));
      await sleep(20);
      const cmd = buildCommand(activePage, nextParams[active], slot);
      if (cmd) await sendRef.current(cmd);
      await sleep(20);
      await sendRef.current(cmdSetSlotEnable(CHAIN_TILE, slot, true));
    },
    [],
  );

  // Chain order change wrapper.
  const handleSetTile1Order = useCallback(
    (next: number[]) => {
      const prev = tile1OrderRef.current;
      const added = next.filter((id) => !prev.includes(id));
      setTile1Order(next);
      tile1OrderRef.current = next;
      added
        .filter((id) => EXCLUSIVE_ALGO_IDS.has(id))
        .forEach((id) => {
          setTimeout(() => {
            void syncExclusiveAlgoModels(id);
          }, 80);
        });
    },
    [syncExclusiveAlgoModels],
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
    const commands = buildTileScript({
      tile: CHAIN_TILE,
      slotCount: CHAIN_MAX_SLOTS,
      algoIds,
      enables: Array.from({ length: CHAIN_MAX_SLOTS }, (_, s) => s < order.length),
      params,
      intro: wrap.introCmd,
      outro: wrap.outroCmd,
    });

    return {
      tile1Order: order,
      paramValues: subset,
      activeModel: { ...activeModel },
      commands,
      muteIntroCmd: wrap.introCmd,
      muteOutroCmd: wrap.outroCmd,
    };
  }, [paramValues, tile1Order, activeModel]);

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

  // ---- Raw "push chain definition" helpers (used by legacy preset load + clear) ----
  const pushChain = async (order: number[], activeMap: Record<number, string>) => {
    const algoIds = chainSlotAlgoIds(order, activeMap);
    await sendRef.current(cmdSetSlotAlgoSelect(CHAIN_TILE, algoIds));
    for (let s = 0; s < CHAIN_MAX_SLOTS; s++) {
      await sendRef.current(cmdSetSlotEnable(CHAIN_TILE, s, s < order.length));
    }
  };

  const pushBus = async (slots: [boolean, boolean, boolean]) => {
    await sendRef.current(cmdSetSlotAlgoSelect(BUS_TILE, BUS_SLOT_ALGOIDS));
    await sendRef.current(cmdSetSlotEnable(BUS_TILE, 0, slots[0]));
    await sendRef.current(cmdSetSlotEnable(BUS_TILE, 1, slots[1]));
    await sendRef.current(cmdSetSlotEnable(BUS_TILE, 2, slots[2]));
  };

  // Replay a pre-baked command script verbatim — guarantees intro is first,
  // outro is last, and only the loaded modules' params hit the wire.
  const replayCommands = async (commands: string[]) => {
    for (const cmd of commands) {
      if (!cmd) continue;
      await sendRef.current(cmd);
      await sleep(20);
    }
  };

  const applyTile1Preset = useCallback(async (preset: Tile1Preset) => {
    // Sync UI state regardless of replay mode. Reset this tile's pages first so
    // the previous preset's AMP/CAB/DIST model can't stay "on" alongside the new one.
    const nextOrder = [...preset.tile1Order];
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
      await replayCommands(preset.commands);
      return;
    }

    // ----- Legacy path (presets saved before commands[] was added) -----
    if (preset.muteIntroCmd) {
      await sendRef.current(preset.muteIntroCmd);
      await sleep(20);
    }
    for (let s = 0; s < CHAIN_MAX_SLOTS; s++) {
      await sendRef.current(cmdSetSlotEnable(CHAIN_TILE, s, false));
    }
    await sleep(40);
    await pushChain(nextOrder, nextActive);
    await sleep(80);
    for (let i = 0; i < nextOrder.length; i++) {
      const catId = nextOrder[i];
      const ids = TILE1_ALGO_PAGES[catId] ?? [];
      const pid = isExclusiveAlgo(catId) && ids.length > 1 ? nextActive[catId] ?? ids[0] : ids[0];
      const page = PAGE_BY_ID.get(pid);
      const vals = preset.paramValues[pid] ?? paramValuesRef.current[pid];
      if (!page || !vals) continue;
      const cmd = buildCommand(page, vals, i);
      if (cmd) await sendRef.current(cmd);
      await sleep(40);
    }
    if (preset.muteOutroCmd) {
      await sleep(20);
      await sendRef.current(preset.muteOutroCmd);
    }
  }, []);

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

    // ----- Legacy path -----
    if (preset.muteIntroCmd) {
      await sendRef.current(preset.muteIntroCmd);
      await sleep(20);
    }
    await pushBus(nextSlots);
    await sleep(60);
    for (let i = 0; i < 3; i++) {
      if (!nextSlots[i]) continue;
      const pid = TILE0_SLOT_PAGES[i + 1];
      const page = PAGE_BY_ID.get(pid);
      const vals = preset.paramValues[pid];
      if (!page || !vals) continue;
      const cmd = buildCommand(page, vals, i);
      if (cmd) await sendRef.current(cmd);
      await sleep(40);
    }
    if (preset.muteOutroCmd) {
      await sleep(20);
      await sendRef.current(preset.muteOutroCmd);
    }
  }, []);

  const handleClearTile1 = useCallback(async () => {
    for (let s = 0; s < CHAIN_MAX_SLOTS; s++) {
      await sendRef.current(cmdSetSlotEnable(CHAIN_TILE, s, false));
    }
    for (let s = 0; s < CHAIN_MAX_SLOTS; s++) {
      await sendRef.current(cmdSetSlotClean(CHAIN_TILE, s));
    }
    await sendRef.current(cmdSetSlotAlgoSelect(CHAIN_TILE, Array(CHAIN_MAX_SLOTS).fill(0)));
    setTile1Order([]);
    tile1OrderRef.current = [];
    setParamValues((prev) => {
      const next = { ...prev };
      ALL_PAGES.forEach((p) => {
        if (p.tile === CHAIN_TILE) next[p.id] = p.knobs.map((k) => k.initial);
      });
      paramValuesRef.current = next;
      return next;
    });
  }, []);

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

  return (
    <div className="h-screen flex flex-col bg-background text-foreground overflow-hidden">
      <SerialPortPicker />
      <div className="shrink-0 border-b border-border/60">
        <ConnectionBar
          supported={supported}
          connected={connected}
          onConnect={connect}
          onDisconnect={disconnect}
          onSend={send}
          tile1Order={tile1Order}
          setTile1Order={handleSetTile1Order}
          tile0Slots={tile0Slots}
          setTile0Slots={setTile0Slots}
          activeModel={activeModel}
        />
        <PresetBar
          scope="tile1"
          buildCurrent={buildTile1Preset}
          onLoad={(p) => applyTile1Preset(p as Tile1Preset)}
          onClearAll={handleClearTile1}
          getMuteWrap={getMuteWrap}
        />
        <PresetBar
          scope="tile0"
          buildCurrent={buildTile0Preset}
          onLoad={(p) => applyTile0Preset(p as Tile0Preset)}
          onClearAll={handleClearTile0}
          getMuteWrap={getMuteWrap}
        />
      </div>

      <div className="flex-1 min-h-0 flex">
        <main className="flex-1 min-w-0 overflow-y-auto px-4 py-4">
          <Tabs
            value={activeTile}
            onValueChange={(v) => setActiveTile(v as "0" | "1" | "io")}
            className="w-full"
          >
            <TabsList className="bg-card/40 border border-border/60 h-auto p-1 mb-3 rounded-lg">
              <TabsTrigger
                value="0"
                className="text-[11px] font-mono px-4 rounded-md data-[state=active]:bg-primary/20 data-[state=active]:text-primary data-[state=active]:shadow-[0_0_0_1px_color-mix(in_oklab,var(--primary)_60%,transparent)]"
              >
                TILE 0 · Signal Chain
                <span className="ml-2 text-[10px] opacity-70 tabular-nums">{tile1Count}</span>
              </TabsTrigger>
              <TabsTrigger
                value="1"
                className="text-[11px] font-mono px-4 rounded-md data-[state=active]:bg-[hsl(var(--knob-glow)/0.18)] data-[state=active]:text-[hsl(var(--knob-glow))] data-[state=active]:shadow-[0_0_0_1px_hsl(var(--knob-glow)/0.5)]"
              >
                TILE 1 · Master Bus
                <span className="ml-2 text-[10px] opacity-70 tabular-nums">{tile0Count}</span>
              </TabsTrigger>
              <TabsTrigger
                value="io"
                className="text-[11px] font-mono px-4 rounded-md data-[state=active]:bg-[hsl(var(--signal)/0.18)] data-[state=active]:text-[hsl(var(--signal))] data-[state=active]:shadow-[0_0_0_1px_hsl(var(--signal)/0.5)]"
              >
                I/O · Gains & Mutes
              </TabsTrigger>
            </TabsList>

            <TabsContent value="0" className="mt-0">
              <EffectStack
                tile={1}
                tile1Order={tile1Order}
                tile0Slots={tile0Slots}
                activeModel={activeModel}
                setActiveModel={setActiveModel}
                paramValues={paramValues}
                onKnobChange={handleKnobChange}
              />
            </TabsContent>
            <TabsContent value="1" className="mt-0">
              <EffectStack
                tile={0}
                tile1Order={tile1Order}
                tile0Slots={tile0Slots}
                activeModel={activeModel}
                setActiveModel={setActiveModel}
                paramValues={paramValues}
                onKnobChange={handleKnobChange}
              />
            </TabsContent>
            <TabsContent value="io" className="mt-0">
              <GainsMutesPanel send={send} />
            </TabsContent>
          </Tabs>
        </main>

        <aside className="w-[340px] shrink-0 border-l border-border/60 bg-card/40 backdrop-blur flex flex-col min-h-0">
          <CommandLog logs={logs} onClear={clearLogs} />
        </aside>
      </div>
    </div>
  );
}
