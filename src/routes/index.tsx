import { createFileRoute } from "@tanstack/react-router";
import { useCallback, useMemo, useRef, useState } from "react";
import { ConnectionBar } from "@/components/ConnectionBar";
import { CommandLog } from "@/components/CommandLog";
import { ALL_PAGES, buildCommand } from "@/components/EffectTab";
import { EffectStack } from "@/components/EffectStack";
import { PresetBar, type Tile0Preset, type Tile1Preset } from "@/components/PresetBar";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useSerial } from "@/hooks/useSerial";
import { TILE0_SLOT_PAGES, TILE1_ALGO_PAGES } from "@/config/effects";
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
          "Browser-based serial console for XMOS audio DSP boards. Ordered signal chain, 0–255 knobs, 1:1 MATLAB GUI replica.",
      },
    ],
  }),
});

const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

function Index() {
  const { supported, connected, logs, connect, disconnect, send, clearLogs } = useSerial();

  const [tile1Order, setTile1Order] = useState<number[]>([]);
  const [tile0Slots, setTile0Slots] = useState<[boolean, boolean, boolean]>([
    false,
    false,
    false,
  ]);

  // Active model per multi-model algo (algoId -> page id). Defaults to first.
  const [activeModel, setActiveModelState] = useState<Record<number, string>>(() => {
    const init: Record<number, string> = {};
    [1, 2, 8].forEach((aid) => {
      const ids = getAlgoModelPageIds(aid);
      if (ids.length) init[aid] = ids[0];
    });
    return init;
  });

  // Centralized knob values per page id, lazily initialized from defaults.
  const [paramValues, setParamValues] = useState<Record<string, number[]>>(() => {
    const init: Record<string, number[]> = {};
    ALL_PAGES.forEach((p) => {
      init[p.id] = p.knobs.map((k) => k.initial);
    });
    return init;
  });

  // Latest send fn ref for use inside async preset loaders without re-renders.
  const sendRef = useRef(send);
  sendRef.current = send;
  const paramValuesRef = useRef(paramValues);
  paramValuesRef.current = paramValues;

  // Top-level Tile tab.
  const [activeTile, setActiveTile] = useState<"0" | "1">("1");

  // Find which exclusive algo (if any) a given page belongs to.
  const findExclusiveAlgoForPage = (pageId: string): number | null => {
    for (const aid of [1, 2, 8]) {
      const ids = getAlgoModelPageIds(aid);
      if (ids.includes(pageId)) return aid;
    }
    return null;
  };

  const handleKnobChange = useCallback(
    (pageId: string, idx: number, v: number) => {
      const page = ALL_PAGES.find((p) => p.id === pageId);
      if (!page) return;
      const cur = paramValuesRef.current[pageId];
      if (!cur || cur[idx] === v) return;

      const knob = page.knobs[idx];
      const isOnOff = knob.map.kind === "onoff";
      const isTurningOn = isOnOff && v === 0; // 0 = ON
      const exclusiveAlgo = isTurningOn ? findExclusiveAlgoForPage(pageId) : null;

      const nextArr = cur.slice();
      nextArr[idx] = v;
      const updates: Record<string, number[]> = { [pageId]: nextArr };

      // Exclusive ON: first send OFF to every sibling model that is currently ON.
      if (exclusiveAlgo !== null) {
        const siblingIds = getAlgoModelPageIds(exclusiveAlgo).filter(
          (sid) => sid !== pageId,
        );
        siblingIds.forEach((sid) => {
          const sPage = ALL_PAGES.find((p) => p.id === sid);
          if (!sPage) return;
          const sOffIdx = findOnOffKnobIndex(sPage);
          if (sOffIdx < 0) return;
          const sCur = paramValuesRef.current[sid];
          if (!sCur || sCur[sOffIdx] === 255) return; // already OFF
          const sNext = sCur.slice();
          sNext[sOffIdx] = 255;
          updates[sid] = sNext;
          send(buildCommand(sPage, sNext));
        });
      }

      // Commit state, then send this page's command (full param payload).
      paramValuesRef.current = { ...paramValuesRef.current, ...updates };
      setParamValues(paramValuesRef.current);
      send(buildCommand(page, nextArr));
    },
    [send],
  );

  // Switching tabs is a pure UI operation: do NOT send any serial commands.
  const setActiveModel = useCallback((algoId: number, newPageId: string) => {
    setActiveModelState((s) => ({ ...s, [algoId]: newPageId }));
  }, []);

  // Send the ON/OFF state for every model of an exclusive algo (Amp/Cab/Dist).
  // Active model = ON (0), all sibling models = OFF (255).
  // Used both when re-adding the algo to the chain and when loading presets.
  const syncExclusiveAlgoModels = useCallback(
    async (algoId: number, activePageId?: string) => {
      const ids = getAlgoModelPageIds(algoId);
      if (ids.length === 0) return;
      const active = activePageId ?? activeModel[algoId] ?? ids[0];
      for (const pid of ids) {
        const page = ALL_PAGES.find((p) => p.id === pid);
        if (!page) continue;
        const offIdx = findOnOffKnobIndex(page);
        if (offIdx < 0) continue;
        const cur = paramValuesRef.current[pid]?.slice() ?? page.knobs.map((k) => k.initial);
        cur[offIdx] = pid === active ? 0 : 255;
        const next = { ...paramValuesRef.current, [pid]: cur };
        paramValuesRef.current = next;
        setParamValues(next);
        await sendRef.current(buildCommand(page, cur));
        await sleep(20);
      }
    },
    [activeModel],
  );

  // Wrap setTile1Order: detect newly-added exclusive algos and broadcast their
  // model ON/OFF states so firmware always knows which model is active —
  // even after toggling the algo OFF and back ON from the toolbar.
  const handleSetTile1Order = useCallback(
    (next: number[]) => {
      const prev = tile1Order;
      const added = next.filter((id) => !prev.includes(id));
      setTile1Order(next);
      // Fire-and-forget: serial sends are async but UI shouldn't wait.
      added
        .filter((id) => EXCLUSIVE_ALGO_IDS.has(id))
        .forEach((id) => {
          // small delay so chain command (sent by ConnectionBar) lands first
          setTimeout(() => {
            void syncExclusiveAlgoModels(id);
          }, 80);
        });
    },
    [tile1Order, syncExclusiveAlgoModels],
  );

  // Counts for top tabs.
  const tile1Count = useMemo(() => {
    return tile1Order.reduce((acc, aid) => {
      const ids = TILE1_ALGO_PAGES[aid] ?? [];
      if (ids.length === 0) return acc;
      // Multi-model categories count as 1 visible block
      return acc + (isExclusiveAlgo(aid) && ids.length > 1 ? 1 : ids.length);
    }, 0);
  }, [tile1Order]);
  const tile0Count = tile0Slots.filter(Boolean).length;

  // ---- Preset wiring (split: Tile 1 and Tile 0 are independent) ----
  const buildTile1Preset = useCallback(() => {
    // Only include knob values for pages that belong to Tile 1.
    const subset: Record<string, number[]> = {};
    ALL_PAGES.forEach((p) => {
      if (p.tile === 1 && paramValues[p.id]) {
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
      if (p.tile === 0 && paramValues[p.id]) {
        subset[p.id] = paramValues[p.id].slice();
      }
    });
    return {
      tile0Slots: [...tile0Slots] as [boolean, boolean, boolean],
      paramValues: subset,
    };
  }, [paramValues, tile0Slots]);

  const sendTile1Cmd = (order: number[]) =>
    sendRef.current(
      order.length === 0 ? "CD1ABEF00=0" : `CD1ABEF0${order.length}=${order.join(" ")}`,
    );

  const sendTile0Cmd = (slots: [boolean, boolean, boolean]) => {
    const v = [slots[0] ? 1 : 0, slots[1] ? 2 : 0, slots[2] ? 3 : 0];
    return sendRef.current(
      v.some((x) => x !== 0) ? `CD0ABEF03=${v.join(" ")}` : "CD0ABEF00=0",
    );
  };

  const applyTile1Preset = useCallback(async (preset: Tile1Preset) => {
    // Reset Tile 1 chain first so firmware drops removed algos.
    await sendRef.current("CD1ABEF00=0");
    await sleep(60);

    const nextOrder = [...preset.tile1Order];
    setTile1Order(nextOrder);
    const mergedParams = { ...paramValuesRef.current, ...preset.paramValues };
    paramValuesRef.current = mergedParams;
    setParamValues(mergedParams);
    if (preset.activeModel) {
      setActiveModelState((s) => ({ ...s, ...preset.activeModel }));
    }

    await sendTile1Cmd(nextOrder);
    await sleep(80);

    const byId = new Map(ALL_PAGES.map((p) => [p.id, p]));

    // Step 1: explicitly send OFF for EVERY model of every exclusive algo
    // present in this preset's chain, so firmware starts from a known clean
    // state before we apply the active-model parameters below.
    for (const algoId of nextOrder) {
      if (!EXCLUSIVE_ALGO_IDS.has(algoId)) continue;
      const ids = getAlgoModelPageIds(algoId);
      for (const pid of ids) {
        const page = byId.get(pid);
        if (!page) continue;
        const offIdx = findOnOffKnobIndex(page);
        if (offIdx < 0) continue;
        const cur = (paramValuesRef.current[pid] ?? page.knobs.map((k) => k.initial)).slice();
        cur[offIdx] = 255;
        await sendRef.current(buildCommand(page, cur));
        await sleep(20);
      }
    }

    // Step 2: send the active-model parameter payload for each algo (which
    // carries ON in its on/off slot for exclusive algos) and the params for
    // single-model algos.
    const orderedPageIds: string[] = [];
    nextOrder.forEach((algoId) => {
      const ids = TILE1_ALGO_PAGES[algoId] ?? [];
      if (isExclusiveAlgo(algoId) && ids.length > 1) {
        const active = preset.activeModel?.[algoId] ?? ids[0];
        orderedPageIds.push(active);
      } else {
        ids.forEach((pid) => orderedPageIds.push(pid));
      }
    });

    for (const pid of orderedPageIds) {
      const page = byId.get(pid);
      const vals = preset.paramValues[pid];
      if (!page || !vals) continue;
      await sendRef.current(buildCommand(page, vals));
      await sleep(40);
    }
  }, []);

  const applyTile0Preset = useCallback(async (preset: Tile0Preset) => {
    await sendRef.current("CD0ABEF00=0");
    await sleep(60);

    const nextSlots = [...preset.tile0Slots] as [boolean, boolean, boolean];
    setTile0Slots(nextSlots);
    const mergedParams = { ...paramValuesRef.current, ...preset.paramValues };
    paramValuesRef.current = mergedParams;
    setParamValues(mergedParams);

    await sendTile0Cmd(nextSlots);
    await sleep(80);

    const byId = new Map(ALL_PAGES.map((p) => [p.id, p]));
    const orderedPageIds: string[] = [];
    ([0, 1, 2] as const).forEach((i) => {
      if (nextSlots[i]) orderedPageIds.push(TILE0_SLOT_PAGES[i + 1]);
    });

    for (const pid of orderedPageIds) {
      const page = byId.get(pid);
      const vals = preset.paramValues[pid];
      if (!page || !vals) continue;
      await sendRef.current(buildCommand(page, vals));
      await sleep(40);
    }
  }, []);

  const handleClearTile1 = useCallback(async () => {
    await sendRef.current("CD1ABEF00=0");
    setTile1Order([]);
    setParamValues((prev) => {
      const next = { ...prev };
      ALL_PAGES.forEach((p) => {
        if (p.tile === 1) next[p.id] = p.knobs.map((k) => k.initial);
      });
      paramValuesRef.current = next;
      return next;
    });
  }, []);

  const handleClearTile0 = useCallback(async () => {
    await sendRef.current("CD0ABEF00=0");
    setTile0Slots([false, false, false]);
    setParamValues((prev) => {
      const next = { ...prev };
      ALL_PAGES.forEach((p) => {
        if (p.tile === 0) next[p.id] = p.knobs.map((k) => k.initial);
      });
      paramValuesRef.current = next;
      return next;
    });
  }, []);

  return (
    <div className="h-screen flex flex-col bg-background text-foreground overflow-hidden">
      {/* Top toolbar: brand + connection + workbench chips + presets */}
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

      {/* Body: main params on the left, log sidebar on the right */}
      <div className="flex-1 min-h-0 flex">
        <main className="flex-1 min-w-0 overflow-y-auto px-4 py-4">
          <Tabs
            value={activeTile}
            onValueChange={(v) => setActiveTile(v as "0" | "1")}
            className="w-full"
          >
            <TabsList className="bg-card/40 border border-border/60 h-auto p-1 mb-3 rounded-lg">
              <TabsTrigger
                value="1"
                className="text-[11px] font-mono px-4 rounded-md data-[state=active]:bg-primary/20 data-[state=active]:text-primary data-[state=active]:shadow-[0_0_0_1px_color-mix(in_oklab,var(--primary)_60%,transparent)]"
              >
                TILE 1 · Signal Chain
                <span className="ml-2 text-[10px] opacity-70 tabular-nums">{tile1Count}</span>
              </TabsTrigger>
              <TabsTrigger
                value="0"
                className="text-[11px] font-mono px-4 rounded-md data-[state=active]:bg-[hsl(var(--knob-glow)/0.18)] data-[state=active]:text-[hsl(var(--knob-glow))] data-[state=active]:shadow-[0_0_0_1px_hsl(var(--knob-glow)/0.5)]"
              >
                TILE 0 · Master Slots
                <span className="ml-2 text-[10px] opacity-70 tabular-nums">{tile0Count}</span>
              </TabsTrigger>
            </TabsList>

            <TabsContent value="1" className="mt-0">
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
            <TabsContent value="0" className="mt-0">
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
          </Tabs>
        </main>

        {/* Right sidebar: live command log + activity scope */}
        <aside className="w-[340px] shrink-0 border-l border-border/60 bg-card/40 backdrop-blur flex flex-col min-h-0">
          <CommandLog logs={logs} onClear={clearLogs} />
        </aside>
      </div>
    </div>
  );
}
