import { useEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode, type Dispatch, type PointerEvent as ReactPointerEvent, type SetStateAction } from 'react';
import { ArrowLeft, Check, ClipboardPaste, Copy, Download, Eraser, HardDriveDownload, Minimize2, Play, Save, SlidersHorizontal, Sparkles, Square, Trash2, Upload, Zap } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { SettingSelect } from '@/components/ui/setting-select';
import { useLanguage } from '@/components/LanguageProvider';
import { Seg, Toggle } from '@/components/home/Controls';
import { loadPresets, seedTonePresets } from '@/components/PresetBar';
import { VINYL_STYLES } from '@/lib/vinyl';
import { cn } from '@/lib/utils';
import {
  BASS_LANE, BASS_PITCH_LANE, BASS_ROOT, BASS_TONES, BASS_VEL_LANE, BPM_MAX, BPM_MIN, DEFAULT_VELOCITY, DRUM_TONES, EMPTY_TONE, FRET_ROWS, HARDWARE_SLOTS, METERS, PART2_TONES, PART_SECTIONS, SECTIONS, TRACK_NAMES,
  cellKey, clearSteps, copySteps, density, draftSteps, fitDraft, hasBassResend, hitCount, isPartPattern, kindForMode, lanesFor, part1Tones, partBarsOf, pasteSteps, patternHasTone, sectionBars, sectionName, sectionsFor, loopBarsOf,
  setFretStep, setPartBars, setStep, stepsPerBar, stepsPerBeat, sustainVelocity, toggleStep, tracksFor, varyVelocities,
  type Cell, type CreationKind, type Draft, type LoopBars, type Meter, type PartBars, type PartPattern, type SectionId, type TrackId,
} from '@/lib/creation';
import { PREVIEW_CHORD, serializeRhythmTxt } from '@/lib/creationRhythm';
import { fitDrumRows, generateTrack } from '@/lib/creationGenerate';
import { RHY_ROW_LIMIT, rhythmRows } from '@/lib/creationHardware';
import { stripAudition, transposeStrings, wholeAudition } from '@/lib/creationAudition';
import { CreationPlayer, type Segment } from '@/lib/creationPlayer';
import { DEFAULT_CHORDS, MUTE, type Chord } from '@/lib/chords';
import { drumEngine } from '@/lib/drumEngine';
import { DragNumber } from './DragNumber';
import { FretEditor } from './FretEditor';
import { MidiShape } from './MidiShape';
import type { WriteProgress } from '@/lib/creationHardware';

const PRECISION = [{ v: 1, t: '1/16' }, { v: 2, t: '1/8' }, { v: 4, t: '1/4' }] as const;
const barsText = (bars: number) => bars === 0.5 ? '½' : String(bars);
/** Scale-degree names of a bass note above the root of C. */
const DEGREES = ['R', 'b2', '2', 'b3', '3', '4', 'b5', '5', 'b6', '6', 'b7', '7'] as const;
const degreeOf = (pitch: number) => DEGREES[(((pitch || BASS_ROOT) - BASS_ROOT) % 12 + 12) % 12] ?? 'R';

export type CreationChord = { name: string; midi: number[]; chord: Chord };
type Props = {
  closing?: boolean; musicMode: number | null; draft: Draft; onDraft: Dispatch<SetStateAction<Draft>>; onClose: () => void;
  /** MIDI OUT used for audition; `send` is a no-op target when nothing is connected. */
  midi: { active: boolean; send: (data: number[], timestamp: number) => void };
  /** The seven one-touch chords of the guitar (strings 1 → 6 as absolute pitches), used to audition a part. */
  chords: readonly CreationChord[];
  /** Tempo, metre and transpose are shared by the whole app and the guitar; the window never keeps its own. */
  bpm: number; onBpm: (bpm: number) => void; meter: Meter; onMeter: (meter: Meter) => void; transpose: number;
  /** Switches the guitar's play mode: drum machine = free or intermediate, style pack = beginner. */
  onMode: (mode: number) => void;
  busy: boolean; progress: WriteProgress | null; currentChanged: boolean; onLoadCurrent: () => void;
  onTry: (draft: Draft) => void; onSave: (draft: Draft) => void; onWrite: (draft: Draft, slot: number) => Promise<boolean>;
};

/** The creation window: section overview, bar editor, generation and MIDI audition. Saving and writing to the guitar are not wired yet. */
export function CreationWindow({ closing, musicMode, draft: stored, onDraft, onClose, midi, chords, bpm, onBpm, meter, onMeter, transpose, onMode, busy, progress, currentChanged, onLoadCurrent, onTry, onSave, onWrite }: Props) {
  const { t } = useLanguage();
  const draft: Draft = { ...stored, bpm, meter };
  const [offlineKind, setOfflineKind] = useState<CreationKind>('drum');
  const kind = musicMode === null ? offlineKind : kindForMode(musicMode);
  const tracks = tracksFor(kind);
  // The drum-machine mode the guitar was in before a style pack was chosen here.
  const drumMode = useRef<number | null>(musicMode === 0 || musicMode === 1 ? musicMode : null);
  useEffect(() => { if (musicMode === 0 || musicMode === 1) drumMode.current = musicMode; }, [musicMode]);
  const switchKind = (next: CreationKind) => {
    if (next === kind) return;
    setOfflineKind(next);
    onMode(next === 'style' ? 2 : drumMode.current ?? 0);
  };
  const [edit, setEdit] = useState<{ track: TrackId; section: SectionId } | null>(null);
  const [bar, setBar] = useState(0);
  const [lane, setLane] = useState<string>('d36');
  const [quantize, setQuantize] = useState<number>(1);
  const [precision, setPrecision] = useState<number>(1);
  const [velocity, setVelocity] = useState(DEFAULT_VELOCITY);
  const [noteSel, setNoteSel] = useState<{ lane: string; step: number } | null>(null);
  const velDrag = useRef<{ lane: string; step: number } | null>(null);
  const [chordSel, setChordSel] = useState(0);
  const chordRef = useRef(0);
  const chordsRef = useRef(chords); chordsRef.current = chords;
  /** 'whole', or the cell key of the one section and track being auditioned. */
  const [playing, setPlaying] = useState<string | null>(null);
  const [playAt, setPlayAt] = useState<{ section: SectionId; step: number } | null>(null);
  const player = useRef<CreationPlayer | null>(null);
  const draftRef = useRef(draft); draftRef.current = draft;
  const bpmRef = useRef(bpm); bpmRef.current = bpm;
  const transposeRef = useRef(transpose); transposeRef.current = transpose;
  const variants = useRef<Record<TrackId, number>>({ part1: -1, part2: -1, rhythm: -1 });
  const [clip, setClip] = useState<Cell | null>(null);
  const [writeOpen, setWriteOpen] = useState(false);
  const [slot, setSlot] = useState(1);
  const [confirm, setConfirm] = useState(false);
  const [replaceConfirm, setReplaceConfirm] = useState(false);
  useEffect(()=>{setConfirm(false);},[kind]);
  const [tones, setTones] = useState<string[]>([]);
  useEffect(() => { seedTonePresets(); setTones(part1Tones(loadPresets('tile1', 'tone'))); }, []);
  // A style-pack track cannot stay open once the guitar leaves beginner mode.
  useEffect(() => { if (edit && !tracks.includes(edit.track)) setEdit(null); }, [kind]); // eslint-disable-line react-hooks/exhaustive-deps
  const later = () => toast.info(t('该功能在后续版本接入'), { id: 'creation-later' });
  const patch = (p: Partial<Draft>) => onDraft(fitDraft({ ...draft, ...p }));
  const tone = (p: Partial<Draft['tones']>) => onDraft({ ...draft, tones: { ...draft.tones, ...p } });
  const meterText = `${draft.meter[0]}/${draft.meter[1]}`;
  const spb = stepsPerBar(draft.meter), beat = stepsPerBeat(draft.meter);
  const part1 = draft.tones.part1 && tones.includes(draft.tones.part1) ? draft.tones.part1 : '';
  const isKey = (track: TrackId) => track !== 'rhythm' && draft.partType[track] === 'key';
  const hasTone = (track: TrackId, section: SectionId) => track === 'part1' ? !!part1 : patternHasTone(draft, track, section);

  const open = (track: TrackId, section: SectionId) => {
    const target = sectionsFor(track).some(s => s.id === section) ? section : track === 'rhythm' ? 'verse' : 'pick';
    if (!hasTone(track, target) || isKey(track)) return;
    setEdit({ track, section: target }); setBar(0); setNoteSel(null);
  };

  const stop = () => { player.current?.stop(); setPlaying(null); setPlayAt(null); };
  useEffect(() => {
    if (edit && !hasTone(edit.track, edit.section)) { setEdit(null); setNoteSel(null); }
    // A cleared tone must also release already sounding notes, not just remove future events.
    if (playing) stop();
  }, [part1, draft.tones.part2Pick, draft.tones.part2Strum]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    const leave = () => player.current?.stop();
    window.addEventListener('pagehide', leave);
    return () => { window.removeEventListener('pagehide', leave); leave(); };
  }, []);
  // Section, document kind, metre and the MIDI port are fixed for one playback; tempo follows live.
  useEffect(() => { if (playing) stop(); }, [closing, midi.active, meterText, edit?.track, edit?.section, edit === null, kind]); // eslint-disable-line react-hooks/exhaustive-deps
  // Free mode has drums only; every other mode also needs to know which chord the bass and parts follow.
  const withChord = musicMode !== 0;
  const audition = (key: string, source: () => Segment[], loop: boolean, chordNote: number | null) => {
    if (playing === key) { stop(); return; }
    stop();
    if (!midi.active) { toast.error(t('请先连接 MIDI 输出'), { id: 'creation-play' }); return; }
    if (!source().length) { toast.info(t('没有可播放的内容'), { id: 'creation-play' }); return; }
    drumEngine.halt();
    (player.current ??= new CreationPlayer()).start({
      source, loop, bpm: () => bpmRef.current, send: midi.send, chordNote,
      context: () => ({ bass: withChord, chord: transposeStrings(chordsRef.current[chordRef.current]?.midi ?? [], transposeRef.current), partType: draftRef.current.partType, part2Tones: { pick: draftRef.current.tones.part2Pick, strum: draftRef.current.tones.part2Strum } }),
      onStep: (section, step) => setPlayAt({ section, step }), onEnd: () => { setPlaying(null); setPlayAt(null); },
    });
    setPlaying(key);
  };
  const playWhole = () => audition('whole', () => wholeAudition(draftRef.current, { style: kind === 'style', bass: withChord, transpose: transposeRef.current, part1Available: !!part1 }), false, null);
  const playStrip = (track: TrackId, section: SectionId) => audition(cellKey(track, section),
    () => stripAudition(draftRef.current, track, section, chordsRef.current[chordRef.current]?.chord ?? DEFAULT_CHORDS[0]!, { bass: withChord, transpose: transposeRef.current, part1Available: !!part1 }),
    true, withChord ? PREVIEW_CHORD.notes[chordSel] ?? null : null);
  const chordStrings = chords.map(c => ({ name: c.name, strings: [5, 4, 3, 2, 1, 0].map(i => (c.midi[i] ?? MUTE) !== MUTE) }));
  const tapChord = (index: number) => {
    chordRef.current = index; setChordSel(index);
    player.current?.refreshContext();
    const note = PREVIEW_CHORD.notes[index];
    if (!midi.active || note === undefined) return;
    const now = performance.now();
    midi.send([0x90 | PREVIEW_CHORD.channel, note, PREVIEW_CHORD.velocity], now);
    midi.send([0x80 | PREVIEW_CHORD.channel, note, 0], now + 62);
  };
  const rows = useMemo(() => rhythmRows(draft, kind), [draft, kind]);
  const trimNote = (removed = 0, shortened = false) => (shortened ? ` · ${t('超500行，循环已改为4小节')}` : '') + (removed ? ` · ${t('已按500行上限精简弱音点')} ${removed}` : '');
  const generated = (source: string, material: boolean, track: TrackId, removed = 0, shortened = false) => {
    if (track !== 'rhythm' && !material) toast.info(t('该拍号暂无内置节奏型'), { id: 'creation-generate' });
    else toast.success((material ? `${t('已生成')} · ${source}` : t('已按参考算法生成')) + trimNote(removed, shortened), { id: 'creation-generate' });
  };
  const generateCell = (track: TrackId, section: SectionId) => { if (!hasTone(track, section)) return; const r = generateTrack(draft, track, [section], ++variants.current[track]); onDraft(r.draft); generated(r.source, r.material, track, r.trimmed, r.shortened); };
  const generateAll = () => {
    let next = draft, removed = 0, shortened = false; const names: string[] = [];
    for (const track of tracks) { if (isKey(track)) continue; const sections = sectionsFor(track).filter(x => hasTone(track, x.id)).map(x => x.id); if (!sections.length) continue; const r = generateTrack(next, track, sections, ++variants.current[track]); next = r.draft; removed += r.trimmed ?? 0; shortened ||= !!r.shortened; if (r.source) names.push(r.source); }
    onDraft(next);
    toast.success((names.length ? `${t('已生成')} · ${names.join(' / ')}` : t('已按参考算法生成')) + trimNote(removed, shortened), { id: 'creation-generate' });
  };
  const toneFields = (track: TrackId) => track === 'part1' ? <label className="crt-field"><span>{t('音色')}</span>
      <SettingSelect aria-label={t('声部 1 音色')} value={part1} onChange={e => tone({ part1: e.target.value || null })}>
        <option value="">{t('空')}</option>{tones.map(name => <option key={name} value={name}>{t(name)}</option>)}</SettingSelect></label>
    : track === 'part2' ? <>
      <label className="crt-field"><span>{t('拨弦音质')}</span><SettingSelect aria-label={t('声部 2 拨弦音质')} value={draft.tones.part2Pick} onChange={e => tone({ part2Pick: e.target.value })}><option value={EMPTY_TONE}>{t('空')}</option>{PART2_TONES.map(o => <option key={o.code} value={o.code}>{t(o.name)}</option>)}</SettingSelect></label>
      <label className="crt-field"><span>{t('扫弦音质')}</span><SettingSelect aria-label={t('声部 2 扫弦音质')} value={draft.tones.part2Strum} onChange={e => tone({ part2Strum: e.target.value })}><option value={EMPTY_TONE}>{t('空')}</option>{PART2_TONES.map(o => <option key={o.code} value={o.code}>{t(o.name)}</option>)}</SettingSelect></label>
    </> : <>
      <label className="crt-field"><span>{t('鼓音质')}</span><SettingSelect aria-label={t('鼓音质')} value={draft.tones.drum} onChange={e => tone({ drum: e.target.value })}>{DRUM_TONES.map(o => <option key={o.code} value={o.code}>{t(o.name)}</option>)}</SettingSelect></label>
      <label className="crt-field"><span>{t('贝斯音质')}</span><SettingSelect aria-label={t('贝斯音质')} value={draft.tones.bass} onChange={e => tone({ bass: e.target.value })}>{BASS_TONES.map(o => <option key={o.code} value={o.code}>{t(o.name)}</option>)}</SettingSelect></label>
      {hasBassResend(kind) && <div className="crt-field crt-switch"><span>{t('补发贝斯音色')}</span><Toggle label={t('补发贝斯音色')} on={draft.bassResend} onChange={v => onDraft({ ...draft, bassResend: v })} /></div>}
    </>;

  const trackPanel = (track: TrackId) => <div className="crt-track">
    <div className="crt-track-title"><b>{t(track === 'rhythm' ? (kind === 'style' ? '轨道 3 · 鼓机 / 贝斯' : '鼓机 / 贝斯') : track === 'part1' ? '轨道 1 · 声部 1' : '轨道 2 · 声部 2')}</b>
      {track !== 'rhythm' && <Seg label={`${t(TRACK_NAMES[track])} ${t('类型')}`} items={[{ v: 'fret', t: 'FRET' }, { v: 'key', t: 'KEY' }] as const} value={draft.partType[track]} onChange={v => onDraft({ ...draft, partType: { ...draft.partType, [track]: v } })} />}</div>
    <div className="crt-track-tones">{toneFields(track)}</div>
  </div>;
  const cellCard = (track: TrackId, section: SectionId, head?: ReactNode) => {
    const total = draftSteps(draft, track, section), key = cellKey(track, section), cell = draft.cells[key];
    const filled = density(cell, total).some(Boolean), label = `${t(TRACK_NAMES[track])} ${t(sectionName(section))}`;
    const locked = !hasTone(track, section) || isKey(track);
    return <div key={section} className={cn('crt-cell', !filled && 'empty', locked && 'locked', playing === key && 'playing')}>
      {head}
      <Button variant="ghost" type="button" className="crt-cell-open" disabled={locked} aria-label={`${label} ${t('编辑')}`} onClick={() => open(track, section)}>
        {!hasTone(track, section) ? <span className="crt-cell-empty">{t('未选音色')}</span> : isKey(track) ? <span className="crt-cell-empty">{t('KEY 开发中')}</span> : filled ? <MidiShape track={track} cell={cell} steps={total} /> : <span className="crt-cell-empty">{t('空')}</span>}
      </Button>
      <div className="crt-cell-foot">
        <Button variant="ghost" type="button" className="crt-mini" disabled={playing !== key && (locked || !filled)} aria-pressed={playing === key} aria-label={`${t('试听')} ${label}`} onClick={() => playStrip(track, section)}>{playing === key ? <Square /> : <Play />}{t(playing === key ? '停止' : '试听')}</Button>
        <Button variant="ghost" type="button" className="crt-mini" disabled={locked} aria-label={`${t('生成')} ${label}`} onClick={() => generateCell(track, section)}><Sparkles />{t('生成')}</Button>
      </div>
    </div>;
  };
  const overview = <div className="crt-overview" data-tracks={tracks.length}>
    {tracks.filter((x): x is 'part1' | 'part2' => x !== 'rhythm').map(track => <div key={track} className="crt-part" data-track={track}>
      {trackPanel(track)}
      {PART_SECTIONS.map(s => cellCard(track, s.id, <div className="crt-pattern-head"><b>{t(s.name)}</b>
        <fieldset className="crt-pattern-bars" disabled={!hasTone(track, s.id) || isKey(track)}><Seg label={`${t(TRACK_NAMES[track])} ${t(s.name)} ${t('小节数')}`} items={[{ v: 2, t: `2 ${t('小节')}` }, { v: 4, t: `4 ${t('小节')}` }]} value={partBarsOf(draft, track, s.id)} onChange={v => onDraft(setPartBars(draft, track, s.id, v as PartBars))} /></fieldset></div>))}
    </div>)}
    <div className="crt-matrix">
      <div className="crt-corner">{t('段落总览')}</div>
      {SECTIONS.map(s => <div key={s.id} className="crt-col-head"><b>{t(s.name)}</b>
        {s.loop ? <Seg label={`${t(s.name)} ${t('小节数')}`} items={[{ v: 4, t: '4' }, { v: 8, t: '8' }] as const} value={loopBarsOf(draft, s.id)} onChange={v => patch({ loopBars: { ...draft.loopBars, [s.id]: v as LoopBars } })} />
          : <small>{`${barsText(sectionBars(s.id, draft.meter))} ${t('小节')}`}</small>}
      </div>)}
      {trackPanel('rhythm')}
      {SECTIONS.map(s => cellCard('rhythm', s.id))}
    </div>
  </div>;

  const editor = edit && (() => {
    const { track, section } = edit;
    const total = draftSteps(draft, track, section), barCount = Math.max(1, Math.ceil(total / spb)), current = Math.min(bar, barCount - 1);
    const from = current * spb, count = Math.min(spb, total - from);
    const key = cellKey(track, section), cell = draft.cells[key] ?? {};
    const lanes = lanesFor(track);
    const active = lanes.find(l => l.id === lane) ?? lanes[0];
    const bass = cell[BASS_LANE.id] ?? [];
    const held = (step: number) => { for (let i = step - 1; i >= 0 && i > step - 64; i--) { const len = bass[i] ?? 0; if (len) return i + len > step; } return false; };
    const valueOf = (id: string, step: number) => !cell[id]?.[step] ? 0 : id === BASS_LANE.id ? cell[BASS_VEL_LANE]?.[step] || DEFAULT_VELOCITY : cell[id]?.[step] ?? 0;
    // Grid cells at the chosen precision, each covering a run of sixteenth steps.
    const groups = Array.from({ length: Math.ceil(count / precision) }, (_, k) => Array.from({ length: Math.min(precision, count - k * precision) }, (_, j) => from + k * precision + j));
    const onBeat = (range: number[]) => ((range[0] ?? 0) - from) % beat === 0;
    const firstHit = (id: string, range: number[]) => range.find(step => (cell[id]?.[step] ?? 0) > 0);
    // The velocity strip shows one note per cell: the selected note, else the selected row's note, else the loudest note stacked there.
    const targetAt = (range: number[]): { lane: string; step: number } | null => {
      if (noteSel && range.includes(noteSel.step) && cell[noteSel.lane]?.[noteSel.step]) return noteSel;
      const own = active ? firstHit(active.id, range) : undefined;
      if (active && own !== undefined) return { lane: active.id, step: own };
      let best: { lane: string; step: number } | null = null, top = 0;
      for (const l of lanes) for (const step of range) { const v = valueOf(l.id, step); if (v > top) { top = v; best = { lane: l.id, step }; } }
      return best;
    };
    const setVelocityAt = (e: ReactPointerEvent<HTMLDivElement>, target: { lane: string; step: number }) => {
      const r = e.currentTarget.getBoundingClientRect(), raw = Math.max(1, Math.min(127, Math.round(127 * (r.bottom - e.clientY) / r.height)));
      onDraft(target.lane === BASS_LANE.id ? setStep(draft, track, section, BASS_VEL_LANE, target.step, sustainVelocity(raw)) : setStep(draft, track, section, target.lane, target.step, raw));
    };
    const selBass = noteSel?.lane === BASS_LANE.id && cell[BASS_LANE.id]?.[noteSel.step] ? noteSel.step : null;
    const playStep = playing === key && playAt?.section === section ? playAt.step : null;
    const generateBar = () => {
      const r = generateTrack(draft, track, [section], ++variants.current[track]);
      const pasted = pasteSteps(clearSteps(draft, track, section, from, count), track, section, from, copySteps(r.draft, track, section, from, count));
      const fit = track === 'rhythm' ? fitDrumRows(pasted, [section], from, count) : { draft: pasted, removed: 0 };
      onDraft(fit.draft);
      generated(r.source, r.material, track, fit.removed);
    };
    const exportFile = () => {
      const url = URL.createObjectURL(new Blob([serializeRhythmTxt({ bpm: draft.bpm, meter: draft.meter, steps: total, cell })], { type: 'text/plain;charset=utf-8' }));
      const a = document.createElement('a');
      a.href = url; a.download = `RHY_${(draft.name.trim() || 'custom').replace(/[\\/:*?"<>|]+/g, '_')}_${draft.meter.join('')}_${draft.bpm}.txt`; a.click();
      URL.revokeObjectURL(url);
    };
    const muteRange = (start: number, size: number, on: boolean) => {
      let next = draft;
      for (let i = start; i < start + size; i++) next = setStep(next, track, section, FRET_ROWS.mute, i, on ? 1 : 0);
      onDraft(next);
    };
    return <div className="crt-editor">
      <div className="crt-edit-bar">
        <Button variant="ghost" type="button" className="crt-back" onClick={() => setEdit(null)}><ArrowLeft />{t('返回段落总览')}</Button>
        {tracks.length > 1 && <div className="crt-tabs" role="tablist" aria-label={t('轨道')}>{tracks.map(id => <Button key={id} variant="ghost" type="button" role="tab" aria-selected={id === track} disabled={isKey(id)} className={cn(id === track && 'on')} onClick={() => open(id, section)}>{t(TRACK_NAMES[id])}</Button>)}</div>}
        <div className="crt-tabs" role="tablist" aria-label={t('段落')}>{sectionsFor(track).map(s => <Button key={s.id} variant="ghost" type="button" role="tab" disabled={!hasTone(track, s.id)} aria-selected={s.id === section} className={cn(s.id === section && 'on')} onClick={() => open(track, s.id)}>{t(s.name)}</Button>)}</div>
        {isPartPattern(section) && track !== 'rhythm' && <Seg label={t('小节数')} items={[{ v: 2, t: `2 ${t('小节')}` }, { v: 4, t: `4 ${t('小节')}` }]} value={partBarsOf(draft, track, section)} onChange={v => { onDraft(setPartBars(draft, track, section as PartPattern, v as PartBars)); setBar(0); }} />}
      </div>
      <div className="crt-bars" role="tablist" aria-label={t('小节')}>{Array.from({ length: barCount }, (_, i) => { const n = Math.min(spb, total - i * spb);
        return <Button key={i} variant="ghost" type="button" role="tab" aria-selected={i === current} aria-label={`${t('第')} ${i + 1} ${t('小节')}`} className={cn('crt-bar', i === current && 'on')} onClick={() => setBar(i)}><b>{n < spb ? '½' : i + 1}</b><MidiShape track={track} cell={cell} from={i * spb} steps={n} /></Button>; })}
      </div>
      <div className="crt-edit-main">
        <div className="crt-grid-wrap">
          {track === 'rhythm' ? <>
          <div className="crt-grid" style={{ ['--steps' as string]: groups.length } as CSSProperties}>
            <div className="crt-lane crt-ruler"><span className="crt-lane-name" />{groups.map((range, i) => <span key={i} className={cn('crt-tick', onBeat(range) && 'beat', playStep !== null && range.includes(playStep) && 'now')}>{onBeat(range) ? ((range[0] ?? 0) - from) / beat + 1 : ''}</span>)}</div>
            {lanes.map(l => <div key={l.id} className={cn('crt-lane', `g-${l.group}`, l.id === active?.id && 'sel')}>
              <Button variant="ghost" type="button" className="crt-lane-name" title={t(l.name)} onClick={() => setLane(l.id)}>{t(l.short)}{l.note >= 0 && <small>{l.note}</small>}</Button>
              {groups.map((range, i) => { const hit = firstHit(l.id, range), step = hit ?? range[0] ?? 0, v = cell[l.id]?.[step] ?? 0, isBass = l.id === BASS_LANE.id, picked = noteSel?.lane === l.id && noteSel.step === step && v > 0;
                // A note between the grid lines of a coarser view is still shown, and marked.
                const hidden = range.filter(x => (cell[l.id]?.[x] ?? 0) > 0).length > 1 || (hit !== undefined && hit !== range[0]);
                return <Button key={i} variant="ghost" type="button" aria-pressed={v > 0} aria-label={`${t(l.name)} ${t('第')} ${(range[0] ?? 0) - from + 1} ${t('步')}`} title={t(v > 0 ? '左键选中，右键删除' : '左键写入')}
                  className={cn('crt-step', onBeat(range) && 'beat', v > 0 && 'on', picked && 'picked', hidden && 'more', playStep !== null && range.includes(playStep) && 'now', isBass && !v && held(step) && 'held')} style={v > 0 && !isBass ? { ['--v' as string]: v / 127 } as CSSProperties : undefined}
                  onClick={() => { setLane(l.id); setNoteSel({ lane: l.id, step }); if (!v) onDraft(toggleStep(draft, track, section, l.id, step, isBass ? Math.min(Math.max(quantize, precision), total - step) : velocity, velocity)); }}
                  onContextMenu={e => { e.preventDefault(); if (!v) return; onDraft(toggleStep(draft, track, section, l.id, step, 0)); if (picked) setNoteSel(null); }}>{isBass && v > 0 ? degreeOf(cell[BASS_PITCH_LANE]?.[step] ?? 0) : ''}</Button>; })}
            </div>)}
          </div>
          <div className="crt-velocity" style={{ ['--steps' as string]: groups.length } as CSSProperties}>
            <span className="crt-lane-name">{t('力度')}</span>
            {groups.map((range, i) => { const target = targetAt(range), v = target ? valueOf(target.lane, target.step) : 0, isBass = target?.lane === BASS_LANE.id;
              return <div key={i} className={cn('crt-vel', onBeat(range) && 'beat', target && noteSel?.lane === target.lane && noteSel.step === target.step && 'picked', target && target.lane !== active?.id && 'other')} role="slider" aria-label={`${t('力度')} ${i + 1}`} aria-valuemin={isBass ? 49 : 1} aria-valuemax={isBass ? 110 : 127} aria-valuenow={v} tabIndex={-1}
                title={target ? t(lanes.find(l => l.id === target.lane)?.name ?? '') : undefined}
                onPointerDown={e => { if (!target || e.button !== 0) return; velDrag.current = target; e.currentTarget.setPointerCapture(e.pointerId); setLane(target.lane); setNoteSel(target); setVelocityAt(e, target); }}
                onPointerMove={e => { if (velDrag.current) setVelocityAt(e, velDrag.current); }} onPointerUp={() => { velDrag.current = null; }} onPointerCancel={() => { velDrag.current = null; }}>
                <i style={{ height: `${v / 127 * 100}%` }} />{v > 0 && <small>{v}</small>}</div>; })}
          </div>
          </> : <FretEditor cell={cell} total={total} spb={spb} beat={beat} bar={current} playStep={playStep} res={precision} chords={chordStrings} chord={chordSel} onBar={setBar} onChord={tapChord}
            onStep={(step, value) => onDraft(setFretStep(draft, track, section, step, value))} onMute={muteRange} />}
        </div>
        <aside className="crt-side">
          <div className="crt-side-title">{`${t(TRACK_NAMES[track])} · ${t(sectionName(section))}`}</div>
          <Button variant="ghost" type="button" className="crt-act primary" aria-pressed={playing === key} onClick={() => playStrip(track, section)}>{playing === key ? <Square /> : <Play />}{t(playing === key ? '停止' : '试听本条')}</Button>
          <div className="crt-field crt-switch"><span>{t('步进精度')}</span><Seg label={t('步进精度')} items={PRECISION} value={precision} onChange={setPrecision} /></div>
          <Button variant="ghost" type="button" className="crt-act" onClick={generateBar}><Sparkles />{t('生成本小节')}</Button>
          <Button variant="ghost" type="button" className="crt-act" title={t('随机微调本小节力度，不增减音符')} disabled={!hitCount(cell)} onClick={() => onDraft(varyVelocities(draft, track, section, from, count))}><SlidersHorizontal />{t('微调')}</Button>
          <Button variant="ghost" type="button" className="crt-act" onClick={() => { setClip(copySteps(draft, track, section, from, count)); toast.success(t('已复制本小节'), { id: 'creation-copy' }); }}><Copy />{t('复制本小节')}</Button>
          <Button variant="ghost" type="button" className="crt-act" disabled={!clip} onClick={() => { if (clip) onDraft(pasteSteps(clearSteps(draft, track, section, from, count), track, section, from, clip)); }}><ClipboardPaste />{t('粘贴到本小节')}</Button>
          <Button variant="ghost" type="button" className="crt-act" onClick={() => onDraft(clearSteps(draft, track, section, from, count))}><Eraser />{t('清空本小节')}</Button>
          <Button variant="ghost" type="button" className="crt-act" onClick={() => onDraft(clearSteps(draft, track, section))}><Trash2 />{t('清空整段')}</Button>
          {track !== 'rhythm' && <>
            <Button variant="ghost" type="button" className="crt-act" disabled><Upload />{t('导入 MIDI')}<small>{t('开发中')}</small></Button>
            <Button variant="ghost" type="button" className="crt-act" disabled={!hitCount(cell)} onClick={exportFile}><Download />{t('导出文件')}</Button>
          </>}
          {track === 'rhythm' && <>
            <label className="crt-field"><span>{t('默认力度')}</span><input className="crt-bpm" type="number" aria-label={t('默认力度')} min={1} max={127} value={velocity} onChange={e => setVelocity(Math.max(1, Math.min(127, Math.round(Number(e.target.value)) || 1)))} /></label>
            <div className="crt-field crt-switch"><span>{t('贝斯音长')}</span><Seg label={t('贝斯音长')} items={PRECISION} value={quantize} onChange={setQuantize} /></div>
            {selBass !== null && <label className="crt-field"><span>{t('贝斯音高')}</span><input className="crt-bpm" type="number" aria-label={t('贝斯音高')} min={36} max={72} value={cell[BASS_PITCH_LANE]?.[selBass] || BASS_ROOT}
              onChange={e => onDraft(setStep(draft, track, section, BASS_PITCH_LANE, selBass, Math.max(36, Math.min(72, Math.round(Number(e.target.value)) || BASS_ROOT))))} /></label>}
          </>}
          <div className="crt-side-tones">{toneFields(track)}</div>
        </aside>
      </div>
    </div>;
  })();

  const target = t(kind === 'style' ? '风格包' : '鼓机');
  return <div data-language-value="" className={cn('fx-window crt-window', closing && 'closing')} role="dialog" aria-label={t('创作')} data-kind={kind}>
    <fieldset className="crt-fieldset" disabled={busy}>
    <div className="pdl-window-head crt-head">
      <span className="fx-window-title">{t('创作')}
        <Seg label={t('创作类型')} items={[{ v: 'drum', t: t('鼓机') }, { v: 'style', t: t('风格包') }] as const} value={kind} onChange={switchKind} />
        {musicMode === 0 && <small className="crt-badge" role="status">{t('自由模式没有贝斯声音')}</small>}</span>
      <div className="crt-meta">
        <input className="crt-name" aria-label={t('名称')} placeholder={t('未命名')} maxLength={24} value={draft.name} onChange={e => onDraft({ ...draft, name: e.target.value })} />
        <label className="crt-field"><span>{t('风格')}</span><SettingSelect aria-label={t('风格')} value={draft.style} onChange={e => onDraft({ ...draft, style: Number(e.target.value) })}>{VINYL_STYLES.map((name, i) => <option key={name} value={i}>{t(name)}</option>)}</SettingSelect></label>
        <label className="crt-field"><span>{t('拍号')}</span><SettingSelect aria-label={t('拍号')} value={meterText} onChange={e => { const m = METERS.find(x => `${x[0]}/${x[1]}` === e.target.value); if (m) { onMeter(m); onDraft(fitDraft({ ...draft, meter: m })); setBar(0); } }}>{METERS.map(m => <option key={m.join('/')} value={m.join('/')}>{m.join('/')}</option>)}</SettingSelect></label>
        <div className="crt-field"><span>BPM</span><DragNumber label="BPM" value={bpm} min={BPM_MIN} max={BPM_MAX} onCommit={onBpm} hint={t('按住上下拖动，或双击输入')} /></div>
      </div>
      <button type="button" className="fx-window-close fx-collapse" aria-label={t('收回创作')} onClick={onClose}><Minimize2 />{t('收回')}</button>
    </div>
    {currentChanged && <div className="crt-current-change"><span>{t('当前碟片已变更，草稿保留')}</span><Button variant="ghost" className="crt-act" onClick={()=>{if(replaceConfirm){stop();onLoadCurrent();setReplaceConfirm(false);}else setReplaceConfirm(true);}}>{t(replaceConfirm?'确认替换草稿':'载入当前碟片')}</Button></div>}
    <div className="crt-body">{editor ?? overview}</div>
    <div className="crt-foot">
      <Button variant="ghost" type="button" className="crt-act primary" onClick={generateAll}><Sparkles />{t('整体生成')}</Button>
      <Button variant="ghost" type="button" className={cn('crt-act', playing === 'whole' && 'primary')} aria-pressed={playing === 'whole'} onClick={playWhole}>{playing === 'whole' ? <Square /> : <Play />}{t(playing === 'whole' ? '停止' : '整体试听')}</Button>
      <Button variant="ghost" type="button" className="crt-act" onClick={()=>{stop();onTry(draft);}}><Zap />{t('整体试弹')}</Button>
      <span className="crt-foot-gap" />
      <span className={cn('crt-rows', (rows.drum > RHY_ROW_LIMIT || rows.parts > RHY_ROW_LIMIT) && 'over')} data-testid="crt-rows">
        {`${t('鼓机行数')} ${rows.drum}/${RHY_ROW_LIMIT}`}{kind === 'style' && ` · ${t('声部行数')} ${rows.parts}/${RHY_ROW_LIMIT}`}</span>
      <Button variant="ghost" type="button" className="crt-act" onClick={()=>onSave(draft)}><Save />{t('保存为本地碟片')}</Button>
      <Button variant="ghost" type="button" className="crt-act" aria-expanded={writeOpen} onClick={() => { setWriteOpen(v => !v); setConfirm(false); }}><HardDriveDownload />{t('写入硬件')}</Button>
    </div>
    {writeOpen && <div className="crt-write" role="dialog" aria-label={t('写入硬件')}>
      <div className="float-card-head"><span>{`${t('写入硬件')} · ${target}${t('槽位')}`}</span><Button variant="ghost" className="float-close" aria-label={t('关闭写入硬件')} onClick={() => setWriteOpen(false)}>×</Button></div>
      <div className="crt-slots" role="radiogroup" aria-label={t('槽位')}>{Array.from({ length: HARDWARE_SLOTS }, (_, i) => <Button key={i} variant="ghost" type="button" role="radio" aria-checked={slot === i + 1} className={cn('pick-tile', slot === i + 1 && 'on')} onClick={() => { setSlot(i + 1); setConfirm(false); }}>{i + 1}</Button>)}</div>
      {confirm && <p className="crt-note">{`${t('槽位')} ${slot} ${t('原有内容将被覆盖，确认写入？')}`}</p>}
      <div className="crt-write-foot"><Button variant="ghost" type="button" className="crt-act" onClick={() => setWriteOpen(false)}>{t('取消')}</Button>
        {confirm ? <Button variant="ghost" type="button" className="crt-act primary" onClick={async () => { stop(); if (await onWrite(draft,slot)) { setWriteOpen(false); setConfirm(false); } }}><Check />{t('确认写入')}</Button>
          : <Button variant="ghost" type="button" className="crt-act primary" onClick={() => setConfirm(true)}><HardDriveDownload />{`${t('写入槽位')} ${slot}`}</Button>}</div>
    </div>}
    </fieldset>
    {busy && <div className="crt-progress" role="progressbar" aria-label={t('写入进度')} aria-valuemin={0} aria-valuemax={100} aria-valuenow={progress ? Math.floor(progress.done / progress.total * 100) : 0}><span>{t('正在写入，请勿断开串口')}</span><b>{progress ? `${progress.done} / ${progress.total}` : '…'}</b></div>}
  </div>;
}
