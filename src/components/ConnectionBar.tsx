import { Plug, Power, Terminal } from 'lucide-react';
import { cn } from '@/lib/utils';
import type { ReactNode } from 'react';
interface Props { supported:boolean; connected:boolean; onConnect:(baud:number)=>void; onDisconnect:()=>void; logsOpen:boolean; onLogs:()=>void; children?:ReactNode }
// USB CDC ignores the baud rate, so it is fixed and not shown.
const BAUD = 921600;
// Header per the approved render: wordmark left; log and connect buttons right, same style and size.
export function ConnectionBar({supported,connected,onConnect,onDisconnect,logsOpen,onLogs,children}:Props) {
  return <header className="studio-header">
    <div className="brand-and-status"><h1><span className="brand-word">Aeroband Studio</span></h1></div>
    <div className="header-presets">{children}</div>
    <div className="header-connection">
      <button type="button" className={cn('header-btn',logsOpen && 'on')} aria-expanded={logsOpen} onClick={onLogs}><Terminal/><span>通讯日志</span></button>
      <button type="button" className={cn('header-btn connect-btn',connected && 'on')} disabled={!supported} title={connected?'断开串口':'连接串口'} aria-label={connected?'断开串口':'连接串口'} onClick={()=>connected?onDisconnect():onConnect(BAUD)}>{connected?<Power/>:<Plug/>}<span>{connected?'断开':'连接'}</span></button>
    </div>
  </header>;
}
