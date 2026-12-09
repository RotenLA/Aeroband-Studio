import { useEffect, useState } from 'react';
import { ChevronUp, SlidersHorizontal, Terminal } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from '@/components/ui/dialog';
import { Knob } from '@/components/Knob';
import { GainsMutesPanel } from '@/components/GainsMutesPanel';
import { cmdSetGain } from '@/config/effects';
interface IoState {gains:Record<string,number>;mutes:Record<string,boolean>}
export function StudioFooter({send,onLogs,connected}: {send:(cmd:string)=>void;onLogs:()=>void;connected:boolean}) {
  const [io,setIo]=useState<IoState>({gains:{},mutes:{}});
  const read=()=>{try{return JSON.parse(localStorage.getItem('xmos.gainsMutes.v1') ?? '{"gains":{},"mutes":{}}') as IoState;}catch{return {gains:{},mutes:{}};}};
  useEffect(()=>{setIo(read());const listen=(e:Event)=>setIo((e as CustomEvent<IoState>).detail);window.addEventListener('xmos-io-sync',listen);return ()=>window.removeEventListener('xmos-io-sync',listen);},[]);
  const update=(name:string,value:number)=>{const next={...read(),gains:{...read().gains,[name]:value}};localStorage.setItem('xmos.gainsMutes.v1',JSON.stringify(next));setIo(next);send(cmdSetGain(name,value));};
  return <footer className="studio-footer">
    <div className="footer-gains">{[['gain_in_1','输入增益'],['gain_out_total','输出增益']].map(([id,label])=>id && label ? <div className="footer-gain" key={id}><span>{label}</span><Knob value={(io.gains[id] ?? 127)*2} initial={254} size={44} label={label} display={String(io.gains[id] ?? 127)} format={v=>String(Math.round(v/2))} onChange={v=>update(id,Math.min(127,Math.round(v/2)))}/></div>:null)}</div>
    <span className="footer-status">{connected?'AG02 ONLINE':'AG02 OFFLINE'}<span> · FX EDITOR</span></span>
    <Dialog onOpenChange={open=>{if(!open)setIo(read());}}><DialogTrigger asChild><Button variant="ghost" size="icon" title="全部增益与静音" aria-label="全部增益与静音"><SlidersHorizontal/></Button></DialogTrigger><DialogContent className="io-dialog"><DialogHeader><DialogTitle>增益与静音</DialogTitle></DialogHeader><GainsMutesPanel send={send}/></DialogContent></Dialog>
    <Button variant="ghost" onClick={onLogs} className="footer-log"><Terminal/>通讯日志<ChevronUp/></Button>
  </footer>;
}
