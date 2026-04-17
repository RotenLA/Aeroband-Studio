import { createFileRoute } from "@tanstack/react-router";
import { useCallback, useMemo, useRef, useState } from "react";
import { ConnectionBar } from "@/components/ConnectionBar";
import { CommandLog } from "@/components/CommandLog";
import { EffectTab, ALL_PAGES, buildCommand } from "@/components/EffectTab";
import { PresetBar, type Preset } from "@/components/PresetBar";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { ScrollArea, ScrollBar } from "@/components/ui/scroll-area";
import { useSerial } from "@/hooks/useSerial";
import { TILE0_SLOT_PAGES, TILE1_ALGO_PAGES } from "@/config/effects";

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

  const visiblePages = useMemo(() => {
    const byId = new Map(ALL_PAGES.map((p) => [p.id, p]));
    const out: typeof ALL_PAGES = [];
    ([0, 1, 2] as const).forEach((i) => {
      if (tile0Slots[i]) {
        const pid = TILE0_SLOT_PAGES[i + 1];
        const pg = byId.get(pid);
        if (pg) out.push(pg);
      }
    });
    tile1Order.forEach((algoId) => {
      const pageIds = TILE1_ALGO_PAGES[algoId] ?? [];
      pageIds.forEach((pid) => {
        const pg = byId.get(pid);
        if (pg) out.push(pg);
      });
    });
    return out;
  }, [tile0Slots, tile1Order]);

  const handleKnobChange = useCallback(
    (pageId: string, idx: number, v: number) => {
      const page = ALL_PAGES.find((p) => p.id === pageId);
      if (!page) return;
      setParamValues((prev) => {
        const cur = prev[pageId];
        if (cur[idx] === v) return prev;
        const nextArr = cur.slice();
        nextArr[idx] = v;
        send(buildCommand(page, nextArr));
        return { ...prev, [pageId]: nextArr };
      });
    },
    [send],
  );

  // ---- Preset wiring ----
  const buildCurrentPreset = useCallback(() => {
    // Save only currently-visible pages' values (the meaningful ones).
    const subset: Record<string, number[]> = {};
    visiblePages.forEach((p) => {
      subset[p.id] = paramValues[p.id].slice();
    });
    return {
      tile0Slots: [...tile0Slots] as [boolean, boolean, boolean],
      tile1Order: [...tile1Order],
      paramValues: subset,
    };
  }, [visiblePages, paramValues, tile0Slots, tile1Order]);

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

    // 3. Re-enable algos in saved order.
    sendTile0Cmd(preset.tile0Slots);
    await sleep(20);
    sendTile1Cmd(preset.tile1Order);
    await sleep(30);

    // 4. Push every saved knob group, in chain order (tile0 slots first, then tile1 order).
    const byId = new Map(ALL_PAGES.map((p) => [p.id, p]));
    const orderedPageIds: string[] = [];
    ([0, 1, 2] as const).forEach((i) => {
      if (preset.tile0Slots[i]) orderedPageIds.push(TILE0_SLOT_PAGES[i + 1]);
    });
    preset.tile1Order.forEach((algoId) => {
      (TILE1_ALGO_PAGES[algoId] ?? []).forEach((pid) => orderedPageIds.push(pid));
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
            v0.4 · Web Serial · device panels
          </span>
        </div>
      </header>

      {/* Two-column layout: main params on the left, control sidebar on the right */}
      <div className="flex-1 min-h-0 flex">
        {/* MAIN — params */}
        <main className="flex-1 min-w-0 overflow-y-auto px-4 py-4">
          {visiblePages.length === 0 ? (
            <div className="rounded-md border border-dashed border-border bg-card/40 p-12 text-center">
              <div className="text-sm font-mono text-muted-foreground">
                No effects enabled.
              </div>
              <div className="text-xs font-mono text-muted-foreground/70 mt-2">
                Use the right sidebar to enable Tile 0 slots or build a Tile 1 signal chain.
              </div>
            </div>
          ) : (
            <Tabs
              defaultValue={visiblePages[0].id}
              key={visiblePages.map((p) => p.id).join(",")}
              className="w-full"
            >
              <ScrollArea className="w-full whitespace-nowrap rounded-md border border-border bg-card/40 mb-3">
                <TabsList className="inline-flex h-auto bg-transparent p-1 gap-0.5">
                  {visiblePages.map((p, idx) => (
                    <TabsTrigger
                      key={p.id}
                      value={p.id}
                      className="text-xs font-mono data-[state=active]:bg-[hsl(var(--knob-glow)/0.18)] data-[state=active]:text-[hsl(var(--knob-glow))]"
                    >
                      <span className="mr-1.5 text-[9px] opacity-60">
                        {idx + 1}·T{p.tile}
                      </span>
                      {p.title}
                    </TabsTrigger>
                  ))}
                </TabsList>
                <ScrollBar orientation="horizontal" />
              </ScrollArea>

              {visiblePages.map((p) => (
                <TabsContent key={p.id} value={p.id} className="mt-0">
                  <EffectTab
                    page={p}
                    values={paramValues[p.id]}
                    onChange={(idx, v) => handleKnobChange(p.id, idx, v)}
                  />
                </TabsContent>
              ))}
            </Tabs>
          )}
        </main>

        {/* SIDEBAR — connection / chain / presets / log */}
        <aside className="w-[380px] shrink-0 border-l border-border bg-card/60 backdrop-blur flex flex-col min-h-0">
          <div className="flex-1 overflow-y-auto">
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
            <div className="p-3">
              <PresetBar
                buildCurrent={buildCurrentPreset}
                onLoad={applyPreset}
                onClearAll={handleClearAll}
              />
            </div>
          </div>
          <div className="shrink-0">
            <CommandLog logs={logs} onClear={clearLogs} />
          </div>
        </aside>
      </div>
    </div>
  );
}
