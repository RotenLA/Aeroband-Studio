import { SettingSelect } from "@/components/ui/setting-select";
import { useEffect, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { Plug, Terminal, Usb, Cable, RefreshCw, Cpu, AudioLines } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import { useLanguage } from '@/components/LanguageProvider';
export type MidiInState = { supported: boolean; ports: { id: string; name: string }[]; active: string | null; selected: string; onSelect: (id:string) => void; onScan: () => void; onOpen: (id: string) => void; onClose: () => void };
export type SerialState = { ports: { id: string; name: string }[]; value: string; onChange: (id: string) => void; onScan: () => void; native: boolean };
interface Props { serial: SerialState; supported:boolean; connected:boolean; onConnect:(baud:number, portId?:string)=>void; onDisconnect:()=>void; logsOpen:boolean; onLogs:()=>void; midi: MidiInState; midiOut: MidiInState; onFirmware:()=>void; onDream:()=>void; children?:ReactNode }
// USB CDC ignores the baud rate, so it is fixed and not shown.
const BAUD = 921600;
// Header: wordmark left; log and connect buttons right. Connect opens an anchored card for USB serial and MIDI IN.
export function ConnectionBar({serial,supported,connected,onConnect,onDisconnect,logsOpen,onLogs,midi,midiOut,onFirmware,onDream,children}:Props) {
  const { language, setLanguage, t } = useLanguage();
  const [pos, setPos] = useState<{ top: number; right: number } | null>(null);
  const toggle = (e: React.MouseEvent<HTMLButtonElement>) => {
    if (pos) { setPos(null); return; }
    const r = e.currentTarget.getBoundingClientRect();
    setPos({ top: r.bottom + 8, right: window.innerWidth - r.right });
    if (midi.supported) midi.onScan();
    if (midiOut.supported) midiOut.onScan();
    if (supported) serial.onScan();
  };
  // Clicking anywhere outside the card (and its button) closes it.
  useEffect(() => {
    if (!pos) return;
    const down = (e: PointerEvent) => { const t = e.target instanceof Element ? e.target : null; if (t && !t.closest('.conn-card, .connect-btn, [data-setting-menu]')) setPos(null); };
    document.addEventListener('pointerdown', down, true);
    return () => document.removeEventListener('pointerdown', down, true);
  }, [pos]);
  // Esc closes whichever header card is open, so the button highlight always matches an open window.
  useEffect(() => { const k = (e: KeyboardEvent) => { if (e.key === 'Escape') setPos(null); }; window.addEventListener('keydown', k); return () => window.removeEventListener('keydown', k); }, []);
  return <header className="studio-header">
    <div className="brand-and-status"><h1><span className="brand-word" data-no-translate="">Aeroband Studio</span></h1></div>
    <div className="header-presets">{children}</div>
    <div className="header-connection">
      <div className="header-language" data-no-translate="">
        <Button type="button" variant="ghost" className={cn('header-btn', language === 'zh' && 'on')} aria-pressed={language === 'zh'} onClick={() => setLanguage('zh')}>中文</Button>
        <Button type="button" variant="ghost" className={cn('header-btn', language === 'en' && 'on')} aria-pressed={language === 'en'} onClick={() => setLanguage('en')}>English</Button>
      </div>
      <button type="button" className={cn('header-btn',logsOpen && 'on')} aria-expanded={logsOpen} onClick={onLogs}><Terminal/><span>通讯日志</span></button>
      <button type="button" className={cn('header-btn connect-btn',!!pos && 'on')} aria-expanded={!!pos} aria-label="连接" onClick={toggle}><Plug/><span>连接</span></button>
    </div>
    {pos && createPortal(<div className="float-card conn-card" role="dialog" aria-label="连接设置" style={{ top: pos.top, right: pos.right }}>
      <div className="float-card-head"><span>连接</span><button className="float-close" aria-label="关闭连接设置" onClick={() => setPos(null)}>×</button></div>
      <div className="conn-row">
        <Usb /><div className="conn-text"><b>USB 串口</b><small>{connected ? '已连接吉他' : supported ? '未连接' : '此环境不支持串口'}</small></div>
        <div className="conn-actions">{supported && !connected && <Button type="button" variant="ghost" size="icon" className="conn-btn" aria-label="扫描串口" title="扫描串口" onClick={serial.onScan}><RefreshCw /></Button>}
        <button type="button" className={cn('conn-btn', connected && 'on')} disabled={!supported || (serial.native && !connected && !serial.value)} onClick={() => connected ? onDisconnect() : onConnect(BAUD, serial.value || undefined)}>{connected ? '断开' : '连接'}</button></div>
      </div>
      {supported && <SettingSelect className="conn-select" aria-label="串口" value={serial.value} onChange={e => serial.onChange(e.target.value)}>
        {serial.native && !serial.ports.length && <option value="">未发现串口</option>}
        {serial.ports.map(p => <option key={p.id} value={p.id}><span {...(serial.native ? {'data-language-value': ''} : {})}>{p.name}</span></option>)}
        {!serial.native && <option value={serial.ports.length ? 'web:new' : ''}>授权新串口…</option>}</SettingSelect>}
      <div className="conn-row">
        <Cable /><div className="conn-text"><b>MIDI IN</b><small>{!midi.supported ? '此环境不支持 MIDI' : midi.active ? '正在接收踏板信号' : midi.ports.length ? '选择输入口' : '未发现 MIDI 设备'}</small></div>
        <div className="conn-actions">{midi.supported && <Button type="button" variant="ghost" size="icon" className="conn-btn" aria-label="扫描 MIDI 设备" title="扫描 MIDI 设备" onClick={midi.onScan}><RefreshCw /></Button>}
        <button type="button" className={cn("conn-btn",midi.active && "on")} aria-label={t(midi.active ? "断开 MIDI 输入" : "连接 MIDI 输入")} disabled={!midi.supported || (!midi.active && !midi.selected)} onClick={()=>midi.active ? midi.onClose() : midi.onOpen(midi.selected)}>{t(midi.active ? "断开" : "连接")}</button></div>
      </div>
      {midi.supported && <SettingSelect className="conn-select" aria-label="MIDI 输入口" value={midi.selected} onChange={e => { midi.onSelect(e.target.value); if(midi.active) e.target.value ? midi.onOpen(e.target.value) : midi.onClose(); }}>
        <option value="">— 不使用 —</option>{midi.ports.map(p => <option key={p.id} value={p.id}><span data-language-value="">{p.name}</span></option>)}</SettingSelect>}
      <div className="conn-row" data-language-value="">
        <Cable /><div className="conn-text"><b>{t('MIDI 输出')}</b><small>{t(!midiOut.supported ? '此环境不支持 MIDI' : midiOut.active ? '鼓 MIDI 输出 · CH 10' : '选择输出口')}</small></div>
        <div className="conn-actions">{midiOut.supported && <Button variant="ghost" size="icon" className="conn-btn" aria-label={t('扫描 MIDI 输出')} title={t('扫描 MIDI 输出')} onClick={midiOut.onScan}><RefreshCw/></Button>}
        <Button variant="ghost" className={cn("conn-btn",midiOut.active && "on")} aria-label={t(midiOut.active ? "断开 MIDI 输出" : "连接 MIDI 输出")} disabled={!midiOut.supported || (!midiOut.active && !midiOut.selected)} onClick={()=>midiOut.active ? midiOut.onClose() : midiOut.onOpen(midiOut.selected)}>{t(midiOut.active ? "断开" : "连接")}</Button></div>
      </div>
      {midiOut.supported && <SettingSelect className="conn-select" aria-label={t('MIDI 输出口')} value={midiOut.selected} onChange={e=>{midiOut.onSelect(e.target.value); if(midiOut.active) e.target.value ? midiOut.onOpen(e.target.value) : midiOut.onClose();}}>
        <option value="">{t('— 不使用 —')}</option>{midiOut.ports.map(p=><option key={p.id} value={p.id}><span data-language-value="">{p.name}</span></option>)}</SettingSelect>}
      <div className="conn-row" data-language-value="">
        <Cpu /><div className="conn-text"><b>{t('固件升级')}</b><small>{t('升级琴内固件')}</small></div>
        <div className="conn-actions"><button type="button" className="conn-btn" aria-label={t('打开固件升级')} onClick={() => { setPos(null); onFirmware(); }}>{t('升级…')}</button></div>
      </div>
      <div className="conn-row" data-language-value="">
        <AudioLines /><div className="conn-text"><b>{t('Dream 音源升级')}</b><small>{t('写入琴内音色库')}</small></div>
        <div className="conn-actions"><button type="button" className="conn-btn" aria-label={t('打开音源升级')} onClick={() => { setPos(null); onDream(); }}>{t('升级…')}</button></div>
      </div>
    </div>, document.body)}
  </header>;
}
