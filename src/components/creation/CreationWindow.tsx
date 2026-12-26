import { useEffect, useRef, useState, type CSSProperties, type PointerEvent as ReactPointerEvent } from 'react';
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
  BASS_LANE, BASS_PITCH_LANE, BASS_ROOT, BASS_TONES, BASS_VEL_LANE, BPM_MAX, BPM_MIN, DEFAULT_VELOCITY, DRUM_TONES, EMPTY_TONE, FRET_VEL, HARDWARE_SLOTS, METERS, PART2_TONES, SECTIONS, TRACK_NAMES,
  cellKey, clearSteps, copySteps, density, draftSteps, fitDraft, hasBassResend, hitCount, kindForMode, lanesFor, part1Tones, pasteSteps, sectionBars, loopBarsOf,
  replaceCell, setFretStep, setStep, stepsPerBar, stepsPerBeat, sustainVelocity, toggleFretMute, toggleStep, tracksFor, varyVelocities,
  type Cell, type CreationKind, type Draft, type LoopBars, type Meter, type SectionId, type TrackId,
} from '@/lib/creation';
import { PREVIEW_CHORD, fitBars, parseRhythmTxt, sectionEvents, serializeRhythmTxt } from '@/lib/creationRhythm';
import { generateTrack } from '@/lib/creationGenerate';
import { CreationPlayer, type Segment } from '@/lib/creationPlayer';
import { MUTE } from '@/lib/chords';
import { drumEngine } from '@/lib/drumEngine';
import { FretEditor } from './FretEditor';

const MODE_NAMES = ['自由', '进阶', '新手'] as const;
const QUANTIZE = [{ v: 1, t: '1/16' }, { v: 2, t: '1/8' }, { v: 4, t: '1/4' }] as const;
const barsText = (bars: number) => bars === 0.5 ? '½' : String(bars);

/** Sections an overview playback runs through, once; intro B is the alternative intro and is auditioned from its own editor. */
const PLAY_ORDER: readonly SectionId[] = ['introA', 'verse', 'chorus', 'bridge', 'fill', 'outro'];
/** Scale-degree names of a bass note above the root of C. */
const DEGREES = ['R', 'b2', '2', 'b3', '3', '4', 'b5', '5', 'b6', '6', 'b7', '7'] as const;
const degreeOf = (pitch: number) => DEGREES[(((pitch || BASS_ROOT) - BASS_ROOT) % 12 + 12) % 12] ?? 'R';

export type CreationChord = { name: string; midi: number[] };
type Props = {
  closing?: boolean; musicMode: number | null; draft: Draft; onDraft: (next: Draft) => void; onClose: () => void;
  /** MIDI OUT used for audition; `send` is a no-op target when nothing is connected. */
  midi: { active: boolean; send: (data: number[], timestamp: number) => void };
  /** The seven one-touch chords of the guitar (strings 1 → 6 as absolute pitches), used to audition part 1. */
  chords: readonly CreationChord[];
};

/** The creation window: section overview, bar editor, generation and MIDI audition. Saving and writing to the guitar are not wired yet. */
export function CreationWindow({ closing, musicMode, draft, onDraft, onClose, midi, chords }: Props) {
  const { t } = useLanguage();
  const [offlineKind, setOfflineKind] = useState<CreationKind>('drum');
  const kind = musicMode === null ? offlineKind : kindForMode(musicMode);
  const tracks = tracksFor(kind);
  const [edit, setEdit] = useState<{ track: TrackId; section: SectionId } | null>(null);
  const [bar, setBar] = useState(0);
  const [lane, setLane] = useState<string>('d36');
  const [quantize, setQuantize] = useState<number>(1);
  const [velocity, setVelocity] = useState(DEFAULT_VELOCITY);
  const [noteSel, setNoteSel] = useState<{ lane: string; step: number } | null>(null);
  const velDrag = useRef<{ lane: string; step: number } | null>(null);
  const [chordSel, setChordSel] = useState(0);
  const chordRef = useRef(0);
  const chordsRef = useRef(chords); chordsRef.current = chords;
  const [playing, setPlaying] = useState(false);
  const [playAt, setPlayAt] = useState<{ section: SectionId; step: number } | null>(null);
  const player = useRef<CreationPlayer | null>(null);
  const draftRef = useRef(draft); draftRef.current = draft;
  const variants = useRef<Record<TrackId, number>>({ part1: -1, part2: -1, rhythm: -1 });
  const fileRef = useRef<HTMLInputElement>(null);
  const [clip, setClip] = useState<Cell | null>(null);
  const [writeOpen, setWriteOpen] = useState(false);
  const [slot, setSlot] = useState(1);
  const [confirm, setConfirm] = useState(false);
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

  const open = (track: TrackId, section: SectionId) => { setEdit({ track, section }); setBar(0); setNoteSel(null); };

  const stop = () => { player.current?.stop(); setPlaying(false); setPlayAt(null); };
  useEffect(() => () => { player.current?.stop(); }, []);
  // Tempo, section, document kind and the MIDI port are fixed for one playback: changing any of them ends it.
  useEffect(() => { if (playing) stop(); }, [closing, midi.active, draft.bpm, draft.meter, edit?.section, edit === null, kind]); // eslint-disable-line react-hooks/exhaustive-deps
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
  const play = () => {
    if (playing) { stop(); return; }
    if (!midi.active) { toast.error(t('请先连接 MIDI 输出'), { id: 'creation-play' }); return; }
    const sections = edit ? [edit.section] : PLAY_ORDER, looping = !!edit;
    const source = (): Segment[] => { const d = draftRef.current; return sections.map(section => { const steps = draftSteps(d, section);
      return { section, steps, events: tracks.flatMap(track => track !== 'rhythm' && d.partType[track] === 'key' ? [] : sectionEvents(track, d.cells[cellKey(track, section)], steps).map(ev => ({ track, ev }))) }; }).filter(seg => looping || seg.events.length); };
    if (!source().some(seg => seg.events.length)) { toast.info(t('没有可播放的内容'), { id: 'creation-play' }); return; }
    drumEngine.halt();
    // Free mode has drums only; every other mode also needs to know which chord the bass and parts follow.
    const withChord = musicMode !== 0;
    (player.current ??= new CreationPlayer()).start({
      source, loop: looping, bpm: draft.bpm, send: midi.send, context: () => ({ bass: withChord, chord: chordsRef.current[chordRef.current]?.midi ?? [], partType: draftRef.current.partType }), chordNote: withChord ? PREVIEW_CHORD.notes[chordSel] ?? null : null,
      onStep: (section, step) => setPlayAt({ section, step }), onEnd: () => { setPlaying(false); setPlayAt(null); },
    });
    setPlaying(true);
  };
  const generated = (source: string, material: boolean, track: TrackId) => {
    if (track !== 'rhythm' && !material) toast.info(t('该拍号暂无内置节奏型'), { id: 'creation-generate' });
    else toast.success(material ? `${t('已生成')} · ${source}` : t('已按参考算法生成'), { id: 'creation-generate' });
  };
  const generateCell = (track: TrackId, section: SectionId) => { const r = generateTrack(draft, track, [section], ++variants.current[track]); onDraft(r.draft); generated(r.source, r.material, track); };
  const generateAll = () => {
    let next = draft; const names: string[] = [];
    for (const track of tracks) { if (isKey(track)) continue; const r = generateTrack(next, track, SECTIONS.map(x => x.id), ++variants.current[track]); next = r.draft; if (r.source) names.push(r.source); }
    onDraft(next);
    toast.success(names.length ? `${t('已生成')} · ${names.join(' / ')}` : t('已按参考算法生成'), { id: 'creation-generate' });
  };
  const toneFields = (track: TrackId) => track === 'part1' ? <label className="crt-field"><span>{t('音色')}</span>
      <SettingSelect aria-label={t('声部 1 音色')} value={part1} disabled={!tones.length} onChange={e => tone({ part1: e.target.value || null })}>
        <option value="">{t(tones.length ? '未选择' : '暂无已保存音色')}</option>{tones.map(name => <option key={name} value={name}>{t(name)}</option>)}</SettingSelect></label>
    : track === 'part2' ? <>
      <label className="crt-field"><span>{t('拨弦音质')}</span><SettingSelect aria-label={t('声部 2 拨弦音质')} value={draft.tones.part2Pick} onChange={e => tone({ part2Pick: e.target.value })}>{PART2_TONES.map(o => <option key={o.code} value={o.code}>{`${t(o.name)} · ${o.code}`}</option>)}</SettingSelect></label>
      <label className="crt-field"><span>{t('扫弦音质')}</span><SettingSelect aria-label={t('声部 2 扫弦音质')} value={draft.tones.part2Strum} onChange={e => tone({ part2Strum: e.target.value })}><option value={EMPTY_TONE}>{t('空')}</option>{PART2_TONES.map(o => <option key={o.code} value={o.code}>{`${t(o.name)} · ${o.code}`}</option>)}</SettingSelect></label>
    </> : <>
      <label className="crt-field"><span>{t('鼓音质')}</span><SettingSelect aria-label={t('鼓音质')} value={draft.tones.drum} onChange={e => tone({ drum: e.target.value })}>{DRUM_TONES.map(o => <option key={o.code} value={o.code}>{`${t(o.name)} · ${o.code}`}</option>)}</SettingSelect></label>
      <label className="crt-field"><span>{t('贝斯音质')}</span><SettingSelect aria-label={t('贝斯音质')} value={draft.tones.bass} onChange={e => tone({ bass: e.target.value })}>{BASS_TONES.map(o => <option key={o.code} value={o.code}>{`${t(o.name)} · ${o.code}`}</option>)}</SettingSelect></label>
      {hasBassResend(kind) && <div className="crt-field crt-switch"><span>{t('补发贝斯音色')}</span><Toggle label={t('补发贝斯音色')} on={draft.bassResend} onChange={v => onDraft({ ...draft, bassResend: v })} /></div>}
    </>;

  const overview = <div className="crt-overview" data-tracks={tracks.length}>
    <div className="crt-matrix" style={{ ['--rows' as string]: tracks.length } as CSSProperties}>
      <div className="crt-corner">{t('段落总览')}<small>{t('点击段落展开小节编辑')}</small></div>
      {SECTIONS.map(s => <div key={s.id} className="crt-col-head"><b>{t(s.name)}</b>
        {s.loop ? <Seg label={`${t(s.name)} ${t('小节数')}`} items={[{ v: 4, t: '4' }, { v: 8, t: '8' }] as const} value={loopBarsOf(draft, s.id)} onChange={v => patch({ loopBars: { ...draft.loopBars, [s.id]: v as LoopBars } })} />
          : <small>{`${barsText(sectionBars(s.id, draft.meter))} ${t('小节')}`}</small>}
      </div>)}
      {tracks.map(track => <div key={track} className="crt-row" data-track={track}>
        <div className="crt-track">
          <div className="crt-track-title"><b>{t(track === 'rhythm' ? (kind === 'style' ? '轨道 3 · 鼓机 / 贝斯' : '鼓机 / 贝斯') : track === 'part1' ? '轨道 1 · 声部 1' : '轨道 2 · 声部 2')}</b>
            {track !== 'rhythm' && <Seg label={`${t(TRACK_NAMES[track])} ${t('类型')}`} items={[{ v: 'fret', t: 'FRET' }, { v: 'key', t: 'KEY' }] as const} value={draft.partType[track]} onChange={v => onDraft({ ...draft, partType: { ...draft.partType, [track]: v } })} />}</div>
          <div className="crt-track-tones">{toneFields(track)}</div>
          {track === 'part1' && <small className="crt-note">{t(tones.length ? '拨弦与扫弦共用同一音色' : '请先在效果器里保存音色预设')}</small>}
          {track === 'rhythm' && <small className="crt-note">{t('贝斯随当前和弦，无和弦时静音；鼓持续播放')}</small>}
        </div>
        {SECTIONS.map(s => { const total = draftSteps(draft, s.id), cell = draft.cells[cellKey(track, s.id)], hits = hitCount(cell), bars = density(cell, total); const peak = Math.max(1, ...bars);
          return <div key={s.id} className={cn('crt-cell', !hits && 'empty', isKey(track) && 'locked')}>
            <Button variant="ghost" type="button" className="crt-cell-open" disabled={isKey(track)} aria-label={`${t(TRACK_NAMES[track])} ${t(s.name)} ${t('编辑')}`} onClick={() => open(track, s.id)}>
              {isKey(track) ? <span className="crt-cell-empty">{t('KEY 开发中')}</span> : hits ? <span className="crt-preview" aria-hidden="true" style={{ ['--steps' as string]: total } as CSSProperties}>{bars.map((n, i) => <i key={i} className={cn(i % spb === 0 && 'bar')} style={{ height: `${n ? 18 + 82 * n / peak : 0}%` }} />)}</span> : <span className="crt-cell-empty">{t('空')}</span>}
            </Button>
            <div className="crt-cell-foot"><span>{isKey(track) ? '—' : `${hits} ${t('音符')}`}</span><Button variant="ghost" type="button" className="crt-mini" disabled={isKey(track)} aria-label={`${t('生成')} ${t(TRACK_NAMES[track])} ${t(s.name)}`} onClick={() => generateCell(track, s.id)}><Sparkles />{t('生成')}</Button></div>
          </div>; })}
      </div>)}
    </div>
  </div>;

  const editor = edit && (() => {
    const { track, section } = edit;
    const total = draftSteps(draft, section), barCount = Math.max(1, Math.ceil(total / spb)), current = Math.min(bar, barCount - 1);
    const from = current * spb, count = Math.min(spb, total - from);
    const cell = draft.cells[cellKey(track, section)] ?? {};
    const lanes = lanesFor(track);
    const active = lanes.find(l => l.id === lane) ?? lanes[0];
    const bass = cell[BASS_LANE.id] ?? [];
    const held = (step: number) => { for (let i = step - 1; i >= 0 && i > step - 64; i--) { const len = bass[i] ?? 0; if (len) return i + len > step; } return false; };
    const valueOf = (id: string, step: number) => !cell[id]?.[step] ? 0 : id === BASS_LANE.id ? cell[BASS_VEL_LANE]?.[step] || DEFAULT_VELOCITY : cell[id]?.[step] ?? 0;
    // The velocity strip shows one note per step: the selected note, else the selected row's note, else the loudest note stacked there.
    const laneAt = (step: number): string | null => {
      if (noteSel?.step === step && cell[noteSel.lane]?.[step]) return noteSel.lane;
      if (active && cell[active.id]?.[step]) return active.id;
      let best: string | null = null, top = 0;
      for (const l of lanes) { const v = valueOf(l.id, step); if (v > top) { top = v; best = l.id; } }
      return best;
    };
    const setVelocityAt = (e: ReactPointerEvent<HTMLDivElement>, target: { lane: string; step: number }) => {
      const r = e.currentTarget.getBoundingClientRect(), raw = Math.max(1, Math.min(127, Math.round(127 * (r.bottom - e.clientY) / r.height)));
      onDraft(target.lane === BASS_LANE.id ? setStep(draft, track, section, BASS_VEL_LANE, target.step, sustainVelocity(raw)) : setStep(draft, track, section, target.lane, target.step, raw));
    };
    const selBass = noteSel?.lane === BASS_LANE.id && cell[BASS_LANE.id]?.[noteSel.step] ? noteSel.step : null;
    const playStep = playAt?.section === section ? playAt.step : null;
    const generateBar = () => {
      const r = generateTrack(draft, track, [section], ++variants.current[track]);
      onDraft(pasteSteps(clearSteps(draft, track, section, from, count), track, section, from, copySteps(r.draft, track, section, from, count)));
      generated(r.source, r.material, track);
    };
    const exportTxt = () => {
      const url = URL.createObjectURL(new Blob([serializeRhythmTxt({ bpm: draft.bpm, meter: draft.meter, steps: total, cell })], { type: 'text/plain;charset=utf-8' }));
      const a = document.createElement('a');
      a.href = url; a.download = `RHY_${(draft.name.trim() || 'custom').replace(/[\\/:*?"<>|]+/g, '_')}_${draft.meter.join('')}_${draft.bpm}.txt`; a.click();
      URL.revokeObjectURL(url);
    };
    const importTxt = async (file: File) => {
      try {
        const doc = parseRhythmTxt(await file.text());
        if (!Object.keys(doc.cell).length) throw new Error('no notes');
        const fitted = fitBars(doc.cell, doc.steps, stepsPerBar(doc.meter), spb);
        onDraft(replaceCell(draft, track, section, fitted.cell));
        setBar(0);
        toast.success(`${t('已载入')} ${file.name}`, { id: 'creation-import' });
        if (doc.skipped) toast.info(`${doc.skipped} ${t('个未知技巧已跳过')}`, { id: 'creation-import-skip' });
        if (fitted.steps > total) toast.info(t('超出本段长度的部分已舍去'), { id: 'creation-import-trim' });
      } catch { toast.error(t('txt 解析失败，请检查格式'), { id: 'creation-import' }); }
    };
    return <div className="crt-editor">
      <div className="crt-edit-bar">
        <Button variant="ghost" type="button" className="crt-back" onClick={() => setEdit(null)}><ArrowLeft />{t('返回段落总览')}</Button>
        <div className="crt-tabs" role="tablist" aria-label={t('段落')}>{SECTIONS.map(s => <Button key={s.id} variant="ghost" type="button" role="tab" aria-selected={s.id === section} className={cn(s.id === section && 'on')} onClick={() => { setEdit({ track, section: s.id }); setBar(0); setNoteSel(null); }}>{t(s.name)}</Button>)}</div>
        {tracks.length > 1 && <div className="crt-tabs" role="tablist" aria-label={t('轨道')}>{tracks.map(id => <Button key={id} variant="ghost" type="button" role="tab" aria-selected={id === track} disabled={isKey(id)} className={cn(id === track && 'on')} onClick={() => open(id, section)}>{t(TRACK_NAMES[id])}</Button>)}</div>}
      </div>
      <div className="crt-bars" role="tablist" aria-label={t('小节')}>{Array.from({ length: barCount }, (_, i) => { const n = Math.min(spb, total - i * spb), d = density(cell, total).slice(i * spb, i * spb + n), peak = Math.max(1, ...d);
        return <Button key={i} variant="ghost" type="button" role="tab" aria-selected={i === current} aria-label={`${t('第')} ${i + 1} ${t('小节')}`} className={cn('crt-bar', i === current && 'on')} onClick={() => setBar(i)}><b>{n < spb ? '½' : i + 1}</b><span className="crt-preview" aria-hidden="true">{d.map((v, k) => <i key={k} style={{ height: `${v ? 18 + 82 * v / peak : 0}%` }} />)}</span></Button>; })}
        <span className="crt-bars-info">{`${meterText} · ${count} ${t('步')}`}</span>
      </div>
      <div className="crt-edit-main">
        <div className="crt-grid-wrap">
          {track === 'rhythm' ? <>
          <div className="crt-grid" style={{ ['--steps' as string]: count } as CSSProperties}>
            <div className="crt-lane crt-ruler"><span className="crt-lane-name" />{Array.from({ length: count }, (_, i) => <span key={i} className={cn('crt-tick', i % beat === 0 && 'beat', from + i === playStep && 'now')}>{i % beat === 0 ? i / beat + 1 : ''}</span>)}</div>
            {lanes.map(l => <div key={l.id} className={cn('crt-lane', `g-${l.group}`, l.id === active?.id && 'sel')}>
              <Button variant="ghost" type="button" className="crt-lane-name" title={t(l.name)} onClick={() => setLane(l.id)}>{t(l.short)}{l.note >= 0 && <small>{l.note}</small>}</Button>
              {Array.from({ length: count }, (_, i) => { const step = from + i, v = cell[l.id]?.[step] ?? 0, isBass = l.id === BASS_LANE.id, picked = noteSel?.lane === l.id && noteSel.step === step && v > 0;
                return <Button key={i} variant="ghost" type="button" aria-pressed={v > 0} aria-label={`${t(l.name)} ${t('第')} ${i + 1} ${t('步')}`} title={t(v > 0 ? '左键选中，右键删除' : '左键写入')}
                  className={cn('crt-step', i % beat === 0 && 'beat', v > 0 && 'on', picked && 'picked', step === playStep && 'now', isBass && !v && held(step) && 'held')} style={v > 0 && !isBass ? { ['--v' as string]: v / 127 } as CSSProperties : undefined}
                  onClick={() => { setLane(l.id); setNoteSel({ lane: l.id, step }); if (!v) onDraft(toggleStep(draft, track, section, l.id, step, isBass ? Math.min(quantize, total - step) : velocity, velocity)); }}
                  onContextMenu={e => { e.preventDefault(); if (!v) return; onDraft(toggleStep(draft, track, section, l.id, step, 0)); if (picked) setNoteSel(null); }}>{isBass && v > 0 ? degreeOf(cell[BASS_PITCH_LANE]?.[step] ?? 0) : ''}</Button>; })}
            </div>)}
          </div>
          <div className="crt-velocity" style={{ ['--steps' as string]: count } as CSSProperties}>
            <span className="crt-lane-name">{t('力度')}<small>{t('每步一个音符')}</small></span>
            {Array.from({ length: count }, (_, i) => { const step = from + i, id = laneAt(step), v = id ? valueOf(id, step) : 0, isBass = id === BASS_LANE.id;
              return <div key={i} className={cn('crt-vel', i % beat === 0 && 'beat', id && noteSel?.lane === id && noteSel.step === step && 'picked', id && id !== active?.id && 'other')} role="slider" aria-label={`${t('力度')} ${i + 1}`} aria-valuemin={isBass ? 49 : 1} aria-valuemax={isBass ? 110 : 127} aria-valuenow={v} tabIndex={-1}
                title={id ? t(lanes.find(l => l.id === id)?.name ?? '') : undefined}
                onPointerDown={e => { if (!id || e.button !== 0) return; const target = { lane: id, step }; velDrag.current = target; e.currentTarget.setPointerCapture(e.pointerId); setLane(id); setNoteSel(target); setVelocityAt(e, target); }}
                onPointerMove={e => { if (velDrag.current) setVelocityAt(e, velDrag.current); }} onPointerUp={() => { velDrag.current = null; }} onPointerCancel={() => { velDrag.current = null; }}>
                <i style={{ height: `${v / 127 * 100}%` }} />{v > 0 && <small>{v}</small>}</div>; })}
          </div>
          <p className="crt-note">{t('左键写入或选中音符，右键删除；选中后在力度条上拖动只改这一个音符。贝斯为 Sustain 力度层（49–110），以 C 为根音书写，演奏时随当前和弦换算')}</p>
          </> : <>
          <FretEditor cell={cell} total={total} spb={spb} beat={beat} bar={current} playStep={playStep} chords={chordStrings} chord={chordSel} onBar={setBar} onChord={tapChord}
            onStep={(step, value) => onDraft(setFretStep(draft, track, section, step, value))} onMute={step => onDraft(toggleFretMute(draft, track, section, step))} />
          <p className="crt-note">{t('左键点空格选择技巧，点已有格子为选中并可上下拖动调力度（琶音整体按比例），右键更换或调琶音。快捷键：1–6 拨对应弦，D/U 下扫/上扫，M 拍弦，Shift 为制音/掌静，Shift+数字切换琶音的弦，Delete 清除，←→ 移动。')}</p>
          <p className="crt-note">{`${t('拨片噪音（18）随每次下扫、上扫自动添加，力度为该扫弦的 80%；格子下方的细条为闷音（note 10）。力度范围')} ${FRET_VEL.min}–${FRET_VEL.max}`}</p>
          </>}
        </div>
        <aside className="crt-side">
          <div className="crt-side-title">{`${t(TRACK_NAMES[track])} · ${t(SECTIONS.find(s => s.id === section)?.name ?? '')}`}</div>
          <Button variant="ghost" type="button" className="crt-act primary" onClick={generateBar}><Sparkles />{t('生成本小节')}</Button>
          <Button variant="ghost" type="button" className="crt-act" title={t('随机微调本小节力度，不增减音符')} disabled={!hitCount(cell)} onClick={() => onDraft(varyVelocities(draft, track, section, from, count))}><SlidersHorizontal />{t('微调')}</Button>
          <Button variant="ghost" type="button" className="crt-act" onClick={() => { setClip(copySteps(draft, track, section, from, count)); toast.success(t('已复制本小节'), { id: 'creation-copy' }); }}><Copy />{t('复制本小节')}</Button>
          <Button variant="ghost" type="button" className="crt-act" disabled={!clip} onClick={() => { if (clip) onDraft(pasteSteps(clearSteps(draft, track, section, from, count), track, section, from, clip)); }}><ClipboardPaste />{t('粘贴到本小节')}</Button>
          <Button variant="ghost" type="button" className="crt-act" onClick={() => onDraft(clearSteps(draft, track, section, from, count))}><Eraser />{t('清空本小节')}</Button>
          <Button variant="ghost" type="button" className="crt-act" onClick={() => onDraft(clearSteps(draft, track, section))}><Trash2 />{t('清空整段')}</Button>
          {track !== 'rhythm' && <>
            <input ref={fileRef} type="file" accept=".txt,text/plain" className="hidden" onChange={e => { const f = e.target.files?.[0]; if (f) void importTxt(f); e.target.value = ''; }} />
            <Button variant="ghost" type="button" className="crt-act" onClick={() => fileRef.current?.click()}><Upload />{t('导入 txt')}</Button>
            <Button variant="ghost" type="button" className="crt-act" disabled={!hitCount(cell)} onClick={exportTxt}><Download />{t('导出 txt')}</Button>
          </>}
          {track === 'rhythm' && <>
            <label className="crt-field"><span>{t('默认力度')}</span><input className="crt-bpm" type="number" aria-label={t('默认力度')} min={1} max={127} value={velocity} onChange={e => setVelocity(Math.max(1, Math.min(127, Math.round(Number(e.target.value)) || 1)))} /></label>
            <label className="crt-field"><span>{t('贝斯音长')}</span><Seg label={t('贝斯音长')} items={QUANTIZE} value={quantize} onChange={setQuantize} /></label>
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
    <div className="pdl-window-head crt-head">
      <span className="fx-window-title">{t('创作')}
        {musicMode === null ? <Seg label={t('创作类型')} items={[{ v: 'drum', t: t('鼓机') }, { v: 'style', t: t('风格包') }] as const} value={offlineKind} onChange={setOfflineKind} />
          : <small className="crt-badge">{`${t(MODE_NAMES[musicMode] ?? '自由')} · ${target}`}</small>}</span>
      <div className="crt-meta">
        <input className="crt-name" aria-label={t('名称')} placeholder={t('未命名')} maxLength={24} value={draft.name} onChange={e => onDraft({ ...draft, name: e.target.value })} />
        <label className="crt-field"><span>{t('风格')}</span><SettingSelect aria-label={t('风格')} value={draft.style} onChange={e => onDraft({ ...draft, style: Number(e.target.value) })}>{VINYL_STYLES.map((name, i) => <option key={name} value={i}>{t(name)}</option>)}</SettingSelect></label>
        <label className="crt-field"><span>{t('拍号')}</span><SettingSelect aria-label={t('拍号')} value={meterText} onChange={e => { const m = METERS.find(x => `${x[0]}/${x[1]}` === e.target.value); if (m) { patch({ meter: m as Meter }); setBar(0); } }}>{METERS.map(m => <option key={m.join('/')} value={m.join('/')}>{m.join('/')}</option>)}</SettingSelect></label>
        <label className="crt-field"><span>BPM</span><input className="crt-bpm" type="number" aria-label="BPM" min={BPM_MIN} max={BPM_MAX} value={draft.bpm} onChange={e => onDraft({ ...draft, bpm: Math.max(BPM_MIN, Math.min(BPM_MAX, Math.round(Number(e.target.value)) || BPM_MIN)) })} /></label>
      </div>
      <button type="button" className="fx-window-close fx-collapse" aria-label={t('收回创作')} onClick={onClose}><Minimize2 />{t('收回')}</button>
    </div>
    <div className="crt-body">{editor ?? overview}</div>
    <div className="crt-foot">
      <Button variant="ghost" type="button" className="crt-act primary" onClick={generateAll}><Sparkles />{t('整体生成')}</Button>
      <Button variant="ghost" type="button" className={cn('crt-act', playing && 'primary')} aria-pressed={playing} onClick={play}>{playing ? <Square /> : <Play />}{t(playing ? '停止' : '播放')}<small>{t(edit ? '循环本段' : '全曲一遍')}</small></Button>
      <Button variant="ghost" type="button" className="crt-act" onClick={later}><Zap />{t('整体试弹')}<small>{t('临时槽位')}</small></Button>
      <span className="crt-foot-gap" />
      <Button variant="ghost" type="button" className="crt-act" onClick={later}><Save />{t('保存为本地碟片')}</Button>
      <Button variant="ghost" type="button" className="crt-act" aria-expanded={writeOpen} onClick={() => { setWriteOpen(v => !v); setConfirm(false); }}><HardDriveDownload />{t('写入硬件')}</Button>
    </div>
    {writeOpen && <div className="crt-write" role="dialog" aria-label={t('写入硬件')}>
      <div className="float-card-head"><span>{`${t('写入硬件')} · ${target}${t('槽位')}`}</span><Button variant="ghost" className="float-close" aria-label={t('关闭写入硬件')} onClick={() => setWriteOpen(false)}>×</Button></div>
      <div className="crt-slots" role="radiogroup" aria-label={t('槽位')}>{Array.from({ length: HARDWARE_SLOTS }, (_, i) => <Button key={i} variant="ghost" type="button" role="radio" aria-checked={slot === i + 1} className={cn('pick-tile', slot === i + 1 && 'on')} onClick={() => { setSlot(i + 1); setConfirm(false); }}>{i + 1}</Button>)}</div>
      <p className="crt-note">{confirm ? `${t('槽位')} ${slot} ${t('原有内容将被覆盖，确认写入？')}` : t('写入后保存在琴里，演出时无需电脑')}</p>
      <div className="crt-write-foot"><Button variant="ghost" type="button" className="crt-act" onClick={() => setWriteOpen(false)}>{t('取消')}</Button>
        {confirm ? <Button variant="ghost" type="button" className="crt-act primary" onClick={() => { later(); setConfirm(false); }}><Check />{t('确认写入')}</Button>
          : <Button variant="ghost" type="button" className="crt-act primary" onClick={() => setConfirm(true)}><HardDriveDownload />{`${t('写入槽位')} ${slot}`}</Button>}</div>
    </div>}
  </div>;
}
