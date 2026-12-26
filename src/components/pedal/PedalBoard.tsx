import { useLanguage } from '@/components/LanguageProvider';
import { SettingSelect } from "@/components/ui/setting-select";
import { TemplateBar } from '@/components/home/TemplateBar';
import { defaultPedalConfig, validatePedalConfig } from '@/lib/pedal';
import { Lock, LockOpen, Maximize2, Minimize2 } from 'lucide-react';
import { useLayoutEffect, useRef, useState, useSyncExternalStore } from 'react';
import footImg from '@/assets/hw/foot.webp';
import { Button } from '@/components/ui/button';
import { drumEngine } from '@/lib/drumEngine';
import { cn } from '@/lib/utils';
import {
  ACTION_LABELS, DRUM_SUBS, CONTROL_IDS, CONTROL_NAMES, PEDAL_ACTIONS, PLAY_MODES, SWITCH_ACTIONS, SWITCH_IDS, TIMBRE_SLOT_MAX, TIMBRE_SLOT_MIN,
  actionColor, actionShort, sameAction, actionsText, isLocked, leadAction, type Action, type ActionType, type ControlId, type InputMap, type PedalConfig,
} from '@/lib/pedal';

export type LedState = 'off' | 'on' | 'flash';
type BoardProps = { config: PedalConfig; leds: Record<ControlId, LedState>; exp: number; selected?: ControlId | null; onPress: (id: ControlId) => void; onExp: (v: number) => void; bpm?: number | null; readouts?: Partial<Record<ControlId,string>> };

/** Readout text that ping-pongs left/right only when it is wider than the window. */
function Marquee({ text }: { text: string }) {
  const { t } = useLanguage();
  const shown = t(text);
  const box = useRef<HTMLSpanElement>(null), inner = useRef<HTMLSpanElement>(null);
  const [shift, setShift] = useState(0);
  useLayoutEffect(() => {
    const b = box.current, t = inner.current;
    if (!b || !t) return;
    const measure = () => setShift(Math.max(0, Math.ceil(t.scrollWidth - b.clientWidth)));
    measure();
    const ro = new ResizeObserver(measure); ro.observe(b);
    return () => ro.disconnect();
  }, [shown]);
  return <span data-language-value="" ref={box} className="pdl-display-fn"><span ref={inner} className={cn('pdl-marquee', shift > 0 && 'run')}
    style={{ '--shift': `-${shift}px`, '--dur': `${Math.max(3, shift / 12 + 2)}s` } as React.CSSProperties}>{shown}</span></span>;
}

/** One footswitch: readout window above the real hex-nut foot, with an LED halo. */
function Foot({ id, label, color, led, selected, beat, phaseOrigin, tempoLocked, onPress }: { id: ControlId; label: string; color: string; led: LedState; selected: boolean; beat?: number | null; phaseOrigin: number; tempoLocked: boolean; onPress: () => void }) {
  const { t } = useLanguage();
  const unit = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    for (const animation of unit.current?.getAnimations({ subtree: true }) ?? []) {
      if (animation instanceof CSSAnimation && animation.animationName === 'pdl-beat') animation.startTime = phaseOrigin;
    }
  }, [beat, phaseOrigin, led]);
  return <div ref={unit} className={cn('pdl-unit', selected && 'sel', beat && 'beat')} style={{ '--led': color, ...(beat ? { '--beat': `${60000 / beat}ms` } : {}) } as React.CSSProperties}>
    <div className="pdl-display"><span className="pdl-display-id">{id}</span><Marquee text={label} /></div>
    {isLocked(id) && <Button variant="ghost" size="icon" className="pdl-tempo-lock" aria-label={t(tempoLocked ? '解锁速度' : '锁定速度')} title={t(tempoLocked ? '解锁速度' : '锁定速度')} aria-pressed={tempoLocked} onClick={() => drumEngine.setTempoLocked(!tempoLocked)}>{tempoLocked ? <Lock /> : <LockOpen />}</Button>}
    <button type="button" className={cn('pdl-foot', `led-${led}`)} data-language-value="" aria-label={t(`${CONTROL_NAMES[id]}：${label}`)} onClick={onPress}>
      <span className="pdl-led" /><span className="pdl-led-core" />
      <img src={footImg} alt="" draggable={false} decoding="sync" />
    </button>
  </div>;
}

function Exp({ value, label, color, onChange }: { value: number; label: string; color: string; onChange: (v: number) => void }) {
  const { t } = useLanguage();
  return <div className="pdl-exp" style={{ '--led': color } as React.CSSProperties}>
    <div className="pdl-display"><span className="pdl-display-id">EXP</span><span data-language-value="" className="pdl-display-fn">{t(label)}</span></div>
    <div className="pdl-exp-body">
      <input type="range" min={0} max={127} value={value} aria-label="表情踏板" onChange={e => onChange(Number(e.target.value))} />
      <div className="pdl-exp-plate" style={{ transform: `perspective(300px) rotateX(${(value / 127) * 22}deg)` }} />
      <span className="pdl-exp-value">{value}</span>
    </div>
  </div>;
}

export function PedalRig({ config, leds, exp, selected, onPress, onExp, bpm, readouts }: BoardProps) {
  const clock = useSyncExternalStore(drumEngine.subscribe, drumEngine.getSnapshot, drumEngine.getSnapshot);
  const first = (id: ControlId) => leadAction(config.actions[id]);
  return <div className="pdl-rig">
    <div className="pdl-grid">{SWITCH_IDS.map(id => <Foot key={id} id={id} label={readouts?.[id] ?? actionsText(config.actions[id], bpm)} color={actionColor(first(id).type)} led={leds[id]} selected={selected === id} phaseOrigin={clock.phaseOrigin} tempoLocked={clock.tempoLocked} beat={isLocked(id) || (first(id).type === 'drumToggle' && leds[id] === 'on') ? clock.tempo : null} onPress={() => onPress(id)} />)}</div>
    <Exp value={exp} label={readouts?.['EXP'] ?? actionShort(first('EXP'))} color={actionColor(first('EXP').type)} onChange={onExp} />
  </div>;
}

/** Home preview: press to use; editing happens only in the expanded window. */
export function PedalPreview(props: BoardProps & { style: React.CSSProperties; canOpen: boolean; onOpen: () => void }) {
  return <div className="fx-preview pdl-preview" data-expand-from style={props.style}>
    <div className="fx-preview-head"><span>控制</span><Button variant="ghost" className="fx-open" disabled={!props.canOpen} title={props.canOpen ? undefined : '请先连接串口'} onClick={props.onOpen}><Maximize2 />展开</Button></div>
    <PedalRig {...props} selected={null} />
  </div>;
}

const inputLabel = (m: InputMap) => `${m.type === 'cc' ? 'CC' : 'Note'} ${m.number}`;

export function PedalWindow({ bpm, config, onConfig, leds, exp, onPress, onExp, selected, onSelect, learning, onLearn, midiActive, onClose, closing, readouts }: BoardProps & {
  closing?: boolean; onConfig: (c: PedalConfig) => void; onSelect: (id: ControlId) => void; learning: ControlId | null; onLearn: (id: ControlId | null) => void; midiActive: boolean; onClose: () => void;
}) {
  const { t } = useLanguage();
  const useLanguageLabel = t;
  const sel = selected ?? 'A';
  const setInput = (id: ControlId, patch: Partial<InputMap>) => onConfig({ ...config, inputs: { ...config.inputs, [id]: { ...config.inputs[id], ...patch } } });
  const setAction = (i: number, a: Action) => {
    const list = [a];
    onConfig({ ...config, actions: { ...config.actions, [sel]: list } });
  };
  const choices = sel === 'EXP' ? PEDAL_ACTIONS : SWITCH_ACTIONS;
  return <div className={cn('fx-window pdl-window', closing && 'closing')} role="dialog" aria-label="控制">
    <div className="pdl-window-head"><span className="fx-window-title">控制</span>
      <TemplateBar storageKey="aeroband.pedal.templates.v1" label="控制模板" value={config} defaults={defaultPedalConfig} validate={validatePedalConfig} onLoad={onConfig} />
      <button type="button" className="fx-window-close fx-collapse" aria-label="收回控制" onClick={onClose}><Minimize2 />收回</button></div>
    <div className="pdl-window-body">
      <section className="pdl-card">
        <div className="pdl-card-title">MIDI 输入映射<small>请在控件列表中选择控件</small></div>
        <table className="pdl-table"><thead><tr><th>部件</th><th>类型</th><th>通道</th><th>编号</th><th>触发</th><th /></tr></thead>
          <tbody>{CONTROL_IDS.map(id => { const m = config.inputs[id]; return <tr key={id} className={cn(sel === id && 'sel')} onClick={() => onSelect(id)}>
            <td>{CONTROL_NAMES[id]}</td>
            <td><SettingSelect aria-label={`${CONTROL_NAMES[id]} 类型`} value={m.type} onChange={e => setInput(id, { type: e.target.value as InputMap['type'] })}><option value="cc">CC</option><option value="note">Note</option></SettingSelect></td>
            <td><SettingSelect aria-label={`${CONTROL_NAMES[id]} 通道`} value={m.channel} onChange={e => setInput(id, { channel: Number(e.target.value) })}><option value={0}>全部</option>{Array.from({ length: 16 }, (_, i) => <option key={i} value={i + 1}>{i + 1}</option>)}</SettingSelect></td>
            <td><input aria-label={`${CONTROL_NAMES[id]} 编号`} type="number" min={0} max={127} value={m.number} onChange={e => setInput(id, { number: Math.max(0, Math.min(127, Number(e.target.value) || 0)) })} /></td>
            <td>{id === 'EXP' ? <span className="pdl-muted">连续</span> : <SettingSelect aria-label={`${CONTROL_NAMES[id]} 触发`} value={m.release ? 1 : 0} onChange={e => setInput(id, { release: e.target.value === '1' })}><option value={1}>值 0</option><option value={0}>值 &gt; 0</option></SettingSelect>}</td>
            <td><button type="button" className={cn('pdl-learn', learning === id && 'on')} title={inputLabel(m)} onClick={e => { e.stopPropagation(); onLearn(learning === id ? null : id); }}>{learning === id ? '等待…' : '学习'}</button></td>
          </tr>; })}</tbody></table>
      </section>
      <section className="pdl-card">
        <div className="pdl-card-title">功能分配 · {CONTROL_NAMES[sel]}</div>
        {isLocked(sel) ? <div className="pdl-locked"><Lock size={14} /><span>踩钉 F 固定为 BPM 测速，不可自定义。连续踩踏即测速{bpm ? `，当前 ${bpm} BPM` : ''}。</span></div> : config.actions[sel].slice(0,1).map((a, i) => <div key={i} className="pdl-action">
          <span className="pdl-action-no">{i + 1}</span>
          <SettingSelect aria-label={`动作 ${i + 1}`} value={a.type} onChange={e => { const t = e.target.value as ActionType; const others = config.actions[sel].filter((_, j) => j !== i); const free = (from: number, to: number) => { for (let n = from; n <= to; n++) if (!others.some(o => sameAction(o, { type: t, number: n }))) return n; return from; }; setAction(i, t === 'fxBypass' ? { type: t, number: free(0, 4) } : t === 'timbreSlot' ? { type: t, number: free(TIMBRE_SLOT_MIN, TIMBRE_SLOT_MAX) } : t === 'drumToggle' ? { type: t, number: 0 } : { type: t }); }}>
            {choices.map(t => { const others = config.actions[sel].filter((_, j) => j !== i); const taken = t !== 'fxBypass' && t !== 'timbreSlot' && others.some(o => sameAction(o, { type: t })); return <option key={t} value={t} disabled={taken}>{useLanguageLabel(ACTION_LABELS[t])}{taken ? '（已使用）' : ''}</option>; })}</SettingSelect>
          {a.type === 'fxBypass' && <SettingSelect aria-label="效果器槽位" value={a.number ?? 0} onChange={e => setAction(i, { ...a, number: Number(e.target.value) })}>{[0, 1, 2, 3, 4].map(s => { const taken = config.actions[sel].some((o, j) => j !== i && sameAction(o, { type: 'fxBypass', number: s })); return <option key={s} value={s} disabled={taken}>Slot {s}{taken ? '（已使用）' : ''}</option>; })}</SettingSelect>}
          {a.type === 'timbreSlot' && <SettingSelect aria-label="音色槽位" value={a.number ?? 1} onChange={e => setAction(i, { ...a, number: Number(e.target.value) })}>{Array.from({ length: TIMBRE_SLOT_MAX }, (_, s) => { const taken = config.actions[sel].some((o, j) => j !== i && sameAction(o, { type: 'timbreSlot', number: s + 1 })); return <option key={s} value={s + 1} disabled={taken}>槽位 {s + 1}{taken ? '（已使用）' : ''}</option>; })}</SettingSelect>}
          {a.type === 'drumToggle' && <SettingSelect aria-label={t("伴奏段落")} value={a.number ?? 0} onChange={e => setAction(i, { type: 'drumToggle', number: Number(e.target.value) })}>{DRUM_SUBS.map((n, k) => <option key={n} value={k}>{t(n)}</option>)}</SettingSelect>}
          {a.type === 'playMode' && <span className="pdl-muted">{PLAY_MODES.join(' → ')}</span>}
        </div>)}
      </section>
    </div>
    <div className="pdl-window-rig"><PedalRig readouts={readouts} bpm={bpm} config={config} leds={leds} exp={exp} selected={sel} onPress={onPress} onExp={onExp} /></div>
  </div>;
}
