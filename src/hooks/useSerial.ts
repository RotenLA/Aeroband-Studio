import { useCallback, useEffect, useRef, useState } from "react";
import { ProtocolClient } from '@/lib/protocol/client';
import { commandFromText, GAIN_IDS, MUTE_IDS, type DeviceSnapshot } from '@/lib/protocol/xmos';
import { nativeCall, chooseNativePort } from '@/lib/nativeSerial';

// Minimal Web Serial API typings (Chrome/Edge)
type SerialPortLike = {
  open: (opts: { baudRate: number }) => Promise<void>;
  close: () => Promise<void>;
  readable: ReadableStream<Uint8Array> | null;
  writable: WritableStream<Uint8Array> | null;
};

const webSerial = () => (navigator as unknown as {serial?: {requestPort:()=>Promise<SerialPortLike>}}).serial;

export type LogEntry = {
  id: number;
  ts: number;
  dir: "tx" | "rx" | "info" | "err";
  text: string;
};

export function useSerial() {
  const [supported, setSupported] = useState(false);
  const [connected, setConnected] = useState(false);
  const [logs, setLogs] = useState<LogEntry[]>([]);
  const portRef = useRef<SerialPortLike | null>(null);
  const writerRef = useRef<WritableStreamDefaultWriter<Uint8Array> | null>(null);
  const readerRef = useRef<ReadableStreamDefaultReader<Uint8Array> | null>(null);
  const readLoopRef = useRef<Promise<void> | null>(null);
  const idRef = useRef(0);
  const clientRef = useRef<ProtocolClient | null>(null);
  const nativeOpenRef = useRef(false);
  const [syncing, setSyncing] = useState(false);

  useEffect(() => {
    setSupported(typeof navigator !== "undefined" && !!webSerial() || !!window.__JUCE__);
  }, []);

  const log = useCallback((dir: LogEntry["dir"], text: string) => {
    setLogs((prev) => {
      const next = [...prev, { id: ++idRef.current, ts: Date.now(), dir, text }];
      // keep last 500
      return next.length > 500 ? next.slice(next.length - 500) : next;
    });
  }, []);

  const clearLogs = useCallback(() => setLogs([]), []);

  const startReadLoop = useCallback(async () => {
    const port = portRef.current;
    if (!port || !port.readable) return;
    const reader = port.readable.getReader();
    readerRef.current = reader;

    try {
      while (true) {
        const { value, done } = await reader.read();
        if (done) break;
        if (value) {
          clientRef.current?.receive(value);
        }
      }
    } catch (e) {
      log("err", `Read error: ${(e as Error).message}`);
    } finally {
      setConnected(false);
      clientRef.current?.close();
      try {
        reader.releaseLock();
      } catch {
        /* noop */
      }
    }
  }, [log]);

  const connect = useCallback(
    async (baudRate: number) => {
      try {
        if (window.__JUCE__) {
          const path = await chooseNativePort();
          await nativeCall('serialOpen',path,baudRate);
          nativeOpenRef.current = true;
          clientRef.current = new ProtocolClient(async bytes => { await nativeCall('serialWrite',Array.from(bytes)); },log);
          readLoopRef.current = (async () => {
            while (nativeOpenRef.current) {
              const result = await nativeCall('serialRead');
              if (Array.isArray(result)) clientRef.current?.receive(new Uint8Array(result));
              await new Promise(r=>setTimeout(r,5));
            }
          })().catch(e => { log('err',String(e)); setConnected(false); clientRef.current?.close(); });
        } else {
          const serial = webSerial();
          if (!serial) throw new Error('请使用Chrome/Edge');
          const port = await serial.requestPort();
          await port.open({ baudRate });
          portRef.current = port;
          if (!port.writable) throw new Error('串口不可写');
          writerRef.current = port.writable.getWriter();
          clientRef.current = new ProtocolClient(async bytes => {
            const writer = writerRef.current; if (!writer) throw new Error('串口已断开'); await writer.write(bytes);
          },log);
          readLoopRef.current = startReadLoop();
        }
        setConnected(true);
        log('info', `Connected @ ${baudRate} baud · AG02 5A5A`);
      } catch (e) {
        log("err", `Connect failed: ${(e as Error).message}`);
      }
    },
    [log, startReadLoop],
  );

  const disconnect = useCallback(async () => {
    clientRef.current?.close();
    clientRef.current = null;
    nativeOpenRef.current = false;
    try {
      if (window.__JUCE__) { await readLoopRef.current; await nativeCall('serialClose'); }
      if (writerRef.current) {
        try {
          await writerRef.current.close();
        } catch {
          /* noop */
        }
        writerRef.current.releaseLock();
        writerRef.current = null;
      }
      if (readerRef.current) {
        try {
          await readerRef.current.cancel();
        } catch {
          /* noop */
        }
        readerRef.current = null;
      }
      if (portRef.current) {
        await readLoopRef.current;
        await portRef.current.close();
        portRef.current = null;
      }
      setConnected(false);
      log("info", "Disconnected");
    } catch (e) {
      log("err", `Disconnect failed: ${(e as Error).message}`);
    }
  }, [log]);

  const send = useCallback(async (command: string) => {
    try {
      const request = commandFromText(command);
      const client = clientRef.current;
      if (!client) { log('info', '离线，未发送: ' + command); return; }
      await client.request(request);
    } catch(e) { log('err',String(e)); throw e; }
  },[log]);

  const readDevice = useCallback(async ():Promise<DeviceSnapshot> => {
    const client = clientRef.current;
    if (!client) throw new Error('请先连接设备');
    setSyncing(true);
    const read = async (cmd:number,values:number[]) => Array.from(await client.request({cmd,payload:new Uint8Array(values),read:true}));
    try {
      const snapshot:DeviceSnapshot = {tiles:[],gains:{},mutes:{}};
      for (const tile of [0,1] as const) {
        const map = await read(8,[tile]);
        if (map.length !== 6 || map[0] !== tile) throw new Error('算法映射回读格式错误');
        const algos = map.slice(1,tile === 0 ? 6 : 4);
        const slots:DeviceSnapshot['tiles'][number]['slots'] = [];
        for (let slot=0;slot<algos.length;slot++) {
          const state = await read(6,[tile,slot]);
          if (state.length !== 3 || state[0] !== tile || state[1] !== slot || (state[2] !== 0 && state[2] !== 1)) throw new Error('使能回读格式错误');
          const algo = algos[slot] ?? 0;
          let values:number[] = [];
          if (algo) {
            const row = await read(2,[tile,slot]);
            if (row.length < 3 || row[0] !== tile || row[1] !== slot || row[2] !== algo) throw new Error('参数回读格式错误');
            values = row.slice(3);
          }
          slots.push({slot,algo,values,enabled:state[2]===1});
        }
        snapshot.tiles.push({tile,algos,slots});
      }
      for (const [name,id] of Object.entries(GAIN_IDS)) {
        const row=await read(10,[id]);
        if(row.length!==2 || row[0]!==id || row[1]===undefined || row[1]>127) throw new Error('Gain回读格式错误');
        snapshot.gains[name]=row[1];
      }
      for(const [name,id] of Object.entries(MUTE_IDS)) {
        const row=await read(12,[id]);
        if(row.length!==2 || row[0]!==id || (row[1]!==0 && row[1]!==1)) throw new Error('Mute回读格式错误');
        snapshot.mutes[name]=row[1]===1;
      }
      log('info','设备状态读取完成'); return snapshot;
    } catch(e) { log('err',String(e)); throw e; }
    finally {setSyncing(false);}
  },[log]);

  return { supported, connected, logs, connect, disconnect, send, clearLogs, log, readDevice, syncing };
}
