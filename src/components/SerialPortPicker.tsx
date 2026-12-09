import { useEffect, useState, useRef } from "react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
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

  return (
    <Dialog open={open} onOpenChange={(v) => !v && cancel()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>选择串口</DialogTitle>
          <DialogDescription>检测到多个串口，请选择要连接的设备。</DialogDescription>
        </DialogHeader>
        <div className="flex flex-col gap-2 max-h-[50vh] overflow-y-auto">
          {ports?.map((p) => {
            const label =
              p.displayName ||
              p.portName ||
              [p.vendorId && `VID:${p.vendorId}`, p.productId && `PID:${p.productId}`]
                .filter(Boolean)
                .join(" ") ||
              p.portId;
            return (
              <button
                key={p.portId}
                onClick={() => choose(p.portId)}
                className="text-left px-3 py-2 rounded-md border border-border hover:border-primary hover:bg-primary/10 transition-all font-mono text-xs"
              >
                <div className="font-semibold text-sm">{label}</div>
                <div className="text-muted-foreground text-[10px] mt-0.5">
                  portId: {p.portId}
                  {p.serialNumber ? ` · SN: ${p.serialNumber}` : ""}
                </div>
              </button>
            );
          })}
        </div>
        <div className="flex justify-end">
          <Button variant="ghost" size="sm" onClick={cancel}>
            取消
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
