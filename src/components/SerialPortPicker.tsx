import { useEffect, useLayoutEffect, useState, useRef } from "react";
import { Button } from "@/components/ui/button";

type ElectronPort = {
  portId: string;
  portName?: string;
  displayName?: string;
  vendorId?: string;
  productId?: string;
  serialNumber?: string;
};

declare global {
  interface Window {
    electronSerial?: {
      onPorts: (cb: (ports: ElectronPort[]) => void) => () => void;
      select: (portId: string) => void;
    };
  }
}

export function SerialPortPicker() {
  const nativeSelect = useRef<((id:string)=>void) | null>(null);
  const [ports, setPorts] = useState<ElectronPort[] | null>(null);

  useEffect(() => {
    if (!window.electronSerial) return;
    const off = window.electronSerial.onPorts((list) => setPorts(list));
    return off;
  }, []);

  useEffect(() => {
    const listener = (event:Event) => {
      const detail = (event as CustomEvent<{ports:{path:string;name:string}[];select:(id:string)=>void}>).detail;
      nativeSelect.current=detail.select; setPorts(detail.ports.map(p=>({portId:p.path,displayName:p.name})));
    };
    window.addEventListener('xmos-native-ports',listener);
    return ()=>window.removeEventListener('xmos-native-ports',listener);
  },[]);
  const choose = (id: string) => {
    nativeSelect.current?.(id); nativeSelect.current=null;
    window.electronSerial?.select(id);
    setPorts(null);
  };

  const cancel = () => {
    nativeSelect.current?.(""); nativeSelect.current=null;
    window.electronSerial?.select("");
    setPorts(null);
  };

  const open = !!ports && ports.length > 0;

  useEffect(() => {
    if (!open) return;
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') cancel(); };
    window.addEventListener('keydown', esc);
    return () => window.removeEventListener('keydown', esc);
  });
  const [pos, setPos] = useState<{top:number;right:number}|null>(null);
  useLayoutEffect(() => {
    if (!open) return;
    const btn = document.querySelector('.header-connection .connect-btn');
    const r = btn?.getBoundingClientRect();
    setPos(r ? { top: r.bottom + 6, right: Math.max(8, window.innerWidth - r.right) } : null);
  }, [open]);
  if (!open) return null;
  return (
    <div className="float-card port-card" role="dialog" aria-label="选择串口" style={pos ?? undefined}>
      <div className="float-card-head"><span>选择串口</span><small>下次会自动连接同一个</small></div>
      <div className="flex flex-col gap-1.5 max-h-[50vh] overflow-y-auto">
        {ports?.map((p) => {
          const label = p.displayName || p.portName || [p.vendorId && `VID:${p.vendorId}`, p.productId && `PID:${p.productId}`].filter(Boolean).join(" ") || p.portId;
          return (
            <button key={p.portId} onClick={() => choose(p.portId)} className="port-row">
              <div className="font-semibold text-sm">{label}</div>
              <div className="text-muted-foreground text-[10px] mt-0.5">{p.portId}{p.serialNumber ? ` · SN: ${p.serialNumber}` : ""}</div>
            </button>
          );
        })}
      </div>
      <div className="flex justify-end"><Button variant="ghost" size="sm" onClick={cancel}>取消</Button></div>
    </div>
  );
}
