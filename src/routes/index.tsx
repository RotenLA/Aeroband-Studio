import { createFileRoute } from "@tanstack/react-router";
import { useCallback, useMemo, useRef, useState } from "react";
import { ConnectionBar } from "@/components/ConnectionBar";
import { CommandLog } from "@/components/CommandLog";
import { ALL_PAGES, buildCommand } from "@/components/EffectTab";
import { EffectStack, switchExclusiveModel } from "@/components/EffectStack";
import { PresetBar, type Preset } from "@/components/PresetBar";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useSerial } from "@/hooks/useSerial";
import { TILE0_SLOT_PAGES, TILE1_ALGO_PAGES } from "@/config/effects";
import {
  isExclusiveAlgo,
  findOnOffKnobIndex,
  getAlgoModelPageIds,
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

  // ---- Preset wiring ----
  const buildCurrentPreset = useCallback(() => {
    // Save knob values for every page (so model-switch state is fully restored).
    const subset: Record<string, number[]> = {};
    Object.entries(paramValues).forEach(([k, v]) => {
      subset[k] = v.slice();
    });
    return {
      tile0Slots: [...tile0Slots] as [boolean, boolean, boolean],
      tile1Order: [...tile1Order],
      paramValues: subset,
      activeModel: { ...activeModel },
    };
  }, [paramValues, tile0Slots, tile1Order, activeModel]);

  const sendTile1Cmd = (order: number[]) =>
    sendRef.current(
      order.length === 0 ? "CD1ABEF00=0" : `CD1ABEF0${order.length}=${order.join(" ")}`,
    );

  const sendTile0Cmd = (slots: [boolean, boolean, boolean]) => {
    const v = [slots[0] ? 1 : 0, slots[1] ? 2 : 0, slots[2] ? 3 : 0];
    sendRef.current(v.some((x) => x !== 0) ? `CD0ABEF03=${v.join(" ")}` : "CD0ABEF00=0");
  };

  const applyPreset = useCallback(async (preset: Preset) => {
    // 1. Clear both tiles first so the firmware drops any algo not in the new chain.
    await sendRef.current("CD0ABEF00=0");
    await sleep(20);
    await sendRef.current("CD1ABEF00=0");
    await sleep(20);

    // 2. Update local state to match preset.
    setTile0Slots([...preset.tile0Slots] as [boolean, boolean, boolean]);
    setTile1Order([...preset.tile1Order]);
    setParamValues((prev) => ({ ...prev, ...preset.paramValues }));
    if (preset.activeModel) {
      setActiveModelState({ ...preset.activeModel });
    }

    // 3. Re-enable algos in saved order.
    sendTile0Cmd(preset.tile0Slots);
    await sleep(20);
    sendTile1Cmd(preset.tile1Order);
    await sleep(30);

    // 4. Push every saved knob group, in chain order.
    //    For exclusive multi-model algos, only push the active model.
    const byId = new Map(ALL_PAGES.map((p) => [p.id, p]));
    const orderedPageIds: string[] = [];
    ([0, 1, 2] as const).forEach((i) => {
      if (preset.tile0Slots[i]) orderedPageIds.push(TILE0_SLOT_PAGES[i + 1]);
    });
    preset.tile1Order.forEach((algoId) => {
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
      await sleep(20);
    }
  }, []);

  const handleClearAll = useCallback(async () => {
    await sendRef.current("CD0ABEF00=0");
    await sleep(20);
    await sendRef.current("CD1ABEF00=0");
    setTile0Slots([false, false, false]);
    setTile1Order([]);
    // Reset all knob values to defaults.
    setParamValues(() => {
      const init: Record<string, number[]> = {};
      ALL_PAGES.forEach((p) => {
        init[p.id] = p.knobs.map((k) => k.initial);
      });
      return init;
    });
  }, []);

  return (
    <div className="h-screen flex flex-col bg-background text-foreground overflow-hidden">
      <header className="border-b border-border bg-card/80 backdrop-blur shrink-0">
        <div className="px-4 py-2.5 flex items-baseline gap-3">
          <h1 className="text-base font-bold font-mono tracking-widest text-[hsl(var(--knob-glow))]">
            XMOS · SERIAL CONSOLE
          </h1>
          <span className="text-[10px] font-mono uppercase text-muted-foreground tracking-widest">
            v0.5 · Web Serial · grouped tiles
          </span>
        </div>
      </header>

      {/* Top toolbar: connection / chains / presets (back at top, full width) */}
      <div className="shrink-0 border-b border-border bg-card/40">
        <ConnectionBar
          supported={supported}
          connected={connected}
          onConnect={connect}
          onDisconnect={disconnect}
          onSend={send}
          tile1Order={tile1Order}
          setTile1Order={setTile1Order}
          tile0Slots={tile0Slots}
          setTile0Slots={setTile0Slots}
        />
        <div className="px-4 py-2 border-t border-border/60">
          <PresetBar
            buildCurrent={buildCurrentPreset}
            onLoad={applyPreset}
            onClearAll={handleClearAll}
          />
        </div>
      </div>

      {/* Body: main params on the left, log sidebar on the right */}
      <div className="flex-1 min-h-0 flex">
        <main className="flex-1 min-w-0 overflow-y-auto px-4 py-4">
          <Tabs
            value={activeTile}
            onValueChange={(v) => setActiveTile(v as "0" | "1")}
            className="w-full"
          >
            <TabsList className="bg-card/60 border border-border h-auto p-1 mb-3">
              <TabsTrigger
                value="1"
                className="text-xs font-mono px-4 data-[state=active]:bg-[hsl(var(--knob-glow)/0.18)] data-[state=active]:text-[hsl(var(--knob-glow))]"
              >
                TILE 1 · Signal Chain
                <span className="ml-2 text-[10px] opacity-60">{tile1Count}</span>
              </TabsTrigger>
              <TabsTrigger
                value="0"
                className="text-xs font-mono px-4 data-[state=active]:bg-[hsl(var(--knob-glow)/0.18)] data-[state=active]:text-[hsl(var(--knob-glow))]"
              >
                TILE 0 · Master Slots
                <span className="ml-2 text-[10px] opacity-60">{tile0Count}</span>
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

        {/* Right sidebar: live command log only */}
        <aside className="w-[340px] shrink-0 border-l border-border bg-card/60 backdrop-blur flex flex-col min-h-0">
          <CommandLog logs={logs} onClear={clearLogs} />
        </aside>
      </div>
    </div>
  );
}
