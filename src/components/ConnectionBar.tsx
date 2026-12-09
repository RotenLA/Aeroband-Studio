import { useState, type ReactNode } from 'react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from '@/components/ui/dialog';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Plug, Power, RefreshCw, Settings2 } from 'lucide-react';
import { MUSIC_MODE_NAMES, MANUAL_MODE } from '@/lib/protocol/xmos';
import { cn } from '@/lib/utils';
interface Props {
  supported:boolean; connected:boolean; onConnect:(baud:number)=>void; onDisconnect:()=>void;
  onSync:()=>void; syncing:boolean; musicMode:number|null; onManualMode:()=>void;
  children?:ReactNode; onExport:()=>void; canExport:boolean;
}
const BAUDS=[9600,19200,38400,57600,115200,230400,460800,921600,1000000,1500000,2000000];
export function ConnectionBar({supported,connected,onConnect,onDisconnect,onSync,syncing,musicMode,onManualMode,children,onExport,canExport}:Props) {
  const [baud,setBaud]=useState(921600);
  return <header className="studio-header">
    <div className="brand-and-status"><h1>AG02 <span>STUDIO</span></h1><span className="connection-status"><i className={cn('status-led',connected && 'lit')}/>{connected?'已连接':'未连接'}{connected && <span> · {musicMode===null?'模式未知':MUSIC_MODE_NAMES[musicMode]}</span>}</span></div>
    <div className="header-presets">{children}</div>
    <div className="header-connection"><Button variant="ghost" size="icon" disabled={!supported} title={connected?'断开串口':'连接串口'} aria-label={connected?'断开串口':'连接串口'} onClick={()=>connected?onDisconnect():onConnect(baud)}>{connected?<Power/>:<Plug/>}</Button>
      <Dialog><DialogTrigger asChild><Button variant="ghost" size="icon" title="设置" aria-label="设置"><Settings2/></Button></DialogTrigger><DialogContent className="studio-settings"><DialogHeader><DialogTitle>设备设置</DialogTitle></DialogHeader>
      <label className="settings-row"><span>波特率</span><Select value={String(baud)} disabled={connected} onValueChange={v=>setBaud(Number(v))}><SelectTrigger aria-label="波特率"><SelectValue/></SelectTrigger><SelectContent>{BAUDS.map(b=><SelectItem key={b} value={String(b)}>{b} baud</SelectItem>)}</SelectContent></Select></label>
      <div className="settings-row"><span>音乐模式</span><Button variant="outline" size="sm" disabled={!connected || syncing || musicMode===MANUAL_MODE} onClick={onManualMode}>{musicMode===MANUAL_MODE?'已在手动挡':'切到手动挡'}</Button></div>
      <Button variant="outline" disabled={!connected || syncing} onClick={onSync}><RefreshCw/>{syncing?'读取中…':'从设备读取'}</Button>
      <Button variant="outline" disabled={!canExport || syncing} onClick={onExport}>导出设备预设</Button>
      <small className="text-muted-foreground">v3.6 · AG02 0x03 + 0x12</small>
      </DialogContent></Dialog>
    </div>
  </header>;
}
