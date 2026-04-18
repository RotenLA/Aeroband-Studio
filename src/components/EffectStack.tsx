import { useMemo } from "react";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { EffectTab, buildCommand } from "./EffectTab";
import {
  EFFECT_PAGES,
  TILE0_SLOT_PAGES,
  TILE1_ALGO_PAGES,
  type EffectPage,
} from "@/config/effects";
import {
  algoDisplayName,
  findOnOffKnobIndex,
  getAlgoModelPages,
  isExclusiveAlgo,
} from "@/config/categories";

const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

type Props = {
  tile1Order: number[];
  tile0Slots: [boolean, boolean, boolean];
  activeModel: Record<number, string>;
  setActiveModel: (algoId: number, newPageId: string) => void;
  paramValues: Record<string, number[]>;
  onKnobChange: (pageId: string, idx: number, v: number) => void;
  tile: 0 | 1;
};

const byId = new Map(EFFECT_PAGES.map((p) => [p.id, p]));

export function EffectStack({
  tile1Order,
  tile0Slots,
  activeModel,
  setActiveModel,
  paramValues,
  onKnobChange,
  tile,
}: Props) {
  type Block =
    | { kind: "single"; algoId: number | null; page: EffectPage }
    | { kind: "multi"; algoId: number; pages: EffectPage[]; activePageId: string };

  const blocks = useMemo<Block[]>(() => {
    const out: Block[] = [];
    if (tile === 0) {
      ([0, 1, 2] as const).forEach((i) => {
        if (tile0Slots[i]) {
          const pid = TILE0_SLOT_PAGES[i + 1];
          const pg = byId.get(pid);
          if (pg) out.push({ kind: "single", algoId: null, page: pg });
        }
      });
    } else {
      tile1Order.forEach((algoId) => {
        const ids = TILE1_ALGO_PAGES[algoId] ?? [];
        if (ids.length === 0) return;
        if (isExclusiveAlgo(algoId) && ids.length > 1) {
          const pages = getAlgoModelPages(algoId);
          const activePageId = activeModel[algoId] ?? ids[0];
          out.push({ kind: "multi", algoId, pages, activePageId });
        } else {
          ids.forEach((pid) => {
            const pg = byId.get(pid);
            if (pg) out.push({ kind: "single", algoId, page: pg });
          });
        }
      });
    }
    return out;
  }, [tile, tile0Slots, tile1Order, activeModel]);

  if (blocks.length === 0) {
    return (
      <div className="rounded-2xl border border-dashed border-border bg-card/40 p-12 text-center card-in">
        <div className="text-sm font-mono text-muted-foreground">
          {tile === 0
            ? "No Tile 0 slots enabled."
            : "No Tile 1 algorithms in the chain."}
        </div>
        <div className="text-xs font-mono text-muted-foreground/70 mt-2">
          {tile === 0
            ? "Use the toolbar above to enable Tile 0 slots."
            : "Use the toolbar above to build a Tile 1 signal chain."}
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-2">
      {blocks.map((block, idx) => {
        const isLast = idx === blocks.length - 1;
        const card = (() => {
          if (block.kind === "single") {
            const p = block.page;
            return (
              <div
                style={{ animationDelay: `${idx * 40}ms` }}
                className="card-in"
              >
                <ChainPositionLabel index={idx + 1} algoId={block.algoId} />
                <EffectTab
                  page={p}
                  values={paramValues[p.id]}
                  onChange={(i, v) => onKnobChange(p.id, i, v)}
                />
              </div>
            );
          }
          const { algoId, pages, activePageId } = block;
          return (
            <div
              style={{ animationDelay: `${idx * 40}ms` }}
              className="card-in"
            >
              <ChainPositionLabel
                index={idx + 1}
                algoId={algoId}
                suffix={`${algoDisplayName(algoId)} · pick one model`}
              />
              <Tabs
                value={activePageId}
                onValueChange={(v) => setActiveModel(algoId, v)}
                className="w-full"
              >
                <TabsList className="h-auto flex-wrap bg-card/40 border border-border/60 p-1 mb-2 gap-0.5 rounded-lg">
                  {pages.map((mp) => {
                    const offIdx = findOnOffKnobIndex(mp);
                    const isLit =
                      offIdx >= 0 && paramValues[mp.id]?.[offIdx] === 0;
                    return (
                      <TabsTrigger
                        key={mp.id}
                        value={mp.id}
                        className="relative text-[11px] font-mono rounded-md data-[state=active]:bg-primary/20 data-[state=active]:text-primary data-[state=active]:shadow-[0_0_0_1px_color-mix(in_oklab,var(--primary)_60%,transparent)]"
                      >
                        {isLit && (
                          <span
                            className="absolute left-1.5 top-1/2 -translate-y-1/2 h-1.5 w-1.5 rounded-full bg-[hsl(var(--knob-glow))] shadow-[0_0_6px_hsl(var(--knob-glow))]"
                            aria-hidden
                          />
                        )}
                        <span className={isLit ? "pl-3" : ""}>{mp.title}</span>
                      </TabsTrigger>
                    );
                  })}
                </TabsList>
                {pages.map((mp) => (
                  <TabsContent key={mp.id} value={mp.id} className="mt-0">
                    <EffectTab
                      page={mp}
                      values={paramValues[mp.id]}
                      onChange={(i, v) => onKnobChange(mp.id, i, v)}
                    />
                  </TabsContent>
                ))}
              </Tabs>
            </div>
          );
        })();
        const key =
          block.kind === "single"
            ? `${tile}-s-${block.page.id}`
            : `${tile}-m-${block.algoId}`;
        return (
          <div key={key}>
            {card}
            {!isLast && tile === 1 && <SignalFlowConnector />}
          </div>
        );
      })}
    </div>
  );
}

function SignalFlowConnector() {
  return (
    <div className="flex items-center justify-center py-1" aria-hidden>
      <svg width="240" height="28" viewBox="0 0 240 28" className="overflow-visible">
        <defs>
          <linearGradient id="sigGrad" x1="0" x2="1" y1="0" y2="0">
            <stop offset="0%" stopColor="hsl(var(--signal))" stopOpacity="0" />
            <stop offset="50%" stopColor="hsl(var(--signal))" stopOpacity="0.9" />
            <stop offset="100%" stopColor="hsl(var(--signal))" stopOpacity="0" />
          </linearGradient>
        </defs>
        {/* base line */}
        <line
          x1="0"
          y1="14"
          x2="240"
          y2="14"
          stroke="url(#sigGrad)"
          strokeWidth="1.5"
        />
        {/* animated pulse */}
        <line
          x1="0"
          y1="14"
          x2="240"
          y2="14"
          stroke="hsl(var(--signal))"
          strokeWidth="1.5"
          className="signal-pulse"
          opacity="0.55"
        />
        {/* arrow */}
        <path
          d="M 128 8 L 138 14 L 128 20"
          fill="none"
          stroke="hsl(var(--signal))"
          strokeWidth="1.5"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <text
          x="100"
          y="11"
          textAnchor="end"
          className="font-mono"
          fontSize="8"
          letterSpacing="2"
          fill="hsl(var(--signal))"
          opacity="0.7"
        >
          SIGNAL
        </text>
      </svg>
    </div>
  );
}

function ChainPositionLabel({
  index,
  algoId,
  suffix,
}: {
  index: number;
  algoId: number | null;
  suffix?: string;
}) {
  return (
    <div className="flex items-center gap-2 mb-1.5 px-1">
      <span className="text-[10px] font-mono px-1.5 py-0.5 rounded-md bg-primary/15 text-primary font-bold tabular-nums">
        #{index}
      </span>
      {algoId !== null && (
        <span className="text-[10px] font-mono uppercase tracking-[0.2em] text-muted-foreground">
          {algoDisplayName(algoId)}
        </span>
      )}
      {suffix && (
        <span className="text-[10px] font-mono text-muted-foreground/70">
          · {suffix}
        </span>
      )}
    </div>
  );
}

// ----- Helper exported for index.tsx -----
export async function switchExclusiveModel(
  algoId: number,
  newPageId: string,
  prevPageId: string | undefined,
  paramValues: Record<string, number[]>,
  send: (cmd: string) => void,
  setParamValues: (
    updater: (prev: Record<string, number[]>) => Record<string, number[]>,
  ) => void,
) {
  if (newPageId === prevPageId) return;

  if (prevPageId) {
    const prevPage = byId.get(prevPageId);
    if (prevPage) {
      const offIdx = findOnOffKnobIndex(prevPage);
      if (offIdx >= 0) {
        const cur = paramValues[prevPageId].slice();
        cur[offIdx] = 255;
        setParamValues((prev) => ({ ...prev, [prevPageId]: cur }));
        send(buildCommand(prevPage, cur));
        await sleep(20);
      }
    }
  }

  const newPage = byId.get(newPageId);
  if (newPage) {
    const onIdx = findOnOffKnobIndex(newPage);
    if (onIdx >= 0) {
      const cur = paramValues[newPageId].slice();
      cur[onIdx] = 0;
      setParamValues((prev) => ({ ...prev, [newPageId]: cur }));
      send(buildCommand(newPage, cur));
    } else {
      send(buildCommand(newPage, paramValues[newPageId]));
    }
  }
}
