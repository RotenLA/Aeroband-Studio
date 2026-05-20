import { createFileRoute } from "@tanstack/react-router";
import { useCallback, useMemo, useRef, useState } from "react";
import { ConnectionBar } from "@/components/ConnectionBar";
import { SerialPortPicker } from "@/components/SerialPortPicker";
import { CommandLog } from "@/components/CommandLog";
import { ALL_PAGES, buildCommand } from "@/components/EffectTab";
import { EffectStack } from "@/components/EffectStack";
import { GainsMutesPanel } from "@/components/GainsMutesPanel";
import { PresetBar, type Tile0Preset, type Tile1Preset } from "@/components/PresetBar";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useSerial } from "@/hooks/useSerial";
import {
  TILE0_SLOT_PAGES,
  TILE1_ALGO_PAGES,
  BUS_SLOT_ALGOIDS,
  CHAIN_TILE,
  BUS_TILE,
  CHAIN_MAX_SLOTS,
  cmdSetAlgoDef,
  cmdSetSlotEnable,
  cmdSetAlgoParams,
  slotForPage,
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

  // ---------------------------------------------------------------------------
  // Slot diff/apply helpers (def → enable → params)
  // ---------------------------------------------------------------------------

  /** Send params for the active page at a given chain slot. */
  const sendChainSlotParams = async (slot: number, order: number[], activeMap: Record<number, string>) => {
    const catId = order[slot];
    if (catId === undefined) return;
    const ids = TILE1_ALGO_PAGES[catId] ?? [];
    if (ids.length === 0) return;
    const pid = isExclusiveAlgo(catId) && ids.length > 1 ? activeMap[catId] ?? ids[0] : ids[0];
    const page = PAGE_BY_ID.get(pid);
    const vals = paramValuesRef.current[pid];
    if (!page || !vals) return;
    await sendRef.current(cmdSetAlgoParams(CHAIN_TILE, slot, page.algoId, vals));
  };

  /** Diff prev/next chain and emit def/enable/params per changed slot. */
  const applyChainDiff = async (
    prevOrder: number[],
    nextOrder: number[],
    activeMap: Record<number, string>,
  ) => {
    const prevAlgoIds = chainSlotAlgoIds(prevOrder, activeMap);
    const nextAlgoIds = chainSlotAlgoIds(nextOrder, activeMap);
    for (let s = 0; s < CHAIN_MAX_SLOTS; s++) {
      const p = prevAlgoIds[s] ?? 0;
      const n = nextAlgoIds[s] ?? 0;
      if (p === n && s < nextOrder.length && s < prevOrder.length) continue;
      if (s >= nextOrder.length) {
        if (s < prevOrder.length) {
          await sendRef.current(cmdSetSlotEnable(CHAIN_TILE, s, false));
          await sleep(20);
        }
        continue;
      }
      // Slot now occupied (and either new or algo changed)
      await sendRef.current(cmdSetAlgoDef(CHAIN_TILE, s, n));
      await sleep(20);
      await sendRef.current(cmdSetSlotEnable(CHAIN_TILE, s, true));
      await sleep(20);
      await sendChainSlotParams(s, nextOrder, activeMap);
      await sleep(20);
    }
  };

  /** Diff prev/next bus slots and emit def/enable/params per changed slot. */
  const applyBusDiff = async (
    prevSlots: [boolean, boolean, boolean],
    nextSlots: [boolean, boolean, boolean],
  ) => {
    for (let s = 0; s < 3; s++) {
      if (prevSlots[s] === nextSlots[s]) continue;
      if (nextSlots[s]) {
        const algo = BUS_SLOT_ALGOIDS[s];
        await sendRef.current(cmdSetAlgoDef(BUS_TILE, s, algo));
        await sleep(20);
        await sendRef.current(cmdSetSlotEnable(BUS_TILE, s, true));
        await sleep(20);
        const pid = TILE0_SLOT_PAGES[s + 1];
        const page = PAGE_BY_ID.get(pid);
        const vals = paramValuesRef.current[pid];
        if (page && vals) {
          await sendRef.current(cmdSetAlgoParams(BUS_TILE, s, page.algoId, vals));
        }
      } else {
        await sendRef.current(cmdSetSlotEnable(BUS_TILE, s, false));
      }
      await sleep(20);
    }
  };

  // ---------------------------------------------------------------------------
  // Knob change — just push params on the slot the page currently lives in.
  // ---------------------------------------------------------------------------
  const handleKnobChange = useCallback(
    (pageId: string, idx: number, v: number) => {
      const page = PAGE_BY_ID.get(pageId);
      if (!page) return;
      const cur = paramValuesRef.current[pageId];
      if (!cur || cur[idx] === v) return;

      const nextArr = cur.slice();
      nextArr[idx] = v;
      paramValuesRef.current = { ...paramValuesRef.current, [pageId]: nextArr };
      setParamValues(paramValuesRef.current);

      const slot = slotForPageNow(pageId);
      const cmd = buildCommand(page, nextArr, slot);
      if (cmd) send(cmd);
    },
    [send],
  );

  // Tab change in EffectStack — switching the active model within an exclusive
  // chain slot. We must re-def that slot with the new algo, re-enable, and push
  // the new model's params.
  const setActiveModel = useCallback((algoId: number, newPageId: string) => {
    const prevPid = activeModelRef.current[algoId];
    if (prevPid === newPageId) return;
    const nextActive = { ...activeModelRef.current, [algoId]: newPageId };
    activeModelRef.current = nextActive;
    setActiveModelState(nextActive);

    const slot = tile1OrderRef.current.indexOf(algoId);
    if (slot < 0) return; // category not currently in chain — UI only
    const newPage = PAGE_BY_ID.get(newPageId);
    if (!newPage) return;
    void (async () => {
      await sendRef.current(cmdSetAlgoDef(CHAIN_TILE, slot, newPage.algoId));
      await sleep(20);
      await sendRef.current(cmdSetSlotEnable(CHAIN_TILE, slot, true));
      await sleep(20);
      const vals = paramValuesRef.current[newPageId] ?? newPage.knobs.map((k) => k.initial);
      await sendRef.current(cmdSetAlgoParams(CHAIN_TILE, slot, newPage.algoId, vals));
    })();
  }, []);

  // Chain order change wrapper: diff & emit.
  const handleSetTile1Order = useCallback((next: number[]) => {
    const prev = tile1OrderRef.current;
    setTile1Order(next);
    tile1OrderRef.current = next;
    void applyChainDiff(prev, next, activeModelRef.current);
  }, []);

  // Bus slot toggle wrapper: diff & emit.
  const handleSetTile0Slots = useCallback((next: [boolean, boolean, boolean]) => {
    const prev = tile0Slots;
    setTile0Slots(next);
    void applyBusDiff(prev, next);
  }, [tile0Slots]);

  const tile1Count = useMemo(() => {
    return tile1Order.reduce((acc, aid) => {
      const ids = TILE1_ALGO_PAGES[aid] ?? [];
      if (ids.length === 0) return acc;
      return acc + (isExclusiveAlgo(aid) && ids.length > 1 ? 1 : ids.length);
    }, 0);
  }, [tile1Order]);
  const tile0Count = tile0Slots.filter(Boolean).length;

  // ---- Preset wiring ----
  const buildTile1Preset = useCallback(() => {
    const subset: Record<string, number[]> = {};
    ALL_PAGES.forEach((p) => {
      if (p.tile === CHAIN_TILE && paramValues[p.id]) {
        subset[p.id] = paramValues[p.id].slice();
      }
    });
    return {
      tile1Order: [...tile1Order],
      paramValues: subset,
      activeModel: { ...activeModel },
    };
  }, [paramValues, tile1Order, activeModel]);

  const buildTile0Preset = useCallback(() => {
    const subset: Record<string, number[]> = {};
    ALL_PAGES.forEach((p) => {
      if (p.tile === BUS_TILE && paramValues[p.id]) {
        subset[p.id] = paramValues[p.id].slice();
      }
    });
    return {
      tile0Slots: [...tile0Slots] as [boolean, boolean, boolean],
      paramValues: subset,
    };
  }, [paramValues, tile0Slots]);

  const applyTile1Preset = useCallback(async (preset: Tile1Preset) => {
    // 1. Wipe every chain slot first so def→enable starts from a known state.
    for (let s = 0; s < CHAIN_MAX_SLOTS; s++) {
      await sendRef.current(cmdSetSlotEnable(CHAIN_TILE, s, false));
      await sleep(15);
    }

    const nextOrder = [...preset.tile1Order];
    const nextActive = { ...activeModelRef.current, ...(preset.activeModel ?? {}) };
    const mergedParams = { ...paramValuesRef.current, ...preset.paramValues };
    paramValuesRef.current = mergedParams;
    setParamValues(mergedParams);
    activeModelRef.current = nextActive;
    setActiveModelState(nextActive);
    tile1OrderRef.current = nextOrder;
    setTile1Order(nextOrder);
    await sleep(40);

    // 2. Apply diff against an empty chain → emits def + enable + params per occupied slot.
    await applyChainDiff([], nextOrder, nextActive);
  }, []);

  const applyTile0Preset = useCallback(async (preset: Tile0Preset) => {
    const nextSlots = [...preset.tile0Slots] as [boolean, boolean, boolean];
    const mergedParams = { ...paramValuesRef.current, ...preset.paramValues };
    paramValuesRef.current = mergedParams;
    setParamValues(mergedParams);

    // Wipe bus slots first.
    for (let s = 0; s < 3; s++) {
      await sendRef.current(cmdSetSlotEnable(BUS_TILE, s, false));
      await sleep(15);
    }
    setTile0Slots(nextSlots);
    await sleep(40);
    await applyBusDiff([false, false, false], nextSlots);
  }, []);

  const handleClearTile1 = useCallback(async () => {
    for (let s = 0; s < CHAIN_MAX_SLOTS; s++) {
      await sendRef.current(cmdSetSlotEnable(CHAIN_TILE, s, false));
      await sleep(15);
    }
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
      await sleep(15);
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
        />
        <PresetBar
          scope="tile0"
          buildCurrent={buildTile0Preset}
          onLoad={(p) => applyTile0Preset(p as Tile0Preset)}
          onClearAll={handleClearTile0}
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
