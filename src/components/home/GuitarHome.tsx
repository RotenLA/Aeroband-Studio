import { heldChordSlots, type FretMap } from '@/lib/protocol/fretMap';
import type { StringPulse } from '@/lib/protocol/stringEvent';
import { PerformanceGlow, neckY } from './PerformanceGlow';
import { PixelGameWindow } from './PixelGameWindow';
import { TripleClick } from '@/lib/pixelGame';
import { useLanguage } from '@/components/LanguageProvider';
import { SettingSelect } from "@/components/ui/setting-select";
import { useEffect, useRef, useState, type ReactNode, type CSSProperties, type MouseEvent } from 'react';
import { createPortal } from 'react-dom';
import { Button } from '@/components/ui/button';
import { Seg, Slider, Toggle } from './Controls';
import guitarLine from '@/assets/home/guitar-line.webp';
import guitarLineLite from '@/assets/home/guitar-line-lite.webp';
import { initRenderTier } from '@/lib/renderTier';
import { toast } from 'sonner';
import { ScaledDevice } from '@/components/hardware/DeviceFace';
import type { EffectPage } from '@/config/effects';
import { Lock, Maximize2 } from 'lucide-react';
import { cn } from '@/lib/utils';
import type { Command } from '@/lib/protocol/xmos';
import {
  TAP_MODES, TAP_MODE_ORDER, PLATE_SOUNDS, TAP_TRIGGERS, CLOCK_MODES, midiClockMode, tapZoneMode, tapZoneSound, tapVelocityMax, tapRefresh,
  tapMidiEnable, tapMidiTrigger, tapMidiNote, midiOutputChannel, midiLocalControl, mpeMode, pitchBendRange,
} from '@/lib/protocol/guitarControls';
import { CurvePanel } from './CurvePanel';
import studioWall from '@/assets/home/studio-wall-chord.webp';
import { VinylPlayer, type VinylControl } from './VinylPlayer';
import { ChordTrack } from './ChordTrack';
import { DegreePicker } from './DegreePicker';
import { C_KEY, chordLabel, inKey, labelText, sameKey, toDegree, type MusicKey, type Notation } from '@/lib/musicKey';
import { createChordPages, canEditChordTrack, type TrackTs } from '@/lib/chordTrack';
import { drumEngine } from '@/lib/drumEngine';
import { usePresence } from '@/hooks/usePresence';
import { CHORD_COLORS, DEFAULT_CHORDS, type Chord } from '@/lib/chords';
import { defaultParams, type Ag2Params } from '@/lib/ag2Curve';
import type { GuitarSettings } from '@/lib/protocol/guitarSettings';

import { LEFT_HAND_KEYS, LEFT_HAND_MAX, LEFT_HAND_MIN, type LeftHand } from '@/lib/protocol/leftHand';

type PanelId = 'tap0' | 'tap1' | 'tap2' | 'strings' | 'neck' | 'midi' | 'chord' | 'expression' | 'game' | null;
import { homeHintsReady } from '@/lib/homeHints';
import { SCENE_KEY, defaultScene, type SceneAccompaniment, loadCurrentScene, validateScene, type GuitarScene, type Zone } from '@/lib/guitarScene';
/** One mixer fader. Hardware strips send on release; the bass strip (MIDI OUT) also follows the drag. value null = not read yet. */
export type MixerStrip = { id: string; label: string; value: number | null; max: number; muted: boolean; live?: boolean };
const LEFT_HAND_LABELS: Record<typeof LEFT_HAND_KEYS[number], string> = { echo: '回音响度', hammer: '击弦灵敏度', pull: '勾弦灵敏度' };
export type ChainChip = { label: string; name: string; on: boolean; page?: EffectPage; values: number[] };

interface Props {
  fretMap: FretMap | null;
  stringPulse: StringPulse | null;
  mixer: MixerStrip[];
  onMixerValue: (id: string, value: number) => void;
  onMixerMute: (id: string) => void;
  /** Left-hand tuning (hardware setting, never part of a scene): read when the fretboard panel opens. */
  leftHand: LeftHand | null;
  leftHandStatus: 'idle' | 'loading' | 'ready' | 'error';
  onLeftHandOpen: () => void;
  onLeftHand: (p: LeftHand) => void;
  onLeftHandReset: () => void;
  /** Changing this closes any open guitar-part window (another window opened). */
  resetSignal?: number;
  disconnecting?: boolean;
  closeSignal?: number;
  /** Called when a guitar-part window opens, so other windows can close first. */
  onPanelOpen?: () => void;
  connected: boolean;
  /** 0 = grey line art (offline), rising to 1 = full colour as the first connect sync completes. */
  lineSync: number;
  settings: GuitarSettings | null;
  onSend: (commands: Command[]) => void;
  onWriteCurve: (p: Ag2Params) => void;
  onReadCurve: () => Promise<Ag2Params>;
  onApplyScene: (s: GuitarScene) => void;
  chain: ChainChip[];
  /** Current tone preset name on the guitar (not the timbre category), refreshed live. */
  toneName?: string | null;
  onOpenEffects: () => void;
  /** Beginner mode: the card shows style part 1 as the guitar plays it, view only. */
  part1?: boolean;
  onBypassSlot: (slot: number) => void;
  renderPedal: (style: CSSProperties) => ReactNode;
  /** 0 manual, 1 semi-auto, 2 auto; null while unknown. */
  musicMode?: number | null;
  onMusicMode?: (mode: number) => void;
  chords?: (Chord | null)[] | null;
  chordMode?: number | null;
  chordBusy?: boolean;
  onChordMode?: (mode: number) => void;
  onChords?: (slot: number, chord: Chord) => void;
  /** Full 14-slot table write; resolves true when the guitar accepted it. */
  onChordTable?: (table: Chord[]) => Promise<boolean | undefined>;
  /** Opens the creation window (the vinyl player's third key). */
  onCreate: () => void;
  /** Metre of the chord track; the creation window shares it. */
  ts: TrackTs; onTs: (ts: TrackTs) => void;
  creating?: boolean;
  vinyl: VinylControl;
}
const MODE_BADGE = ['自由', '进阶', '新手'] as const;

const NOTE_NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
const noteName = (n: number) => `${NOTE_NAMES[n % 12]}${Math.floor(n / 12) - 1}`;
// Layout frame = the approved wall render (W2d), 1672 × 941 px; every overlay is placed in its pixels so nothing drifts at any size.
const FW = 1672, FH = 941;
const fx = (x: number) => `${(x / FW) * 100}%`;
const fy = (y: number) => `${(y / FH) * 100}%`;
// Physical rings left → right carry labels 3, 2, 1 (zone index 2, 1, 0).
const RINGS = [{ zone: 2, x: 459 }, { zone: 1, x: 569 }, { zone: 0, x: 680 }];
const RING_Y = 425, RING_R = 43;
const area = (x1: number, y1: number, x2: number, y2: number): CSSProperties => ({ left: fx(x1), top: fy(y1), width: `${((x2 - x1) / FW) * 100}%`, height: `${((y2 - y1) / FH) * 100}%` });
// The line art keeps its own drawing coordinates (origin 128, 268; 1536 × 548), drawn at G and placed where the render shows it.
const G = 0.677, GX = 170, GY = 233;
const gX = (x: number) => GX + (x - 128) * G;
const gY = (y: number) => GY + (y - 268) * G;
// Fret wires measured from the bundled line art (nut first), so each glow sits in the middle of its fret.
const FRET_X = [1517, 1458, 1403, 1350, 1301, 1254, 1210, 1168, 1129, 1091, 1056, 1023, 992, 963, 935, 908, 884, 860];
const gArea = (x1: number, y1: number, x2: number, y2: number) => area(gX(x1), gY(y1), gX(x2), gY(y2));

function Field({ label, value, children }: { label: string; value?: ReactNode; children: ReactNode }) {
  return <label className="hp-field"><span className="hp-label">{label}{value !== undefined && <b className="hp-value">{value}</b>}</span>{children}</label>;
}
function Panel({ title, sub, onClose, className, style, children, closing }: { title: string; sub?: string; onClose: () => void; className?: string; style?: React.CSSProperties; children: ReactNode; closing?: boolean }) {
  return createPortal(<div className={cn('float-card hp-panel hp-dims', className, closing && 'closing')} style={style} role="dialog" aria-label={title}>
    <div className="float-card-head"><span>{title}{sub && <small> {sub}</small>}</span><Button variant="ghost" className="float-close" aria-label={`关闭${title}`} onClick={onClose}>×</Button></div>
    {children}
  </div>, document.body);
}

export function GuitarHome({ fretMap, stringPulse, mixer, onMixerValue, onMixerMute, leftHand, leftHandStatus, onLeftHandOpen, onLeftHand, onLeftHandReset, resetSignal, disconnecting, lineSync, closeSignal, onPanelOpen, connected, settings, onSend, onWriteCurve, onReadCurve, onApplyScene, chain, toneName, part1 = false, onOpenEffects, onBypassSlot, renderPedal, musicMode = null, onMusicMode, chords: chordsIn, onChords, chordMode = null, chordBusy = false, onChordMode, onChordTable, onCreate, creating, vinyl, ts: trackTs, onTs: setTrackTs }: Props) {
  const { t } = useLanguage();
  const translateRef = useRef(t); translateRef.current = t;
  const chords = chordsIn ?? [...DEFAULT_CHORDS, ...DEFAULT_CHORDS];
  const chordOn = musicMode === 1 || musicMode === 2;
  const heldSlots = heldChordSlots(connected ? fretMap : null, chordMode);
  const heldChord = heldSlots.map(slot => chords[slot]).find(c => c != null) ?? null;
  useEffect(() => { drumEngine.setLiveChord(chordOn && connected, heldChord); return () => { drumEngine.setLiveChord(false, null); }; }, [chordOn, connected, heldChord]);
  const [chordFret, setChordFret] = useState(0);
  const [draft, setDraft] = useState<Chord>(DEFAULT_CHORDS[0] ?? { letter: 0, acc: 0, attr: 0 });
  const [open, setOpen] = useState<PanelId>(null);
  const gameClicks = useRef(new TripleClick());
  const [bass, setBass] = useState(false);
  const [trackPages, setTrackPages] = useState(createChordPages);
  const [segmented, setSegmented] = useState(false);
  const [musicKey, setMusicKey] = useState<MusicKey>(C_KEY);
  const [notation, setNotation] = useState<Notation>('degree');
  // One-touch chords as degrees; the guitar ships in C, so its own table is read as C degrees.
  const [occ, setOcc] = useState<Chord[]>(() => [...DEFAULT_CHORDS, ...DEFAULT_CHORDS]);
  const hwKey = useRef<MusicKey | null>(null);
  const occRef = useRef(occ); occRef.current = occ;
  useEffect(() => { drumEngine.setKey(musicKey); }, [musicKey]);
  useEffect(() => { drumEngine.setTranspose(connected ? settings?.capo ?? 0 : 0); }, [connected, settings?.capo]);
  useEffect(() => {
  // On connect the guitar's table is always taken as C (owner rule); only our own confirmed writes change it.
    if (!connected || !chordsIn) { if (!connected) hwKey.current = null; return; }
    if (!hwKey.current) hwKey.current = C_KEY;
    const k = hwKey.current;
    setOcc(prev => chordsIn.map((c, i) => c ? toDegree(c, k) : prev[i] ?? DEFAULT_CHORDS[i % 7]!));
  }, [connected, chordsIn]);
  // Accompaniment ON is the precondition: without it there is no chord track or key, so nothing is written.
  // Then, in semi-auto/auto, rewrite all 14 slots whenever the guitar's key differs from the chosen key.
  const [syncTick, setSyncTick] = useState(0);
  useEffect(() => {
    if (!bass || !connected || !chordOn || !chordsIn || chordBusy || !onChordTable) return;
    const k = hwKey.current;
    if (!k || sameKey(k, musicKey)) return;
    const target = musicKey;
    void onChordTable(occRef.current.map(c => inKey(c, target))).then(ok => {
      if (!ok) return;
      hwKey.current = target;
      setSyncTick(v => v + 1);
    }).catch(e => toast.error(`${t('写入一键和弦失败')}: ${String(e)}`));
  }, [bass, connected, chordOn, chordsIn, chordBusy, musicKey, onChordTable, syncTick]); // eslint-disable-line react-hooks/exhaustive-deps
  // Accompaniment OFF means no key: the one-touch drawer reads and writes in the guitar's own C.
  const occKey = bass ? musicKey : C_KEY;
  const trackEditable = canEditChordTrack(connected, musicMode);
  useEffect(() => { drumEngine.setBass(bass); return () => { drumEngine.setBass(false); }; }, [bass]);
  useEffect(() => { drumEngine.setChordPages(trackPages, trackTs, segmented); }, [trackPages, trackTs, segmented]);
  // One fade out/in when a connect sync reaches 100%; ordinary scene changes never touch lineSync.
  const [syncDone, setSyncDone] = useState(false);
  const prevSync = useRef(lineSync);
  useEffect(() => {
    const was = prevSync.current; prevSync.current = lineSync;
    if (was < 1 && lineSync >= 1) { setSyncDone(true); const t = setTimeout(() => setSyncDone(false), 950); return () => clearTimeout(t); }
  }, [lineSync]);
  const [zones, setZones] = useState<Zone[]>(() => defaultScene().zones);
  const [velMax, setVelMax] = useState(127);
  const [noteDraft, setNoteDraft] = useState<number | null>(null);
  const [velDraft, setVelDraft] = useState<number | null>(null);
  const [mixDraft, setMixDraft] = useState<{ id: string; v: number } | null>(null);
  const [leftDraft, setLeftDraft] = useState<{ key: string; v: number } | null>(null);
  const [tapTab, setTapTab] = useState<'ag' | 'midi'>('ag');
  const [midi, setMidi] = useState(defaultScene().midi);
  const [curve, setCurve] = useState<Ag2Params>(defaultParams);
  const [anchor, setAnchor] = useState<CSSProperties>({});
  const curveRevision = useRef(0);
  const editCurve = (p: Ag2Params) => { curveRevision.current++; setCurve(p); };
  const [advanced,setAdvanced] = useState(false);
  const [sensitivity,setSensitivity] = useState<number | undefined>();
  const [muteEnabled,setMuteEnabled] = useState<boolean | undefined>();
  const [ready,setReady] = useState(false);
  const loadAccompaniment = (a: SceneAccompaniment | undefined) => { if (!a) return; setTrackPages(a.pages); setSegmented(a.segmented); setTrackTs(a.ts); setMusicKey(a.key); setNotation(a.notation); setOcc(a.occ); };
  const loadScene = (s: GuitarScene) => { loadAccompaniment(s.accompaniment); setZones(s.zones); setVelMax(s.velMax); setMidi(s.midi); setCurve({ ...s.curve, pluck: Math.max(1, s.curve.pluck) }); setAdvanced(s.advanced); setSensitivity(s.sensitivity); setMuteEnabled(s.muteEnabled); };
  useEffect(() => { loadScene(loadCurrentScene()); setReady(true); }, []);
  // Values the guitar actually returned override the stored UI; fields it did not return stay as they are.
  useEffect(() => {
    if (!settings) return;
    setZones(z => z.map((zone, i) => ({ ...zone, ...(settings.zones[i] ?? {}) })));
    setMidi(m => ({ ...m, ...settings.midi }));
    if (settings.velMax !== undefined) setVelMax(settings.velMax);
    if(settings.sensitivity!==undefined) setSensitivity(settings.sensitivity);
    if(settings.muteEnabled!==undefined) setMuteEnabled(settings.muteEnabled);
  }, [settings]);
  useEffect(() => { if (settings?.curve) { setCurve(settings.curve); setAdvanced(settings.curve.strings.some(c => c.custom)); } }, [settings?.curve]);
  useEffect(()=>{if(resetSignal) {loadScene(defaultScene());setOpen(null);setNoteDraft(null);setVelDraft(null);setTapTab('ag');}},[resetSignal]);
  const accompaniment: SceneAccompaniment = { pages: trackPages, segmented, ts: trackTs, key: musicKey, notation, occ };
  const scene: GuitarScene = {zones,velMax,midi,curve,advanced,accompaniment,...(sensitivity===undefined?{}:{sensitivity}),...(muteEnabled===undefined?{}:{muteEnabled})};
  useEffect(() => { if(ready) { try { localStorage.setItem(SCENE_KEY,JSON.stringify({zones,velMax,midi,curve,advanced,sensitivity,muteEnabled,accompaniment})); } catch { toast.error('琴身配置保存失败'); } } },[zones,velMax,midi,curve,advanced,sensitivity,muteEnabled,ready,trackPages,segmented,trackTs,musicKey,notation,occ]); // eslint-disable-line react-hooks/exhaustive-deps
  const place = (e: MouseEvent<HTMLElement>, width: number, height: number, below = false, lower = false) => {
    const r = e.currentTarget.getBoundingClientRect();
    const w = Math.min(width, window.innerWidth - 24);
    const h = Math.min(height, window.innerHeight - 92);
    const vh = window.innerHeight;
    // Prefer below, then above; otherwise slide up so the whole panel stays on screen (no scrolling).
    const top = lower ? Math.max(72,Math.min(r.bottom+8,vh-h-12)) : (below && r.bottom + h + 12 <= vh) || r.bottom + h + 20 <= vh ? r.bottom + 8 : r.top - h - 8 >= 72 ? r.top - h - 8 : Math.max(72, vh - h - 12);
    setAnchor({ left: Math.max(12, Math.min(r.left, window.innerWidth - w - 12)), top, width: w, maxHeight: vh - 84 });
  };
  // Every guitar module reads and writes over serial, so none opens without it.
  const linked = () => { if (connected) return true; toast.info(t('请先连接串口'), { id: 'guitar-offline' }); return false; };
  useEffect(() => { if (!connected) setOpen(p => p === 'game' ? p : null); }, [connected]);
  const openTap = (zone: number, tab: 'ag' | 'midi', e: MouseEvent<HTMLElement>) => {
    if (!linked()) return;
    place(e, 340, 430);
    const id = `tap${zone}` as PanelId;
    setOpen(o => (o === id && tapTab === tab ? null : id)); setTapTab(tab);
  };
  const toggle = (p: PanelId, e: MouseEvent<HTMLElement>) => { if (!linked()) return; place(e, p === 'strings' ? 440 : p === 'neck' ? 300 : 360, p === 'strings' ? 600 : p === 'neck' ? 300 : p === 'expression' ? 96 + mixer.length * 66 : 440, p === 'strings', p === 'expression'); setOpen(o => o === p ? null : p); };
  const openChord = (i: number, e: MouseEvent<HTMLElement>) => { place(e, 380, 560); setChordFret(i); setDraft(toDegree(chords[i] ?? { letter: 0, acc: 0, attr: 0 }, occKey)); setOpen(o => (o === 'chord' && chordFret === i ? null : 'chord')); };
  useEffect(() => { if (!chordOn) setOpen(o => (o === 'chord' ? null : o)); }, [chordOn]);
  useEffect(() => { void initRenderTier(); }, []);
  useEffect(() => { setOpen(null); }, [closeSignal]);
  useEffect(() => { if (open) onPanelOpen?.(); if (open === 'neck') onLeftHandOpen(); }, [open]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (open !== 'strings' || !connected) return;
    let active = true;
    const revision = curveRevision.current;
    void onReadCurve().then(p => {
      if (active && revision === curveRevision.current) { setCurve(p); setAdvanced(p.strings.some(c => c.custom)); }
    }).catch(() => { if (active) toast.error(translateRef.current('右手参数读取失败，请重新打开')); });
    return () => { active = false; };
  }, [open, connected, onReadCurve]);
  const { shown, closing } = usePresence(open);
  const zoneIdx = shown?.startsWith('tap') ? Number(shown.slice(3)) : -1;
  const zone = zones[zoneIdx];
  const setZone = (patch: Partial<Zone>, cmds: Command[]) => {
    setZones(zs => zs.map((z, i) => i === zoneIdx ? { ...z, ...patch } : z)); onSend(cmds);
  };

  return <div className="home-stage" onClick={e => { if (e.target === e.currentTarget) setOpen(null); }}>
    <div className="guitar-wrap" data-hints-ready={homeHintsReady(connected, lineSync, Boolean(disconnecting))} data-panel-open={open !== null}>
      <img className="wall-plate" src={studioWall} alt="" draggable={false} decoding="sync" fetchPriority="high" />
      <button type="button" className="pixel-nameplate" aria-label="Aeroband" style={area(296, 756, 428, 818)} onClick={() => { if (gameClicks.current.hit(performance.now())) setOpen('game'); }} />
      {/* Scene preset bar temporarily hidden; current-scene persistence stays unchanged. */}
      {/* Chalk look: fine grain breaks the strokes, low-frequency patches wipe parts away as if erased. */}
      <svg className="chalk-defs" aria-hidden width="0" height="0"><filter id="chalk" x="-5%" y="-5%" width="110%" height="110%"><feTurbulence type="fractalNoise" baseFrequency="0.9" numOctaves="1" seed="7" result="n" /><feColorMatrix in="n" type="matrix" values="0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  4 0 0 0 -1.2" result="na" /><feComposite in="SourceGraphic" in2="na" operator="in" result="c" /><feDisplacementMap in="c" in2="n" scale="1.6" /></filter><filter id="chalk-line" x="-2%" y="-2%" width="104%" height="104%" colorInterpolationFilters="sRGB">
        <feTurbulence type="fractalNoise" baseFrequency="0.85" numOctaves="2" seed="4" result="grain" />
        <feColorMatrix in="grain" type="matrix" values="0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  5 0 0 0 -1.4" result="grainA" />
        {/* light wipes: broad, gentle fading down to ~45%, never a gap */}
        <feTurbulence type="fractalNoise" baseFrequency="0.012 0.022" numOctaves="2" seed="11" result="soft" />
        <feColorMatrix in="soft" type="matrix" values="0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  2.6 0 0 0 -0.55" result="softA0" />
        <feComponentTransfer in="softA0" result="softA"><feFuncA type="linear" slope="0.55" intercept="0.45" /></feComponentTransfer>
        {/* hard erasures: only where a second field dips low, so they stay rare */}
        <feTurbulence type="fractalNoise" baseFrequency="0.03 0.05" numOctaves="1" seed="27" result="hard" />
        <feColorMatrix in="hard" type="matrix" values="0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  14 0 0 0 -3.6" result="hardA" />
        <feComposite in="grainA" in2="softA" operator="arithmetic" k1="1" result="m1" />
        <feComposite in="m1" in2="hardA" operator="arithmetic" k1="1" result="mask" />
        <feDisplacementMap in="SourceGraphic" in2="grain" scale="1.2" xChannelSelector="R" yChannelSelector="G" result="wobble" />
        <feComposite in="wobble" in2="mask" operator="in" result="line" />
        {/* chalk crumbs: sparse specks scattered just beside the strokes */}
        <feMorphology in="SourceAlpha" operator="dilate" radius="3" result="near" />
        <feTurbulence type="fractalNoise" baseFrequency="1.7" numOctaves="1" seed="41" result="speck" />
        <feColorMatrix in="speck" type="matrix" values="0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  18 0 0 0 -12.4" result="speckA" />
        <feComposite in="speckA" in2="near" operator="in" result="crumbA" />
        <feFlood floodColor="#ffffff" floodOpacity="0.55" />
        <feComposite in2="crumbA" operator="in" result="crumbs" />
        <feMerge><feMergeNode in="crumbs" /><feMergeNode in="line" /></feMerge>
      </filter></svg>
      <div className={cn("guitar-line", syncDone && "sync-done", disconnecting && "sync-disconnect")} data-sync-active={lineSync < 1 || Boolean(disconnecting)} aria-hidden="true" style={{ ["--line" as string]: `url(${guitarLine})`, ["--line-lite" as string]: `url(${guitarLineLite})`, ["--sync" as string]: lineSync, left: fx(gX(128)), top: fy(gY(268)), width: `${((1536 * G) / FW) * 100}%`, height: `${((548 * G) / FH) * 100}%` } as CSSProperties}><div className="guitar-line-reveal"><div className="guitar-line-surface"><div className="guitar-line-ink" /></div></div></div>

      {RINGS.map(({ zone: zi, x }) => <Button key={zi} variant="ghost" type="button" className={cn('hp-ring hp-zone hp-hint hp-hint-tap', open === `tap${zi}` && 'on')} data-tip={`敲击区 ${zi + 1}`} style={{ left: fx(gX(x)), top: fy(gY(RING_Y)), width: `${((RING_R * 2 * G) / FW) * 100}%` }} aria-label={`敲击区 ${zi + 1}`} onClick={e => openTap(zi, tapTab, e)}><span className="hp-hint-glow" aria-hidden="true" /></Button>)}
      <Button variant="ghost" type="button" className={cn('hp-zone hp-area hp-hint hp-hint-midi', open === 'midi' && 'on')} data-tip="MIDI 模式 / Clock" aria-label="MIDI 模式" style={gArea(183, 482, 338, 600)} onClick={e => toggle('midi', e)}><span className="hp-hint-glow" aria-hidden="true" /></Button>
      <Button variant="ghost" type="button" className={cn('hp-zone hp-area hp-hint hp-hint-strings', open === 'strings' && 'on')} data-tip="琴弦力度曲线" aria-label="琴弦调整" style={gArea(398, 488, 741, 595)} onClick={e => toggle('strings', e)}><span className="hp-hint-glow" aria-hidden="true" /></Button>
      <Button variant="ghost" type="button" className={cn('hp-zone hp-area hp-hint hp-hint-neck', open === 'neck' && 'on')} data-tip="指板调整" aria-label="指板调整" style={gArea(860, 494, 1518, 588)} onClick={e => toggle('neck', e)}><span className="hp-hint-glow" aria-hidden="true" /></Button>

      <Button variant="ghost" type="button" data-language-value="" className={cn('hp-zone hp-expression-hit hp-hint hp-hint-expression', open === 'expression' && 'on')} data-tip={t('声部音量')} aria-label={t('声部音量')} style={gArea(128, 588, 868, 816)} onClick={e => toggle('expression', e)}><svg viewBox="0 0 740 228" preserveAspectRatio="none" aria-hidden="true"><defs><radialGradient id="expression-hint"><stop offset="0" stopColor="var(--hint-color)" /><stop offset=".55" stopColor="var(--hint-color)" stopOpacity=".65" /><stop offset="1" stopColor="var(--hint-color)" stopOpacity="0" /></radialGradient></defs><path className="hp-hint-glow" d="M 29 15 L 703 13 C 706 52 706 100 685 126 C 664 147 626 143 589 143 C 526 142 482 136 447 145 C 398 156 366 178 320 195 C 277 211 231 218 190 210 C 126 203 89 171 65 128 C 45 94 35 57 29 15 Z" /></svg></Button>
      {shown === 'expression' && <Panel closing={closing} title={t('声部音量')} className="hp-expression" style={anchor} onClose={() => setOpen(null)}>
        <div data-language-value="" className="hp-expression-fields">{mixer.map(s => { const level = mixDraft?.id === s.id ? mixDraft.v : s.value; const off = s.value === null; return <div key={s.id} className={cn('hp-expression-strip', (s.muted || off) && 'muted')}>
          <Field label={t(s.label)} value={level ?? '—'}><Slider disabled={s.muted || off} label={t(s.label)} min={0} max={s.max} value={s.value ?? 0} onDraft={value => { setMixDraft(value === null ? null : { id: s.id, v: value }); if (s.live && value !== null) onMixerValue(s.id, value); }} onCommit={value => onMixerValue(s.id, value)} /></Field>
          <div className="hp-expression-switches"><Button variant="ghost" type="button" disabled={off} aria-pressed={s.muted} aria-label={`${t(s.label)} ${t('静音')}`} title={t('静音')} className={cn('hp-expression-ms mute', s.muted && 'on')} onClick={() => onMixerMute(s.id)}>M</Button></div>
        </div>; })}</div>
      </Panel>}

      <PerformanceGlow pulse={stringPulse} connected={connected} style={gArea(128, 268, 1664, 816)} />
      {connected && musicMode === 0 && fretMap && <div data-testid="held-frets" className="held-frets" aria-hidden="true">
        {fretMap.strings.flatMap((frets, string) => frets.map((value, fret) => {
          if (!value || fret >= FRET_X.length - 1) return null;
          const x = (FRET_X[fret] + FRET_X[fret + 1]) / 2, y = 578.5 - string * 15;
          return <i key={`${string}-${fret}`} data-string={string + 1} data-fret={fret + 1} style={{ left: fx(gX(x)), top: fy(gY(neckY(x, y))), opacity: 0.15 + 0.85 * value / 15 }} />;
        }))}
      </div>}
      {/* One-touch chord drawer: slides out of the headstock over all 17 frets, fret 1 nearest the nut. */}
      <div className={cn('chord-drawer', chordOn && 'open')} style={gArea(860, 500, 1518, 584)} aria-hidden={!chordOn}>
        {chordBusy && <span className="ct-spinner occ-spinner" role="status" aria-label={t('正在写入一键和弦')} />}
        <div className="chord-drawer-inner">{Array.from({length:7}, (_, i) => <div className="chord-fret" key={i}>{(chordMode === 1 ? [i, i + 7] : [i]).map(slot => {
          const c = chords[slot];
          const force = Math.max(0, ...(fretMap?.strings ?? []).map((frets, string) => chordMode !== 1 || (slot < 7 ? string >= 3 : string < 3) ? frets[i] ?? 0 : 0));
          return <Button variant="ghost" type="button" key={slot} disabled={chordBusy} tabIndex={chordOn ? 0 : -1} className={cn('chord-cell', shown === 'chord' && chordFret === slot && 'on', heldSlots.includes(slot) && 'held')} style={{ ['--chord' as string]: CHORD_COLORS[i], ['--held-opacity' as string]: 0.35 + 0.65 * force / 15 } as CSSProperties} aria-label={`第 ${i + 1} 品${chordMode === 1 ? slot < 7 ? '上组' : '下组' : ''}和弦 ${c ? labelText(toDegree(c, occKey), occKey, notation) : '未识别'}`} onClick={e => openChord(slot, e)}><small>{i + 1}{chordMode === 1 ? slot < 7 ? '↑' : '↓' : ''}</small><b>{c ? (() => { const l = chordLabel(toDegree(c, occKey), occKey, notation); return <span style={{ fontSize: `min(1em, ${90 / Math.max(3, (l.root + l.suffix).length)}cqw)` }}>{l.root + l.suffix}</span>; })() : '—'}</b></Button>;
        })}</div>)}</div>
      </div>
      {chordOn && <Button variant="ghost" data-language-value="" className="hp-zone hp-area occ-mode" style={gArea(742, 492, 812, 588)} disabled={chordBusy} data-tip={t("切换一键和弦基础 / 高级")} aria-label={t(`一键和弦模式：${chordMode === 1 ? '高级' : chordMode === 0 ? '基础' : '未读取'}，点击切换`)} onClick={() => { setOpen(null); onChordMode?.(chordMode === 1 ? 0 : 1); }}><span>{t(chordBusy ? '…' : chordMode === 1 ? '高级' : chordMode === 0 ? '基础' : '—')}</span></Button>}

      <Button variant="ghost" type="button" data-language-value="" className={cn('mode-badge', chordOn && 'chord')} data-mode={musicMode ?? -1} style={gArea(1528, 506, 1650, 576)} aria-label={t(`演奏模式：${musicMode === null ? '未连接' : MODE_BADGE[musicMode] ?? '未知'}，点击切换`)} onClick={() => onMusicMode?.(((musicMode ?? 0) + 1) % 3)}>{t(musicMode === null ? '—' : MODE_BADGE[musicMode] ?? '?')}</Button>

      {shown === 'chord' && <Panel closing={closing} title={`第 ${chordFret % 7 + 1} 品${chordMode === 1 ? chordFret < 7 ? '上组' : '下组' : ''}和弦`} sub={labelText(draft, occKey, notation)} className="hp-chord" style={anchor} onClose={() => setOpen(null)}>
        <DegreePicker draft={draft} musicKey={occKey} notation={notation} onChange={setDraft} />
        <Button type="button" className="chord-apply" disabled={chordBusy} onClick={() => { onChords?.(chordFret, inKey(draft, occKey)); setOpen(null); }}>{`填入第 ${chordFret % 7 + 1} 品${chordMode === 1 ? chordFret < 7 ? '上组' : '下组' : ''}`}</Button>
      </Panel>}

      {zone && <Panel closing={closing} title={`敲击区 ${zoneIdx + 1} · ${tapTab === 'ag' ? 'to AG' : 'to MIDI'}`} className="hp-tap" style={anchor} onClose={() => setOpen(null)}>
        <Seg label="输出目标" items={[{ v: 'ag', t: 'to AG' }, { v: 'midi', t: 'to MIDI' }] as const} value={tapTab} onChange={v => setTapTab(v)} />
        {tapTab === 'ag' ? <>
          <Field label="模式"><SettingSelect className="hp-select" value={zone.mode} onChange={e => setZone({ mode: +e.target.value }, [tapZoneMode(zoneIdx, +e.target.value), tapRefresh])}>{TAP_MODE_ORDER.map(i => <option key={i} value={i}>{TAP_MODES[i]}</option>)}</SettingSelect></Field>
          {zone.mode === 1 && <Field label="音色"><SettingSelect className="hp-select" value={zone.sound} onChange={e => setZone({ sound: +e.target.value }, [tapZoneSound(zoneIdx, +e.target.value), tapRefresh])}>{PLATE_SOUNDS.map((m, i) => <option key={m} value={i}>{m}</option>)}</SettingSelect></Field>}

        </> : <>
          <div className="hp-row"><span className="hp-label">发送 MIDI</span><Toggle label="发送 MIDI" on={zone.midiOn} onChange={v => setZone({ midiOn: v }, [tapMidiEnable(zoneIdx, v)])} /></div>
          <Field label="触发方式"><Seg label="触发方式" items={TAP_TRIGGERS.map((t, i) => ({ v: i, t }))} value={zone.trigger} onChange={v => setZone({ trigger: v }, [tapMidiTrigger(zoneIdx, v)])} /></Field>
          <Field label="音符编号" value={`${noteDraft ?? zone.note} · ${noteName(noteDraft ?? zone.note)}`}><Slider label="音符编号" onDraft={setNoteDraft} min={0} max={127} value={zone.note} onCommit={v => setZone({ note: v }, [tapMidiNote(zoneIdx, v)])} /></Field>
          <Field label="最大力度限制（三区共用）" value={velDraft ?? velMax}><Slider label="最大力度限制" onDraft={setVelDraft} min={0} max={127} value={velMax} onCommit={v => { setVelMax(v); onSend([tapVelocityMax(v), tapRefresh]); }} /></Field>
        </>}
      </Panel>}

      {shown === 'midi' && <Panel closing={closing} title="MIDI 模式" className="hp-midi" style={anchor} onClose={() => setOpen(null)}>
        <h3 className="hp-section-title">输出模式</h3>
        <div className="hp-row"><span className="hp-label">本地控制开关</span><Toggle label="本地控制开关" on={midi.local} onChange={v => { setMidi(m => ({ ...m, local: v })); onSend([midiLocalControl(v)]); }} /></div>
        <Seg label="输出模式" items={[{ v: 0, t: '标准 MIDI' }, { v: 1, t: 'MPE' }]} value={midi.mpe ? 1 : 0} onChange={v => { setMidi(m => ({ ...m, mpe: v === 1 })); onSend([mpeMode(v === 1), ...(v === 1 ? [pitchBendRange(midi.bend)] : [])]); }} />
        {!midi.mpe ? <Field label="MIDI 通道"><SettingSelect className="hp-select" value={midi.channel} onChange={e => { const ch = +e.target.value; setMidi(m => ({ ...m, channel: ch })); onSend([midiOutputChannel(ch)]); }}>
          <option value={0}>分弦多通道</option>{Array.from({ length: 16 }, (_, i) => <option key={i} value={i + 1}>通道 {i + 1}</option>)}</SettingSelect></Field> :
          <Field label="弯音范围"><Seg label="弯音范围" items={[{ v: 12, t: '±12 半音' }, { v: 24, t: '±24 半音' }] as const} value={midi.bend} onChange={v => { setMidi(m => ({ ...m, bend: v })); onSend([pitchBendRange(v)]); }} /></Field>}
        <h3 className="hp-section-title">Clock 设置</h3>
        <div className="hp-row"><span className="hp-label">硬件 Clock</span><Toggle label="硬件 Clock" on={midi.clockOn} onChange={v => { setMidi(m => ({ ...m, clockOn: v })); onSend([midiClockMode(v ? midi.clock : 0)]); }} /></div>
        <Field label="Clock 模式"><SettingSelect className="hp-select" value={midi.clock} disabled={!midi.clockOn} onChange={e => { const clock = +e.target.value; setMidi(m => ({ ...m, clock })); if (midi.clockOn) onSend([midiClockMode(clock)]); }}>{[1, 2, 3].map(i => <option key={i} value={i}>{CLOCK_MODES[i]}</option>)}</SettingSelect></Field>
      </Panel>}

      {shown === 'neck' && <Panel closing={closing} title="指板调整" className="hp-neck" style={anchor} onClose={() => setOpen(null)}>
        {!connected ? <div className="hp-locked"><Lock size={16} /><span>连接琴后可调整</span></div>
          : !leftHand ? <div className="hp-locked"><span>{leftHandStatus === 'error' ? '左手参数读取失败，请重新打开' : '正在读取左手参数…'}</span></div>
          : <>
            {LEFT_HAND_KEYS.map(key => <Field key={key} label={LEFT_HAND_LABELS[key]} value={leftDraft?.key === key ? leftDraft.v : leftHand[key]}><Slider label={LEFT_HAND_LABELS[key]} min={LEFT_HAND_MIN} max={LEFT_HAND_MAX} value={leftHand[key]} onDraft={v => setLeftDraft(v === null ? null : { key, v })} onCommit={v => onLeftHand({ ...leftHand, [key]: v })} /></Field>)}
            <Button type="button" variant="outline" className="hp-reset" onClick={onLeftHandReset}>恢复固件默认</Button>
          </>}
      </Panel>}

      <div className="fx-preview" data-expand-from style={area(874, 86, 1416, 338)}>
        <div className="fx-preview-head"><span>{part1 ? t('音色 · 声部1') : '音色'}</span><b data-language-value="" className="fx-preview-name" title={toneName ?? undefined}>{toneName || '—'}</b><Button variant="ghost" className="fx-open" disabled={!connected} title={connected ? undefined : t('请先连接串口')} onClick={onOpenEffects}><Maximize2 />展开</Button></div>
        <div className="fx-preview-chain">{chain.map((c, i) => <Button variant="ghost" type="button" key={i} className={cn('fx-chain-mini', !c.page && 'empty', c.page && !c.on && 'bypassed')} title={part1 ? c.name || '空槽位' : c.name ? `${c.name} · 点击${c.on ? '旁通' : '开启'}` : '空槽位'} aria-label={part1 ? `声部1效果器槽位 ${i}` : `旁通效果器槽位 ${i}`} aria-pressed={c.page && !part1 ? !c.on : undefined} onClick={() => { if (part1) return; if (c.page) onBypassSlot(i); else onOpenEffects(); }}>
          <div className="fx-mini-face">{c.page ? <ScaledDevice page={c.page} values={c.values} enabled={c.on} box="fit" fitPadding={4} /> : <span>＋</span>}</div>
          <span className="fx-mini-label">Slot {i}</span>
        </Button>)}</div>
      </div>
      <ChordTrack style={area(372, 470, 1222, 618)} pages={trackPages} onPages={setTrackPages} segmented={segmented} onSegmented={setSegmented} bass={bass} ts={trackTs} usable={trackEditable} musicKey={musicKey} notation={notation} onKey={setMusicKey} onNotation={setNotation} busy={chordBusy} closeSignal={closeSignal} onBass={setBass} onTs={setTrackTs} onOpen={() => { setOpen(null); onPanelOpen?.(); }} />
      <VinylPlayer control={vinyl} style={area(1258, 375, 1483, 615)} onCreate={onCreate} canCreate={connected} creating={!!creating} bass={bass} ts={trackTs} closeSignal={closeSignal} onOpen={() => { setOpen(null); onPanelOpen?.(); }} />
      {renderPedal(area(580, 644, 1362, 902))}
    </div>
    {/* Outside the scaled frame: the frame's size containment would otherwise trap this centred fixed card. */}
      {shown === 'game' && <PixelGameWindow connected={connected} fretMap={fretMap} pulse={stringPulse} closing={closing} onClose={() => setOpen(null)} />}
      {shown === 'strings' && <CurvePanel hardware={{sensitivity:sensitivity ?? null,onSensitivity:v=>{setSensitivity(v);onSend([{cmd:0xD8,payload:new Uint8Array([v])}]);}}} closing={closing} value={curve} advanced={advanced} onAdvanced={setAdvanced} onChange={editCurve} style={anchor} onCommit={onWriteCurve} onClose={() => setOpen(null)} />}
  </div>;
}
