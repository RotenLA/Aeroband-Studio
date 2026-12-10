import brandIcon from '@/assets/brand/icon.png';
import { Button } from '@/components/ui/button';
import { Plug, Power } from 'lucide-react';
import { MUSIC_MODE_NAMES } from '@/lib/protocol/xmos';
import { cn } from '@/lib/utils';
import type { ReactNode } from 'react';
interface Props { supported:boolean; connected:boolean; onConnect:(baud:number)=>void; onDisconnect:()=>void; musicMode:number|null; children?:ReactNode }
// USB CDC ignores the baud rate, so it is fixed and not shown.
const BAUD = 921600;
export function ConnectionBar({supported,connected,onConnect,onDisconnect,musicMode,children}:Props) {
  return <header className="studio-header">
    <div className="brand-and-status"><h1><img src={brandIcon} alt="" className="brand-icon"/>Aero<span>Studio</span><small className="brand-ver">v1.0.0</small></h1><span className="connection-status"><i className={cn('status-led',connected && 'lit')}/>{connected?'已连接':'未连接'}{connected && <span> · {musicMode===null?'模式未知':MUSIC_MODE_NAMES[musicMode]}</span>}</span></div>
    <div className="header-presets">{children}</div>
    <div className="header-connection"><Button variant="ghost" size="sm" disabled={!supported} title={connected?'断开串口':'连接串口'} aria-label={connected?'断开串口':'连接串口'} onClick={()=>connected?onDisconnect():onConnect(BAUD)}>{connected?<Power/>:<Plug/>}<span>{connected?'断开':'连接'}</span></Button></div>
  </header>;
}
