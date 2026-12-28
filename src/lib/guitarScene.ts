import { defaultParams, buildPacket, rightHandSet, type Ag2Params } from './ag2Curve';
import { withCurveMode } from './curveEditing';
import { midiLocalControl, midiOutputChannel, midiClockMode, mpeMode, pitchBendRange, tapZoneMode, tapZoneSound, tapMidiEnable, tapMidiTrigger, tapMidiNote, tapVelocityMax, tapRefresh } from './protocol/guitarControls';
import type { Command } from './protocol/xmos';
import { CHORD_ATTRS, type Chord } from './chords';
import { TRACK_TS, type ChordPages, type TrackTs } from './chordTrack';
import { validKey, type MusicKey, type Notation } from './musicKey';
/** Chord track and one-touch chords as degrees (C-relative); the key makes them sound. */
export type SceneAccompaniment = { pages: ChordPages; segmented: boolean; ts: TrackTs; key: MusicKey; notation: Notation; occ: Chord[] };
const validChord = (c: unknown): c is Chord => { const v = c as Chord; return !!v && Number.isInteger(v.letter) && v.letter >= 0 && v.letter <= 6 && Number.isInteger(v.acc) && v.acc >= -2 && v.acc <= 2 && Number.isInteger(v.attr) && v.attr >= 0 && v.attr < CHORD_ATTRS.length; };
export function validAccompaniment(value: unknown): value is SceneAccompaniment {
  const a = value as SceneAccompaniment;
  if (!a || typeof a.segmented !== 'boolean' || !validKey(a.key) || (a.notation !== 'degree' && a.notation !== 'chord')) return false;
  if (!Array.isArray(a.ts) || !TRACK_TS.some(t => t[0] === a.ts[0] && t[1] === a.ts[1])) return false;
  if (!Array.isArray(a.occ) || a.occ.length !== 14 || !a.occ.every(validChord)) return false;
  return (['verse', 'chorus', 'bridge'] as const).every(k => { const p = a.pages?.[k]; return !!p && (p.length === 4 || p.length === 8) && Array.isArray(p.bars) && p.bars.length === 8 && p.bars.every(b => Array.isArray(b) && b.length === 4 && b.every(c => c === null || validChord(c))); });
}
export type Zone = { mode: number; sound: number; midiOn: boolean; trigger: number; note: number };
export type GuitarScene = { zones: Zone[]; velMax: number; midi: { mpe: boolean; channel: number; local: boolean; bend: 12 | 24; clock: number; clockOn: boolean }; curve: Ag2Params; advanced: boolean; sensitivity?: number; muteEnabled?: boolean; accompaniment?: SceneAccompaniment };
export const SCENE_KEY = 'aeroband.scene.current.v1';
export const defaultScene = (): GuitarScene => ({ zones: [2,3,4].map((sound,i) => ({ mode:1,sound,midiOn:true,trigger:0,note:[36,38,40][i] ?? 36 })), velMax:127, midi:{mpe:false,channel:0,local:true,bend:24,clock:1,clockOn:true}, curve:defaultParams(),advanced:false });
export function validateScene(value: unknown): value is GuitarScene {
  try {
    const s = value as GuitarScene;
    const n = (v: number, max: number, min = 0) => Number.isInteger(v) && v >= min && v <= max;
    if (s?.sensitivity!==undefined && !n(s.sensitivity,2)) return false;
    if (s?.muteEnabled!==undefined && typeof s.muteEnabled!=='boolean') return false;
    if (s?.accompaniment!==undefined && !validAccompaniment(s.accompaniment)) return false;
    if (!s || s.zones?.length !== 3 || !s.zones.every(z => n(z.mode,4) && n(z.sound,9) && typeof z.midiOn === 'boolean' && n(z.trigger,1) && n(z.note,127))) return false;
    if (!n(s.velMax,127) || typeof s.advanced !== 'boolean' || typeof s.midi?.mpe !== 'boolean' || typeof s.midi.local !== 'boolean' || typeof s.midi.clockOn !== 'boolean' || !n(s.midi.channel,16) || ![12,24].includes(s.midi.bend) || !n(s.midi.clock,3,1)) return false;
    if (s.curve?.strings?.length !== 6 || !n(s.curve.midiDelay,30) || !n(s.curve.pluck,100) || typeof s.curve.noiseMask !== 'boolean' || !s.curve.strings.every(c => typeof c.custom === 'boolean' && c.y?.length === 3)) return false;
    buildPacket(s.curve); return true;
  } catch { return false; }
}
export function loadCurrentScene(): GuitarScene {
  try { const s: unknown = JSON.parse(localStorage.getItem(SCENE_KEY) ?? 'null'); return validateScene(s) ? s : defaultScene(); } catch { return defaultScene(); }
}
export type SceneStep = { label?: string; command?: Command; raw?: Uint8Array; wait: number };
/** Conservative host-side minimums, not claimed firmware execution times. ACK wait is additional. */
export const SCENE_TIMING = { connect:150, frame:25, zone:30, refresh:60, rawBefore:50, rawAfter:80 };
export function sceneSteps(s: GuitarScene): SceneStep[] {
  if (!validateScene(s)) throw new Error('琴身场景数据无效');
  const steps: SceneStep[] = [];
  const add = (command: Command) => steps.push({command,wait:SCENE_TIMING.frame});
  steps.push({label:'[1/4] MIDI 全局配置',wait:0});
  [midiLocalControl(s.midi.local),midiOutputChannel(s.midi.channel),midiClockMode(s.midi.clockOn ? s.midi.clock : 0),mpeMode(s.midi.mpe),pitchBendRange(s.midi.bend)].forEach(add);
  steps.push({label:'[2/4] 敲击区配置',wait:0});
  s.zones.forEach((z,i) => { [tapZoneMode(i,z.mode),tapZoneSound(i,z.sound),tapMidiEnable(i,z.midiOn),tapMidiTrigger(i,z.trigger),tapMidiNote(i,z.note)].forEach(add); steps.push({wait:SCENE_TIMING.zone}); });
  steps.push({label:'[3/4] 敲击区刷新',wait:0}); add(tapVelocityMax(s.velMax)); steps.push({command:tapRefresh,wait:SCENE_TIMING.refresh});
  if(s.sensitivity!==undefined) add({cmd:0xD8,payload:new Uint8Array([s.sensitivity])});
  if(s.muteEnabled!==undefined) add({cmd:0xDB,payload:new Uint8Array([s.muteEnabled?1:0])});
  steps.push({label:'[4/4] 琴弦配置与曲线',wait:SCENE_TIMING.rawBefore});
  steps.push({command:rightHandSet(withCurveMode(s.curve,s.advanced)),wait:SCENE_TIMING.rawAfter}); return steps;
}
