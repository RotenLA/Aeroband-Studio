import { useEffect, useRef, useState } from "react";
import { Slider } from "@/components/ui/slider";
import { Switch } from "@/components/ui/switch";
import { Button } from "@/components/ui/button";
import { cmdSetGain, cmdSetMute } from "@/config/effects";
import { RotateCcw, Volume2, VolumeX } from "lucide-react";

/**
 * Master Gains & Mutes panel.
 * Wired to the XMOS shell commands cmd_xmos_set_gain_ctrl / cmd_xmos_set_mute_ctrl.
 *
 *   I2S1-4 In ──► [Link 1 / 2]              ┌─► Mute1 ─► I2S1 Out
 *                            ╲              ├─► Mute2 ─► I2S2 Out
 *                             ╲── USB Audio ─┤
 *                            ╱              ├─► Mute3 ─► I2S3 Out
 *   USB Audio In ───────────╱                └─► Mute4 ─► I2S4 Out
 */

type GainName =
  | "gain_in_1" | "gain_in_2" | "gain_in_3" | "gain_in_4"
  | "gain_link_out_1" | "gain_link_out_2"
  | "gain_usb_in"
  | "gain_out_total"
  | "gain_out_1" | "gain_out_2" | "gain_out_3" | "gain_out_4";

type MuteName = "mute_1" | "mute_2" | "mute_3" | "mute_4";

type Section = { title: string; accent: string; items: { name: GainName; label: string }[] };

const SECTIONS: Section[] = [
  {
    title: "INPUTS · I2S",
    accent: "text-primary",
    items: [
      { name: "gain_in_1", label: "I2S1 In" },
      { name: "gain_in_2", label: "I2S2 In" },
      { name: "gain_in_3", label: "I2S3 In (reserved)" },
      { name: "gain_in_4", label: "I2S4 In (reserved)" },
    ],
  },
  {
    title: "LINK OUTS",
    accent: "text-[hsl(var(--signal))]",
    items: [
      { name: "gain_link_out_1", label: "Link Out 1" },
      { name: "gain_link_out_2", label: "Link Out 2" },
    ],
  },
  {
    title: "USB",
    accent: "text-[hsl(var(--knob-glow))]",
    items: [{ name: "gain_usb_in", label: "USB In" }],
  },
  {
    title: "MASTER OUT",
    accent: "text-[hsl(var(--knob-glow))]",
    items: [{ name: "gain_out_total", label: "Out Total" }],
  },
  {
    title: "OUTPUTS · I2S",
    accent: "text-primary",
    items: [
      { name: "gain_out_1", label: "I2S1 Out" },
      { name: "gain_out_2", label: "I2S2 Out" },
      { name: "gain_out_3", label: "I2S3 Out" },
      { name: "gain_out_4", label: "I2S4 Out" },
    ],
  },
];

const ALL_GAINS: GainName[] = SECTIONS.flatMap((s) => s.items.map((i) => i.name));
const ALL_MUTES: MuteName[] = ["mute_1", "mute_2", "mute_3", "mute_4"];

const GAIN_DEFAULT = 127; // out of 0-127
const STORAGE_KEY = "xmos.gainsMutes.v1";

type State = {
  gains: Record<string, number>;
  mutes: Record<string, boolean>;
};

function loadState(): State {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) return JSON.parse(raw) as State;
  } catch {
    // ignore
  }
  const gains: Record<string, number> = {};
  ALL_GAINS.forEach((g) => (gains[g] = GAIN_DEFAULT));
  const mutes: Record<string, boolean> = {};
  ALL_MUTES.forEach((m) => (mutes[m] = false));
  return { gains, mutes };
}

function saveState(s: State) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(s));
  } catch {
    // ignore
  }
}

type Props = {
  send: (cmd: string) => void;
};

export function GainsMutesPanel({ send }: Props) {
  const [state, setState] = useState<State>(() => loadState());
  const sendRef = useRef(send);
  sendRef.current = send;

  useEffect(() => {
    saveState(state);
  }, [state]);

  useEffect(() => {
    const listener=(event:Event)=>setState((event as CustomEvent<State>).detail);
    window.addEventListener('xmos-io-sync',listener);
    return ()=>window.removeEventListener('xmos-io-sync',listener);
  },[]);
  const updateGain = (name: GainName, v: number) => {
    setState((s) => ({ ...s, gains: { ...s.gains, [name]: v } }));
    sendRef.current(cmdSetGain(name, v));
  };

  const updateMute = (name: MuteName, m: boolean) => {
    setState((s) => ({ ...s, mutes: { ...s.mutes, [name]: m } }));
    sendRef.current(cmdSetMute(name, m));
  };

  const resetAll = () => {
    const gains: Record<string, number> = {};
    ALL_GAINS.forEach((g) => (gains[g] = GAIN_DEFAULT));
    const mutes: Record<string, boolean> = {};
    ALL_MUTES.forEach((m) => (mutes[m] = false));
    setState({ gains, mutes });
    ALL_GAINS.forEach((g) => sendRef.current(cmdSetGain(g, GAIN_DEFAULT)));
    ALL_MUTES.forEach((m) => sendRef.current(cmdSetMute(m, false)));
  };

  const pushAll = () => {
    ALL_GAINS.forEach((g) => sendRef.current(cmdSetGain(g, state.gains[g] ?? GAIN_DEFAULT)));
    ALL_MUTES.forEach((m) => sendRef.current(cmdSetMute(m, state.mutes[m] ?? false)));
  };

  return (
    <div className="space-y-4">
      <div className="flex items-center gap-2 mb-1">
        <span className="text-[11px] font-mono uppercase tracking-[0.2em] text-muted-foreground">
          Master Gain / Mute · AG02
        </span>
        <div className="ml-auto flex gap-2">
          <Button
            size="sm"
            variant="outline"
            onClick={pushAll}
            className="h-7 text-[11px] font-mono"
            title="Re-send every gain & mute to firmware"
          >
            Push All
          </Button>
          <Button
            size="sm"
            variant="outline"
            onClick={resetAll}
            className="h-7 text-[11px] font-mono"
          >
            <RotateCcw className="h-3 w-3 mr-1" />
            Reset
          </Button>
        </div>
      </div>

      <div className="grid gap-3 md:grid-cols-2">
        {SECTIONS.map((sec) => (
          <div
            key={sec.title}
            className="rounded-xl border border-border/70 bg-card/50 p-3"
          >
            <div className={`text-[10px] font-mono font-bold tracking-[0.22em] mb-2 ${sec.accent}`}>
              {sec.title}
            </div>
            <div className="space-y-2.5">
              {sec.items.map((it) => {
                const v = state.gains[it.name] ?? GAIN_DEFAULT;
                return (
                  <div key={it.name} className="space-y-1">
                    <div className="flex items-center justify-between">
                      <span className="text-[11px] font-mono text-foreground/90">
                        {it.label}
                      </span>
                      <span className="text-[10px] font-mono text-muted-foreground tabular-nums">
                        {it.name} · {v}
                      </span>
                    </div>
                    <Slider
                      min={0}
                      max={127}
                      step={1}
                      value={[v]}
                      onValueChange={(arr) => updateGain(it.name, arr[0] ?? 0)}
                    />
                  </div>
                );
              })}
            </div>
          </div>
        ))}

        <div className="rounded-xl border border-border/70 bg-card/50 p-3">
          <div className="text-[10px] font-mono font-bold tracking-[0.22em] mb-2 text-destructive">
            MUTE · I2S OUTPUTS
          </div>
          <div className="space-y-2">
            {ALL_MUTES.map((m, i) => {
              const muted = state.mutes[m] ?? false;
              return (
                <div
                  key={m}
                  className="flex items-center justify-between rounded-md border border-border/50 bg-background/40 px-3 py-2"
                >
                  <div className="flex items-center gap-2">
                    {muted ? (
                      <VolumeX className="h-3.5 w-3.5 text-destructive" />
                    ) : (
                      <Volume2 className="h-3.5 w-3.5 text-emerald-400" />
                    )}
                    <span className="text-[11px] font-mono">I2S{i + 1} Out</span>
                    <span className="text-[10px] font-mono text-muted-foreground">{m}</span>
                  </div>
                  <Switch
                    checked={muted}
                    onCheckedChange={(c) => updateMute(m, c)}
                  />
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
}
