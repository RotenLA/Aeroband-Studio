import { useEffect, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { Plug, Terminal, Usb, Cable, RefreshCw } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
export type MidiInState = { supported: boolean; ports: { id: string; name: string }[]; active: string | null; onScan: () => void; onOpen: (id: string) => void; onClose: () => void };
interface Props { supported:boolean; connected:boolean; onConnect:(baud:number)=>void; onDisconnect:()=>void; logsOpen:boolean; onLogs:()=>void; midi: MidiInState; children?:ReactNode }
// USB CDC ignores the baud rate, so it is fixed and not shown.
const BAUD = 921600;
// Header: wordmark left; log and connect buttons right. Connect opens an anchored card for USB serial and MIDI IN.
export function ConnectionBar({supported,connected,onConnect,onDisconnect,logsOpen,onLogs,midi,children}:Props) {
  const [pos, setPos] = useState<{ top: number; right: number } | null>(null);
  const toggle = (e: React.MouseEvent<HTMLButtonElement>) => {
    if (pos) { setPos(null); return; }
    const r = e.currentTarget.getBoundingClientRect();
    setPos({ top: r.bottom + 8, right: window.innerWidth - r.right });
    if (midi.supported) midi.onScan();
  };
  // Esc closes whichever header card is open, so the button highlight always matches an open window.
  useEffect(() => { const k = (e: KeyboardEvent) => { if (e.key === 'Escape') setPos(null); }; window.addEventListener('keydown', k); return () => window.removeEventListener('keydown', k); }, []);
  return <header className="studio-header">
    <div className="brand-and-status"><h1><span className="brand-word">Aeroband Studio</span></h1></div>
    <div className="header-presets">{children}</div>
    <div className="header-connection">
      <button type="button" className={cn('header-btn',logsOpen && 'on')} aria-expanded={logsOpen} onClick={onLogs}><Terminal/><span>通讯日志</span></button>
      <button type="button" className={cn('header-btn connect-btn',!!pos && 'on')} aria-expanded={!!pos} aria-label="连接" onClick={toggle}><Plug/><span>连接</span></button>
    </div>
    {pos && createPortal(<div className="float-card conn-card" role="dialog" aria-label="连接设置" style={{ top: pos.top, right: pos.right }}>
      <div className="float-card-head"><span>连接</span><button className="float-close" aria-label="关闭连接设置" onClick={() => setPos(null)}>×</button></div>
      <div className="conn-row">
        <Usb /><div className="conn-text"><b>USB 串口</b><small>{connected ? '已连接吉他' : supported ? '未连接' : '此环境不支持串口'}</small></div>
        <button type="button" className={cn('conn-btn', connected && 'on')} disabled={!supported} onClick={() => connected ? onDisconnect() : onConnect(BAUD)}>{connected ? '断开' : '连接'}</button>
      </div>
      <div className="conn-row">
        <Cable /><div className="conn-text"><b>MIDI IN</b><small>{!midi.supported ? '此环境不支持 MIDI' : midi.active ? '正在接收踏板信号' : midi.ports.length ? '选择输入口' : '未发现 MIDI 设备'}</small></div>
        <div className="conn-actions">{midi.supported && <Button type="button" variant="ghost" size="icon" className="conn-btn" aria-label="扫描 MIDI 设备" title="扫描 MIDI 设备" onClick={midi.onScan}><RefreshCw /></Button>}
        {midi.active && <button type="button" className="conn-btn on" onClick={midi.onClose}>断开</button>}</div>
      </div>
      {midi.supported && <select className="conn-select" aria-label="MIDI 输入口" value={midi.active ?? ''} onChange={e => e.target.value ? midi.onOpen(e.target.value) : midi.onClose()}>
        <option value="">— 不使用 —</option>{midi.ports.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}</select>}
    </div>, document.body)}
  </header>;
}
