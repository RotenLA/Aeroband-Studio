import { useEffect, useRef, useState, type CSSProperties, type PointerEvent as ReactPointerEvent } from 'react';
import { ArrowLeft, Check, ClipboardPaste, Copy, Download, Eraser, HardDriveDownload, Minimize2, Play, Save, SlidersHorizontal, Sparkles, Trash2, Upload, Zap } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { SettingSelect } from '@/components/ui/setting-select';
import { useLanguage } from '@/components/LanguageProvider';
import { Seg, Toggle } from '@/components/home/Controls';
import { loadPresets, seedTonePresets } from '@/components/PresetBar';
import { VINYL_STYLES } from '@/lib/vinyl';
import { cn } from '@/lib/utils';
import {
  BASS_LANE, BASS_TONES, BASS_VEL_LANE, BPM_MAX, BPM_MIN, DEFAULT_VELOCITY, DRUM_TONES, FRET_VELOCITY, EMPTY_TONE, HARDWARE_SLOTS, METERS, PART2_TONES, SECTIONS, TRACK_NAMES,
  cellKey, clearSteps, copySteps, density, draftSteps, fitDraft, hasBassResend, hitCount, kindForMode, lanesFor, part1Tones, pasteSteps, sectionBars, loopBarsOf,
  replaceCell, setStep, stepsPerBar, stepsPerBeat, sustainVelocity, toggleStep, tracksFor,
  type Cell, type CreationKind, type Draft, type LoopBars, type Meter, type SectionId, type TrackId,
} from '@/lib/creation';
import { fitBars, parseRhythmTxt, pickNoiseRow, serializeRhythmTxt } from '@/lib/creationRhythm';

const MODE_NAMES = ['自由', '进阶', '新手'] as const;
const QUANTIZE = [{ v: 1, t: '1/16' }, { v: 2, t: '1/8' }, { v: 4, t: '1/4' }] as const;
const barsText = (bars: number) => bars === 0.5 ? '½' : String(bars);

type Props = { closing?: boolean; musicMode: number | null; draft: Draft; onDraft: (next: Draft) => void; onClose: () => void };

/** The creation window: section overview and bar editor. Generation, audition and writing are not wired yet. */
export function CreationWindow({ closing, musicMode, draft, onDraft, onClose }: Props) {
  const { t } = useLanguage();
  const [offlineKind, setOfflineKind] = useState<CreationKind>('drum');
  const kind = musicMode === null ? offlineKind : kindForMode(musicMode);
  const tracks = tracksFor(kind);
  const [edit, setEdit] = useState<{ track: TrackId; section: SectionId } | null>(null);
  const [bar, setBar] = useState(0);
  const [lane, setLane] = useState<string>('d36');
  const [quantize, setQuantize] = useState<number>(1);
  const [velocity, setVelocity] = useState(DEFAULT_VELOCITY);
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

  const open = (track: TrackId, section: SectionId) => { setEdit({ track, section }); setBar(0); setLane(track === 'rhythm' ? 'd36' : 'f0'); if ((track === 'rhythm') !== (edit?.track === 'rhythm') || !edit) setVelocity(track === 'rhythm' ? DEFAULT_VELOCITY : FRET_VELOCITY); };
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
            <div className="crt-cell-foot"><span>{isKey(track) ? '—' : `${hits} ${t('音符')}`}</span><Button variant="ghost" type="button" className="crt-mini" disabled={isKey(track)} aria-label={`${t('生成')} ${t(TRACK_NAMES[track])} ${t(s.name)}`} onClick={later}><Sparkles />{t('生成')}</Button></div>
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
    const isBassLane = active?.id === BASS_LANE.id;
    const velocityAt = (step: number) => !active || !cell[active.id]?.[step] ? 0 : isBassLane ? cell[BASS_VEL_LANE]?.[step] || DEFAULT_VELOCITY : cell[active.id]?.[step] ?? 0;
    const dragVelocity = (e: ReactPointerEvent<HTMLDivElement>, step: number) => {
      if (!active || !(cell[active.id]?.[step])) return;
      const r = e.currentTarget.getBoundingClientRect(), raw = Math.max(1, Math.min(127, Math.round(127 * (r.bottom - e.clientY) / r.height)));
      onDraft(isBassLane ? setStep(draft, track, section, BASS_VEL_LANE, step, sustainVelocity(raw)) : setStep(draft, track, section, active.id, step, raw));
    };
    const noise = track === 'rhythm' ? [] : pickNoiseRow(cell, total);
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
        <div className="crt-tabs" role="tablist" aria-label={t('段落')}>{SECTIONS.map(s => <Button key={s.id} variant="ghost" type="button" role="tab" aria-selected={s.id === section} className={cn(s.id === section && 'on')} onClick={() => { setEdit({ track, section: s.id }); setBar(0); }}>{t(s.name)}</Button>)}</div>
        {tracks.length > 1 && <div className="crt-tabs" role="tablist" aria-label={t('轨道')}>{tracks.map(id => <Button key={id} variant="ghost" type="button" role="tab" aria-selected={id === track} disabled={isKey(id)} className={cn(id === track && 'on')} onClick={() => open(id, section)}>{t(TRACK_NAMES[id])}</Button>)}</div>}
      </div>
      <div className="crt-bars" role="tablist" aria-label={t('小节')}>{Array.from({ length: barCount }, (_, i) => { const n = Math.min(spb, total - i * spb), d = density(cell, total).slice(i * spb, i * spb + n), peak = Math.max(1, ...d);
        return <Button key={i} variant="ghost" type="button" role="tab" aria-selected={i === current} aria-label={`${t('第')} ${i + 1} ${t('小节')}`} className={cn('crt-bar', i === current && 'on')} onClick={() => setBar(i)}><b>{n < spb ? '½' : i + 1}</b><span className="crt-preview" aria-hidden="true">{d.map((v, k) => <i key={k} style={{ height: `${v ? 18 + 82 * v / peak : 0}%` }} />)}</span></Button>; })}
        <span className="crt-bars-info">{`${meterText} · ${count} ${t('步')}`}</span>
      </div>
      <div className="crt-edit-main">
        <div className="crt-grid-wrap">
          <div className="crt-grid" style={{ ['--steps' as string]: count } as CSSProperties}>
            <div className="crt-lane crt-ruler"><span className="crt-lane-name" />{Array.from({ length: count }, (_, i) => <span key={i} className={cn('crt-tick', i % beat === 0 && 'beat')}>{i % beat === 0 ? i / beat + 1 : ''}</span>)}</div>
            {lanes.map(l => <div key={l.id} className={cn('crt-lane', `g-${l.group}`, l.id === active?.id && 'sel')}>
              <Button variant="ghost" type="button" className="crt-lane-name" title={t(l.name)} onClick={() => setLane(l.id)}>{t(l.short)}{l.note >= 0 && <small>{l.note}</small>}</Button>
              {Array.from({ length: count }, (_, i) => { const step = from + i, v = cell[l.id]?.[step] ?? 0, isBass = l.id === BASS_LANE.id;
                return <Button key={i} variant="ghost" type="button" aria-pressed={v > 0} aria-label={`${t(l.name)} ${t('第')} ${i + 1} ${t('步')}`} className={cn('crt-step', i % beat === 0 && 'beat', v > 0 && 'on', isBass && !v && held(step) && 'held')} style={v > 0 && !isBass ? { ['--v' as string]: v / 127 } as CSSProperties : undefined}
                  onClick={() => { setLane(l.id); onDraft(toggleStep(draft, track, section, l.id, step, isBass ? Math.min(quantize, total - step) : velocity, velocity)); }}>{isBass && v > 0 ? 'R' : ''}</Button>; })}
            </div>)}
            {track !== 'rhythm' && <div className="crt-lane crt-locked" aria-label={t('拨片噪音')}>
              <span className="crt-lane-name" title={t('随每次下扫、上扫自动添加')}>{t('拨片')}<small>18</small></span>
              {Array.from({ length: count }, (_, i) => { const v = noise[from + i] ?? 0; return <span key={i} className={cn('crt-step', i % beat === 0 && 'beat', v > 0 && 'on')} style={v > 0 ? { ['--v' as string]: v / 127 } as CSSProperties : undefined}>{v > 0 ? v : ''}</span>; })}
            </div>}
          </div>
          <div className="crt-velocity" style={{ ['--steps' as string]: count } as CSSProperties}>
            <span className="crt-lane-name">{t('力度')}<small>{active ? t(active.short) : ''}</small></span>
            {Array.from({ length: count }, (_, i) => { const step = from + i, v = velocityAt(step);
              return <div key={i} className={cn('crt-vel', i % beat === 0 && 'beat')} role="slider" aria-label={`${t('力度')} ${i + 1}`} aria-valuemin={isBassLane ? 49 : 1} aria-valuemax={isBassLane ? 110 : 127} aria-valuenow={v} tabIndex={-1} onPointerDown={e => dragVelocity(e, step)}><i style={{ height: `${v / 127 * 100}%` }} />{v > 0 && <small>{v}</small>}</div>; })}
          </div>
          {track === 'rhythm' && <p className="crt-note">{t('贝斯为 Sustain 力度层（49–110），音高随当前和弦换算；R 表示根音，长度按量化设定')}</p>}
          {track !== 'rhythm' && <p className="crt-note">{t('拨片噪音（18）随每次下扫、上扫自动添加，力度为该扫弦的 80% 再减 5，不能单独编辑')}</p>}
        </div>
        <aside className="crt-side">
          <div className="crt-side-title">{`${t(TRACK_NAMES[track])} · ${t(SECTIONS.find(s => s.id === section)?.name ?? '')}`}</div>
          <Button variant="ghost" type="button" className="crt-act primary" onClick={later}><Sparkles />{t('生成本小节')}</Button>
          <Button variant="ghost" type="button" className="crt-act" onClick={later}><SlidersHorizontal />{t('微调')}</Button>
          <Button variant="ghost" type="button" className="crt-act" onClick={() => { setClip(copySteps(draft, track, section, from, count)); toast.success(t('已复制本小节'), { id: 'creation-copy' }); }}><Copy />{t('复制本小节')}</Button>
          <Button variant="ghost" type="button" className="crt-act" disabled={!clip} onClick={() => { if (clip) onDraft(pasteSteps(draft, track, section, from, clip)); }}><ClipboardPaste />{t('粘贴到本小节')}</Button>
          <Button variant="ghost" type="button" className="crt-act" onClick={() => onDraft(clearSteps(draft, track, section, from, count))}><Eraser />{t('清空本小节')}</Button>
          <Button variant="ghost" type="button" className="crt-act" onClick={() => onDraft(clearSteps(draft, track, section))}><Trash2 />{t('清空整段')}</Button>
          {track !== 'rhythm' && <>
            <input ref={fileRef} type="file" accept=".txt,text/plain" className="hidden" onChange={e => { const f = e.target.files?.[0]; if (f) void importTxt(f); e.target.value = ''; }} />
            <Button variant="ghost" type="button" className="crt-act" onClick={() => fileRef.current?.click()}><Upload />{t('导入 txt')}</Button>
            <Button variant="ghost" type="button" className="crt-act" disabled={!hitCount(cell)} onClick={exportTxt}><Download />{t('导出 txt')}</Button>
          </>}
          <label className="crt-field"><span>{t('默认力度')}</span><input className="crt-bpm" type="number" aria-label={t('默认力度')} min={1} max={127} value={velocity} onChange={e => setVelocity(Math.max(1, Math.min(127, Math.round(Number(e.target.value)) || 1)))} /></label>
          <label className="crt-field"><span>{t('量化')}</span><Seg label={t('量化')} items={QUANTIZE} value={quantize} onChange={setQuantize} /></label>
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
      <Button variant="ghost" type="button" className="crt-act primary" onClick={later}><Sparkles />{t('整体生成')}</Button>
      <Button variant="ghost" type="button" className="crt-act" onClick={later}><Play />{t('播放')}</Button>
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
