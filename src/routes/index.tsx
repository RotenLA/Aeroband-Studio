import { createFileRoute } from "@tanstack/react-router";
import { useMemo } from "react";
import { ConnectionBar } from "@/components/ConnectionBar";
import { CommandLog } from "@/components/CommandLog";
import { EffectTab, ALL_PAGES } from "@/components/EffectTab";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { ScrollArea, ScrollBar } from "@/components/ui/scroll-area";
import { useSerial } from "@/hooks/useSerial";

export const Route = createFileRoute("/")({
  component: Index,
  head: () => ({
    meta: [
      { title: "XMOS Serial Console — Web Edition" },
      {
        name: "description",
        content:
          "Browser-based serial console for XMOS audio DSP boards. 30 effect tabs, 0–255 knobs, 1:1 MATLAB GUI replica.",
      },
    ],
  }),
});

function Index() {
  const { supported, connected, logs, connect, disconnect, send, clearLogs } = useSerial();

  const pages = useMemo(() => ALL_PAGES, []);

  return (
    <div className="min-h-screen flex flex-col bg-background text-foreground">
      <header className="border-b border-border bg-card/80 backdrop-blur">
        <div className="px-4 py-3 flex items-baseline gap-3">
          <h1 className="text-base font-bold font-mono tracking-widest text-[hsl(var(--knob-glow))]">
            XMOS · SERIAL CONSOLE
          </h1>
          <span className="text-[10px] font-mono uppercase text-muted-foreground tracking-widest">
            v0.1 · Web Serial · 30 effects
          </span>
        </div>
      </header>

      <ConnectionBar
        supported={supported}
        connected={connected}
        onConnect={connect}
        onDisconnect={disconnect}
        onSend={send}
      />

      <main className="flex-1 px-4 py-4 min-h-0">
        <Tabs defaultValue={pages[0].id} className="w-full">
          <ScrollArea className="w-full whitespace-nowrap rounded-md border border-border bg-card/40">
            <TabsList className="inline-flex h-auto bg-transparent p-1 gap-0.5">
              {pages.map((p) => (
                <TabsTrigger
                  key={p.id}
                  value={p.id}
                  className="text-xs font-mono data-[state=active]:bg-[hsl(var(--knob-glow)/0.18)] data-[state=active]:text-[hsl(var(--knob-glow))]"
                >
                  <span className="mr-1.5 text-[9px] opacity-60">T{p.tile}</span>
                  {p.title}
                </TabsTrigger>
              ))}
            </TabsList>
            <ScrollBar orientation="horizontal" />
          </ScrollArea>

          {pages.map((p) => (
            <TabsContent key={p.id} value={p.id} className="mt-3">
              <div className="flex items-center justify-between mb-2 px-1">
                <div>
                  <div className="text-sm font-bold font-mono">{p.title}</div>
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
      </main>

      <CommandLog logs={logs} onClear={clearLogs} />
    </div>
  );
}
