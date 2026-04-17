import { createFileRoute } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import { ConnectionBar } from "@/components/ConnectionBar";
import { CommandLog } from "@/components/CommandLog";
import { EffectTab, ALL_PAGES } from "@/components/EffectTab";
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

function Index() {
  const { supported, connected, logs, connect, disconnect, send, clearLogs } = useSerial();

  const [tile1Order, setTile1Order] = useState<number[]>([]);
  const [tile0Slots, setTile0Slots] = useState<[boolean, boolean, boolean]>([
    false,
    false,
    false,
  ]);

  // Build the visible page list: Tile 0 enabled slots first (fixed order Comp→EQ→Reverb),
  // then Tile 1 algos in user-defined chain order. Each algo can map to multiple model pages.
  const visiblePages = useMemo(() => {
    const byId = new Map(ALL_PAGES.map((p) => [p.id, p]));
    const out: typeof ALL_PAGES = [];

    // Tile 0 in slot order
    ([0, 1, 2] as const).forEach((i) => {
      if (tile0Slots[i]) {
        const pid = TILE0_SLOT_PAGES[i + 1];
        const pg = byId.get(pid);
        if (pg) out.push(pg);
      }
    });

    // Tile 1 in chain order
    tile1Order.forEach((algoId) => {
      const pageIds = TILE1_ALGO_PAGES[algoId] ?? [];
      pageIds.forEach((pid) => {
        const pg = byId.get(pid);
        if (pg) out.push(pg);
      });
    });

    return out;
  }, [tile0Slots, tile1Order]);

  return (
    <div className="min-h-screen flex flex-col bg-background text-foreground">
      <header className="border-b border-border bg-card/80 backdrop-blur">
        <div className="px-4 py-3 flex items-baseline gap-3">
          <h1 className="text-base font-bold font-mono tracking-widest text-[hsl(var(--knob-glow))]">
            XMOS · SERIAL CONSOLE
          </h1>
          <span className="text-[10px] font-mono uppercase text-muted-foreground tracking-widest">
            v0.2 · Web Serial · ordered signal chain
          </span>
        </div>
      </header>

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

      <main className="flex-1 px-4 py-4 min-h-0">
        {visiblePages.length === 0 ? (
          <div className="rounded-md border border-dashed border-border bg-card/40 p-8 text-center">
            <div className="text-sm font-mono text-muted-foreground">
              No effects enabled.
            </div>
            <div className="text-xs font-mono text-muted-foreground/70 mt-2">
              Enable Tile 0 slots or add algorithms to the Tile 1 signal chain above
              to show parameter pages here, in chain order.
            </div>
          </div>
        ) : (
          <Tabs defaultValue={visiblePages[0].id} key={visiblePages.map((p) => p.id).join(",")} className="w-full">
            <ScrollArea className="w-full whitespace-nowrap rounded-md border border-border bg-card/40">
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

            {visiblePages.map((p, idx) => (
              <TabsContent key={p.id} value={p.id} className="mt-3">
                <div className="flex items-center justify-between mb-2 px-1">
                  <div>
                    <div className="text-sm font-bold font-mono">
                      <span className="text-[hsl(var(--knob-glow))] mr-2">#{idx + 1}</span>
                      {p.title}
                    </div>
                    <div className="text-[10px] font-mono text-muted-foreground">
                      Tile {p.tile} · prefix{" "}
                      <span className="text-[hsl(var(--knob-glow))]">{p.commandPrefix}</span> ·{" "}
                      {p.knobs.length} params
                    </div>
                  </div>
                </div>
                <EffectTab page={p} onSend={send} />
              </TabsContent>
            ))}
          </Tabs>
        )}
      </main>

      <CommandLog logs={logs} onClear={clearLogs} />
    </div>
  );
}
