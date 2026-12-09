import { ChevronDown, ChevronUp, Terminal } from 'lucide-react';
import { Button } from '@/components/ui/button';
// Only the log entry lives here; gains were removed so they cannot be bumped by accident.
export function StudioFooter({onLogs,connected,logsOpen}: {onLogs:()=>void;connected:boolean;logsOpen:boolean}) {
  return <footer className="studio-footer">
    <span className="footer-status">{connected?'AG02 ONLINE':'AG02 OFFLINE'}<span> · FX EDITOR</span></span>
    <Button variant="ghost" onClick={onLogs} className="footer-log" aria-expanded={logsOpen}><Terminal/>通讯日志{logsOpen?<ChevronDown/>:<ChevronUp/>}</Button>
  </footer>;
}
