// Foot controller: 8 footswitches + 1 expression pedal. Inputs arrive on MIDI IN; actions go to the guitar over serial.
import type { Command } from './protocol/xmos';

export type ControlId = 'A' | 'B' | 'L' | 'R' | 'C' | 'D' | 'E' | 'F' | 'EXP';
export const SWITCH_IDS: ControlId[] = ['A', 'B', 'L', 'R', 'C', 'D', 'E', 'F'];
export const CONTROL_IDS: ControlId[] = [...SWITCH_IDS, 'EXP'];
export const CONTROL_NAMES: Record<ControlId, string> = { A: '踩钉 A', B: '踩钉 B', L: '左踩钉', R: '右踩钉', C: '踩钉 C', D: '踩钉 D', E: '踩钉 E', F: '踩钉 F', EXP: '表情踏板' };

/** Which MIDI message a control listens to. channel 0 = any channel. */
export type InputMap = { type: 'cc' | 'note'; channel: number; number: number; release: boolean };
export function defaultInputs(): Record<ControlId, InputMap> {
  const out = {} as Record<ControlId, InputMap>;
  // Factory pedal: CC1..8 for switches (fires on value 0, i.e. release), CC9 for the pedal.
  CONTROL_IDS.forEach((id, i) => { out[id] = { type: 'cc', channel: 0, number: i + 1, release: true }; });
  return out;
}

export type ActionType = 'none' | 'capoDown' | 'capoUp' | 'capoZero' | 'playMode' | 'drumToggle' | 'dualToggle' | 'timbreNext' | 'timbrePrev' | 'timbreSlot' | 'fxBypass' | 'expDual' | 'tapTempo';
export type Action = { type: ActionType; number?: number };
export const ACTION_LABELS: Record<ActionType, string> = {
  none: '无', capoDown: '向下移调', capoUp: '向上移调', capoZero: '移调归零', playMode: '演奏模式切换', drumToggle: '伴奏控制', dualToggle: '双音色 开/关',
  timbreNext: '音色槽位 +1', timbrePrev: '音色槽位 -1', timbreSlot: '音色槽位跳转', fxBypass: '效果器槽位旁通', expDual: '双音色（>10 开 / <10 关）', tapTempo: 'BPM 测速（锁定）',
};
export const SWITCH_ACTIONS: ActionType[] = ['none', 'capoDown', 'capoUp', 'capoZero', 'playMode', 'drumToggle', 'dualToggle', 'timbreNext', 'timbrePrev', 'timbreSlot', 'fxBypass'];
export const PEDAL_ACTIONS: ActionType[] = ['none', 'expDual'];
/** Accompaniment sub-options: A, B, verse, chorus, break, bridge. Test phase: drives the vinyl drum player only, no guitar command. */
export const DRUM_SUBS = ['开关A', '开关B', '主歌', '副歌', '骤停', '桥段'] as const;
export const PLAY_MODES = ['手动', '半自动', '全自动'] as const;
export const TIMBRE_SLOT_MIN = 1, TIMBRE_SLOT_MAX = 20;
export const SLOTS_PER_CONTROL = 1;

export function defaultActions(): Record<ControlId, Action[]> {
  const first: Record<ControlId, Action> = {
    A: { type: 'drumToggle', number: 0 }, B: { type: 'drumToggle', number: 2 }, L: { type: 'drumToggle', number: 3 }, R: { type: 'drumToggle', number: 5 },
    C: { type: 'drumToggle', number: 4 }, D: { type: 'drumToggle' }, E: { type: 'timbreNext' }, F: { type: 'tapTempo' }, EXP: { type: 'expDual' },
  };
  const out = {} as Record<ControlId, Action[]>;
  for (const id of CONTROL_IDS) out[id] = [first[id]];
  return out;
}

/** Short text for the footswitch display. */
export function actionShort(a: Action): string {
  switch (a.type) {
    case 'none': return '未分配';
    case 'capoDown': return '向下移调';
    case 'capoUp': return '向上移调';
    case 'capoZero': return '移调 0';
    case 'playMode': return '模式';
    case 'drumToggle': return `伴奏控制 ${DRUM_SUBS[a.number ?? 0] ?? '开关A'}`;
    case 'dualToggle': return '双音色';
    case 'timbreNext': return '音色 +';
    case 'timbrePrev': return '音色 -';
    case 'timbreSlot': return `音色 ${a.number ?? TIMBRE_SLOT_MIN}`;
    case 'fxBypass': return `FX ${a.number ?? 0}`;
    case 'expDual': return '双音色';
    case 'tapTempo': return 'BPM';
  }
}
/** LED ring and display colour per function family; the display follows the ring. */
export function actionColor(t: ActionType): string {
  switch (t) {
    case 'fxBypass': return '#22e39a';
    case 'capoDown': case 'capoUp': case 'capoZero': return '#b06cff';
    case 'playMode': return '#22c8e0';
    case 'drumToggle': return '#ff6a2a';
    case 'dualToggle': case 'expDual': return '#f2c230';
    case 'timbreNext': case 'timbrePrev': case 'timbreSlot': return '#4a8cff';
    case 'tapTempo': return '#ffffff';
    case 'none': return '#6b7280';
  }
}
/** Footswitch F is fixed to tap tempo and cannot be reassigned. */
export const LOCKED_IDS: ControlId[] = ['F'];
export const isLocked = (id: ControlId) => LOCKED_IDS.includes(id);

/** Display text for up to three actions: skip empty ones, join with " | ". */
export function actionsText(list: Action[], bpm?: number | null): string {
  const parts = list.filter(a => a.type !== 'none').map(a => a.type === 'tapTempo' && bpm ? `${bpm} BPM` : actionShort(a));
  return parts.length ? parts.join(' | ') : '无';
}
/** First real action decides the LED colour. */
export const leadAction = (list: Action[]): Action => list.find(a => a.type !== 'none') ?? { type: 'none' };

/** Tap tempo: three taps → two intervals → BPM; slides on with every tap; a gap over 1.5 s starts over. 40–300 BPM. */
export const TAP_TIMEOUT_MS = 1500;
export function tapBpm(times: number[]): number | null {
  if (times.length < 3) return null;
  const a = times[times.length - 3] ?? 0, b = times[times.length - 2] ?? 0, c = times[times.length - 1] ?? 0;
  const d1 = b - a, d2 = c - b;
  if (d1 <= 0 || d2 <= 0 || d1 > TAP_TIMEOUT_MS || d2 > TAP_TIMEOUT_MS) return null;
  return Math.max(40, Math.min(300, Math.round(120000 / (d1 + d2))));
}

/** Is this action already used by another row of the same control? Prevents identical duplicates. */
export const sameAction = (x: Action, y: Action) => x.type !== 'none' && x.type === y.type && (x.number ?? null) === (y.number ?? null);

/** Latching actions keep their LED lit while their state is on; the rest flash. */
export const isLatch = (t: ActionType) => t === 'drumToggle' || t === 'dualToggle' || t === 'fxBypass';

/** Match an incoming MIDI message; returns the control and, for the pedal, its value. */
export function matchMidi(inputs: Record<ControlId, InputMap>, data: ArrayLike<number>): { id: ControlId; value: number; trigger: boolean } | null {
  const status = data[0] ?? 0, num = data[1] ?? 0, val = data[2] ?? 0;
  const kind = status & 0xf0, ch = (status & 0x0f) + 1;
  const type = kind === 0xb0 ? 'cc' : kind === 0x90 || kind === 0x80 ? 'note' : null;
  if (!type) return null;
  const velocity = kind === 0x80 ? 0 : val;
  for (const id of CONTROL_IDS) {
    const m = inputs[id];
    if (m.type !== type || m.number !== num || (m.channel !== 0 && m.channel !== ch)) continue;
    if (id === 'EXP') return { id, value: velocity, trigger: true };
    return { id, value: velocity, trigger: m.release ? velocity === 0 : velocity > 0 };
  }
  return null;
}
/** Turn an incoming message into an input mapping (MIDI learn). */
export function learnFrom(data: ArrayLike<number>, prev: InputMap): InputMap | null {
  const kind = (data[0] ?? 0) & 0xf0;
  if (kind !== 0xb0 && kind !== 0x90) return null;
  return { ...prev, type: kind === 0xb0 ? 'cc' : 'note', channel: ((data[0] ?? 0) & 0x0f) + 1, number: data[1] ?? 0 };
}

export const stepCapo = (cur: number, d: number) => Math.max(-12, Math.min(12, cur + d));
export function stepSlot(cur: number, d: number) {
  const n = TIMBRE_SLOT_MAX - TIMBRE_SLOT_MIN + 1;
  return ((((cur - TIMBRE_SLOT_MIN + d) % n) + n) % n) + TIMBRE_SLOT_MIN;
}
/** >10 on, <10 off, =10 keep. */
export const dualPedalOn = (on: boolean, v: number) => (v > 10 ? true : v < 10 ? false : on);

/** Serial commands (OP 0x03), per the AG02 protocol table. */
export const PEDAL_CMD = {
  capo: (v: number): Command => ({ cmd: 0x93, payload: new Uint8Array([Math.max(-12, Math.min(12, v)) & 0xff]) }),
  playMode: (m: number): Command => ({ cmd: 0x9c, payload: new Uint8Array([Math.max(0, Math.min(2, m))]) }),
  drum: (on: boolean): Command => ({ cmd: 0x10, payload: new Uint8Array([0, on ? 1 : 0]) }),
  dual: (on: boolean): Command[] => [{ cmd: 0xb0, payload: new Uint8Array([0, on ? 1 : 0]) }, { cmd: 0xbe, payload: new Uint8Array([0]) }],
  /** CMD_BPM_SET 0x90: uint16 LE bpm. */
  bpm: (b: number): Command => { const v = Math.max(20, Math.min(300, Math.round(b))); return { cmd: 0x90, payload: new Uint8Array([v & 0xff, v >> 8]) }; },
  timbreSlot: (s: number): Command => ({ cmd: 0xeb, payload: new Uint8Array([Math.max(TIMBRE_SLOT_MIN, Math.min(TIMBRE_SLOT_MAX, s))]) }),
};

export type PedalConfig = { version?: number; inputs: Record<ControlId, InputMap>; actions: Record<ControlId, Action[]> };
const KEY = 'aeroband.pedal.v1';
export function loadPedalConfig(): PedalConfig {
  const base = { version: 2, inputs: defaultInputs(), actions: defaultActions() };
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return base;
    const p = JSON.parse(raw) as Partial<PedalConfig>;
    return normalizePedalConfig({ version: p.version ?? 1, inputs: { ...base.inputs, ...p.inputs }, actions: { ...base.actions, ...p.actions, F: base.actions.F } });
  } catch { return base; }
}
export const savePedalConfig = (c: PedalConfig) => { try { localStorage.setItem(KEY, JSON.stringify(normalizePedalConfig(c))); } catch { /* storage full */ } };

export function midiText(d: ArrayLike<number>) {
  const hex = Array.from(d, b => b.toString(16).toUpperCase().padStart(2, '0')).join(' ');
  const k = (d[0] ?? 0) & 0xf0, ch = ((d[0] ?? 0) & 0x0f) + 1;
  const desc = k === 0xb0 ? `CC${d[1]}=${d[2]}` : k === 0x90 ? `Note On ${d[1]} v${d[2]}` : k === 0x80 ? `Note Off ${d[1]}` : '';
  return `MIDI IN  ${hex}${desc ? `  · ch${ch} ${desc}` : ''}`;
}

export function normalizePedalConfig(c: PedalConfig): PedalConfig {
  const base = defaultActions(), actions = {...base};
  for (const id of CONTROL_IDS) {
    const allowed = id === 'EXP' ? PEDAL_ACTIONS : SWITCH_ACTIONS;
    const a = c.actions[id]?.find(a=>allowed.includes(a.type) && a.type !== 'none');
    const migrated = a?.type === 'drumToggle' && (c.version ?? 1) < 2 ? { ...a, number: a.number === 1 ? 2 : a.number === 2 ? 3 : 0 } : a;
    actions[id] = id === 'F' ? base.F : [migrated ?? {type:'none'}];
  }
  return {version:2,inputs:c.inputs,actions};
}
export const defaultPedalConfig = (): PedalConfig => ({version:2,inputs:defaultInputs(),actions:defaultActions()});
export function validatePedalConfig(v: unknown): v is PedalConfig {
  const c=v as PedalConfig;
  return !!c && CONTROL_IDS.every(id=> {
    const m=c.inputs?.[id], list=c.actions?.[id];
    return !!m && ['cc','note'].includes(m.type) && Number.isInteger(m.channel) && m.channel>=0 && m.channel<=16 && Number.isInteger(m.number) && m.number>=0 && m.number<=127 && typeof m.release==='boolean' && Array.isArray(list) && list.length===1 && list.every(a=> {
      const allowed = id==='F' ? ['tapTempo'] : id==='EXP' ? PEDAL_ACTIONS : SWITCH_ACTIONS;
      return allowed.includes(a.type) && (a.type==='fxBypass' ? Number.isInteger(a.number) && (a.number ?? -1)>=0 && (a.number ?? 5)<5 : a.type==='timbreSlot' ? Number.isInteger(a.number) && (a.number ?? 0)>=1 && (a.number ?? 21)<=20 : a.type==='drumToggle' ? a.number===undefined || (Number.isInteger(a.number) && a.number>=0 && a.number<DRUM_SUBS.length) : true);
    });
  });
}
/** Is this accompaniment sub-option the section now playing? A/B share the OUTRO; FILL lights its destination. */
export function drumSubLit(sub: number, display: string | null): boolean {
  if (!display) return false;
  switch (sub) { case 0: return display === 'introA' || display === 'outro'; case 1: return display === 'introB' || display === 'outro'; case 2: return display === 'verse'; case 3: return display === 'chorus'; case 4: return display === 'break'; case 5: return display === 'bridge'; default: return false; }
}
export type PedalRuntime = {capo:number;mode:number;drum:boolean;dual:boolean;slot:number};
export function actionReadout(a: Action, state: PedalRuntime, fxOn: boolean, bpm: number): string {
  switch(a.type) {
    case 'capoDown': case 'capoUp': case 'capoZero': return `移调 ${state.capo>0?'+':''}${state.capo}`;
    case 'playMode': return PLAY_MODES[state.mode] ?? '手动';
    case 'drumToggle': return `伴奏控制 ${DRUM_SUBS[a.number ?? 0] ?? '开关A'} ${state.drum?'开启':'关闭'}`;
    case 'dualToggle': case 'expDual': return `双音 ${state.dual?'ON':'OFF'}`;
    case 'fxBypass': return `FX ${a.number ?? 0} ${fxOn?'ON':'OFF'}`;
    case 'timbreNext': case 'timbrePrev': case 'timbreSlot': return `音色槽位 ${String(state.slot).padStart(2,'0')}`;
    case 'tapTempo': return `${bpm} BPM`;
    default: return '无';
  }
}
