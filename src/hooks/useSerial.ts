import { useCallback, useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { ProtocolClient } from '@/lib/protocol/client';
import { ResourceSessionTransport } from '@/lib/protocol/resource-session';
import { SlotMirror, GAIN_IDS, MUTE_IDS, CMD, SLOT_COUNT, slotRead, tryParseSlotRead, parseGainRead, MUSIC_MODE_GET, MUSIC_MODE_NAMES, musicModeSet, setTone, presetNameZh, presetNameEn, saveToFlash, type Command, type DeviceSnapshot } from '@/lib/protocol/xmos';
import { nativeCall, chooseNativePort } from '@/lib/nativeSerial';
import { sceneSteps, SCENE_TIMING, type GuitarScene } from '@/lib/guitarScene';
import { readGuitarSettings, parseToneRead, parseMusicMode, describeGetValue, type GuitarSettings } from '@/lib/protocol/guitarSettings';

// Minimal Web Serial API typings (Chrome/Edge)
type SerialPortLike = {
  open: (opts: { baudRate: number }) => Promise<void>;
  close: () => Promise<void>;
  readable: ReadableStream<Uint8Array> | null;
  writable: WritableStream<Uint8Array> | null;
};

type PortInfo = { usbVendorId?: number; usbProductId?: number };
type WebPort = SerialPortLike & { getInfo?: () => PortInfo };
const webSerial = () => (navigator as unknown as {serial?: {requestPort:()=>Promise<WebPort>; getPorts?:()=>Promise<WebPort[]>}}).serial;
const LAST_PORT_KEY = 'xmos.lastPort.v1';
const sameInfo = (a: PortInfo, b: PortInfo) => a.usbVendorId === b.usbVendorId && a.usbProductId === b.usbProductId;
/** Reuse the port chosen last time when it is plugged in; otherwise ask the user once more. */
async function pickWebPort(serial: NonNullable<ReturnType<typeof webSerial>>): Promise<WebPort> {
  try {
    const saved = JSON.parse(localStorage.getItem(LAST_PORT_KEY) ?? 'null') as PortInfo | null;
    if (saved && serial.getPorts) {
      const match = (await serial.getPorts()).find(p => sameInfo(p.getInfo?.() ?? {}, saved));
      if (match) return match;
    }
  } catch { /* fall through to picker */ }
  const port = await serial.requestPort();
  localStorage.setItem(LAST_PORT_KEY, JSON.stringify(port.getInfo?.() ?? {}));
  return port;
}

export type LogEntry = {
  id: number;
  ts: number;
  dir: "tx" | "rx" | "info" | "err";
  text: string;
};

export function useSerial() {
  const [supported, setSupported] = useState(false);
  const [connected, setConnected] = useState(false);
  const [guitarSettings, setGuitarSettings] = useState<GuitarSettings | null>(null);
  const connectingRef = useRef(false);
  const connectionEpoch = useRef(0);
  const [logs, setLogs] = useState<LogEntry[]>([]);
  const portRef = useRef<SerialPortLike | null>(null);
  const writerRef = useRef<WritableStreamDefaultWriter<Uint8Array> | null>(null);
  const readerRef = useRef<ReadableStreamDefaultReader<Uint8Array> | null>(null);
  const readLoopRef = useRef<Promise<void> | null>(null);
  const idRef = useRef(0);
  const clientRef = useRef<ProtocolClient | null>(null);
  const transportRef = useRef<ResourceSessionTransport | null>(null);
  const nativeOpenRef = useRef(false);
  const [syncing, setSyncing] = useState(false);
  /** First-connect sync progress 0..1 (guitar settings, then tone + FX); null when not in an initial sync. */
  const [syncProgress, setSyncProgress] = useState<number | null>(null);
  const [musicMode, setMusicModeState] = useState<number | null>(null);
  const mirrorRef = useRef(new SlotMirror());
  const flushTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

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
      connectionEpoch.current++;
      setConnected(false);
      transportRef.current?.abort();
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
      if (connectingRef.current) return;
      connectingRef.current = true;
      const epoch = ++connectionEpoch.current;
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
          })().catch(e => { connectionEpoch.current++; log('err',String(e)); setConnected(false); transportRef.current?.abort(); clientRef.current?.close(); });
        } else {
          const serial = webSerial();
          if (!serial) throw new Error('请使用Chrome/Edge');
          const port = await pickWebPort(serial);
          await port.open({ baudRate });
          portRef.current = port;
          if (!port.writable) throw new Error('串口不可写');
          writerRef.current = port.writable.getWriter();
          clientRef.current = new ProtocolClient(async bytes => {
            const writer = writerRef.current; if (!writer) throw new Error('串口已断开'); await writer.write(bytes);
          },log);
          readLoopRef.current = startReadLoop();
        }
        const client = clientRef.current;
        if (!client) throw new Error('串口初始化失败');
        log('info','USB CDC 通讯身份：Source ID=0x0B（与官方模拟器一致），GET Flags=0x40');
        transportRef.current = new ResourceSessionTransport(client, error => {
          log('err',`资源会话失败: ${error.message}`);
          toast.error(`资源会话失败: ${error.message}`, {id:'xmos-resource-session'});
        });
        mirrorRef.current.reset();
        const transport = transportRef.current;
        setSyncing(true); setSyncProgress(0);
        // Connect only reads the guitar (GET, flags 0x40); scenes are written only when the user applies one.
        await new Promise(r=>setTimeout(r,SCENE_TIMING.connect));
        const read = await readGuitarSettings(c=>client.request(c), text=>log('info',text), ()=>connectionEpoch.current===epoch && transportRef.current===transport, done=>setSyncProgress(done*0.5));
        if (connectionEpoch.current !== epoch || transportRef.current !== transport) return;
        setGuitarSettings(read);
        log('info','琴身状态回读完成（未下发上位机配置）');
        setConnected(true);
        log('info', `Connected @ ${baudRate} baud · AG02 0x03 + 0x12 会话 · Tile 0 原始25B`);
      } catch (e) {
        log("err", `连接或场景同步中止，可能仅完成部分配置：${(e as Error).message}`);
        transportRef.current?.abort(); clientRef.current?.close(); transportRef.current=null; clientRef.current=null;
        nativeOpenRef.current=false;
        try {
          if(window.__JUCE__) { await readLoopRef.current; await nativeCall('serialClose'); }
          else {
            if(readerRef.current) await readerRef.current.cancel();
            await readLoopRef.current;
            if(writerRef.current) { writerRef.current.releaseLock();writerRef.current=null; }
            if(portRef.current) { await portRef.current.close(); portRef.current=null; }
          }
        } catch { /* connection error already reported */ }
        setConnected(false); setSyncProgress(null);
      } finally { connectingRef.current = false; setSyncing(false); }
    },
    [log, startReadLoop],
  );

  const disconnect = useCallback(async () => {
    connectionEpoch.current++;
    if (flushTimer.current) { clearTimeout(flushTimer.current); flushTimer.current = null; }
    setConnected(false);
    transportRef.current?.abort();
    clientRef.current?.close();
    try { await transportRef.current?.close(); }
    catch (e) { log('err',`资源会话退出失败: ${String(e)}`); }
    transportRef.current?.abort();
    transportRef.current = null;
    setGuitarSettings(null); setSyncProgress(null);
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

  // Whole-slot writes: slot descriptors only update the mirror; a short debounce
  // (or the next gain command) sends each changed slot's xmos_slot_data_t + refresh.
  const flush = useCallback(async () => {
    if (flushTimer.current) { clearTimeout(flushTimer.current); flushTimer.current = null; }
    const transport = transportRef.current;
    if (!transport || !mirrorRef.current.hasPending()) return;
    try { await transport.batch(mirrorRef.current.flush()); }
    catch (error) { mirrorRef.current.reset(); throw error; }
  },[]);

  const send = useCallback(async (command: string) => {
    try {
      if (command.startsWith('cmd_xmos_set_mute_ctrl')) { log('info','0x03 协议暂无 Mute 指令，已跳过: ' + command); return; }
      const now = mirrorRef.current.apply(command);
      const transport = transportRef.current;
      if (!transport) { log('info', '离线，未发送: ' + command); return; }
      if (now) { await flush(); await transport.request(now); return; }
      if (flushTimer.current) clearTimeout(flushTimer.current);
      flushTimer.current = setTimeout(() => { flush().catch(e => { log('err', String(e)); toast.error(String(e), {id:'xmos-resource-session'}); }); }, 30);
    } catch(e) { log('err',String(e)); throw e; }
  },[log, flush]);

  const readDevice = useCallback(async (initial = false):Promise<DeviceSnapshot> => {
    const transport = transportRef.current;
    if (!transport) throw new Error('请先连接设备');
    setSyncing(true);
    const read = async (c:Command) => Array.from(await transport.request(c));
    try {
      await flush();
      const snapshot:DeviceSnapshot = {tiles:[],gains:{},mutes:{}};
      const total = SLOT_COUNT[0] + SLOT_COUNT[1] + 1; let step = 0;
      const tick = () => { if (initial) setSyncProgress(0.5 + 0.5 * Math.min(1, ++step / total)); };
      try {
        const tone = parseToneRead(await read({op:3,cmd:0x21,payload:new Uint8Array([0]),flags:0x40,read:true}));
        if (tone) { snapshot.tone = tone; log('info',`当前音色 tone_id=${tone}`); }
        else log('info','音色返回格式不匹配，界面保持当前');
      } catch(e) { log('err',`音色读取失败: ${String(e)}`); }
      tick();
      for (const tile of [0,1] as const) {
        const slots:DeviceSnapshot['tiles'][number]['slots'] = [];
        for (let slot=0;slot<SLOT_COUNT[tile];slot++) {
          tick();
          let parsed: ReturnType<typeof tryParseSlotRead> = null;
          try { parsed = tryParseSlotRead(tile,slot,await read(slotRead(tile,slot))); }
          catch(e) { log('err',`Tile ${tile} Slot ${slot}: ${String(e)}`); }
          if (!parsed) {
            log('info',`Tile ${tile} Slot ${slot}: 固件暂未返回槽位数据，保留界面当前配置`);
            slots.push({slot,algo:0,values:[],enabled:false,unread:true});
            continue;
          }
          const {algo,values} = parsed;
          mirrorRef.current.setFromDevice(tile,slot,algo,values);
          slots.push({slot,algo,values,enabled:algo!==0});
        }
        snapshot.tiles.push({tile,algos:slots.map(r=>r.algo),slots});
      }
      const gainUnread:string[]=[];
      for (const [name,id] of Object.entries(GAIN_IDS)) {
        try {
          const gain=parseGainRead(id,await read({cmd:CMD.GAIN_GET,payload:new Uint8Array([0,id]),read:true}));
          if (gain===null) gainUnread.push(name); else snapshot.gains[name]=gain;
        } catch(e) { gainUnread.push(name); log('err',`${name}: ${String(e)}`); }
      }
      if (gainUnread.length) log('info',`固件暂未返回这些增益，保留界面当前值: ${gainUnread.join(', ')}`);
      for (const name of Object.keys(MUTE_IDS)) snapshot.mutes[name]=false;
      try {
        const mode = await read(MUSIC_MODE_GET);
        const parsedMode = parseMusicMode(mode);
        if (parsedMode !== null) { snapshot.musicMode = parsedMode; setMusicModeState(parsedMode); log('info',`当前音乐模式 music_mode=${parsedMode}（${MUSIC_MODE_NAMES[parsedMode]}；按模拟器回包格式）`); }
        else log('info','音乐模式返回格式不匹配，界面保持当前');
      } catch(e) { log('err',`音乐模式读取失败: ${String(e)}`); }
      log('info','设备状态读取完成'); return snapshot;
    } catch(e) { log('err',String(e)); throw e; }
    finally { setSyncing(false); if (initial) setSyncProgress(null); }
  },[log, flush]);

  /** Writes the current timbre + Tile 0 chain + names into a guitar preset slot (1~20). */
  const storeToGuitar = useCallback(async (o: {slot: number; tone: string; nameZh: string; nameEn: string}) => {
    const transport = transportRef.current;
    if (!transport) throw new Error('请先连接设备');
    await flush();
    const commands = [setTone(o.tone), ...mirrorRef.current.tile0Writes(), presetNameZh(o.nameZh), presetNameEn(o.nameEn), saveToFlash(o.slot)];
    await transport.store(commands);
    log('info',`已写入琴音色槽 ${o.slot}：${o.nameZh} / ${o.nameEn}`);
  },[log, flush]);

  const setMusicMode = useCallback(async (mode: number) => {
    const transport = transportRef.current;
    if (!transport) throw new Error('请先连接设备');
    await flush();
    await transport.request(musicModeSet(mode));
    setMusicModeState(mode);
    log('info',`已切换音乐模式 music_mode=${mode}（${MUSIC_MODE_NAMES[mode] ?? '未知'}）`);
  },[log, flush]);

  /** One guitar-settings command (tap plate, MIDI, MPE); waits for its ACK. */
  const request = useCallback(async (commands: Command[]) => {
    const transport = transportRef.current;
    if (!transport) throw new Error('请先连接设备');
    await flush();
    await transport.batch(commands);
  },[flush]);

  // Diagnostic GET shares the transport queue but never flushes slots or applies values to the editor.
  const debugGet = useCallback(async (command: Command, label: string) => {
    const transport = transportRef.current;
    if (!transport || !command.read) throw new Error('请先连接设备');
    log('info', `手动获取：${label} · Flags ${(command.flags ?? 64).toString(16).padStart(2,'0').toUpperCase()}`);
    try {
      const data = await transport.request(command);
      log('info', `获取返回：${label} · 载荷 ${data.length} 字节 [${Array.from(data,b=>b.toString(16).padStart(2,'0').toUpperCase()).join(' ')}]（原始帧见 RX，不自动应用到界面）`);
      const decoded = describeGetValue(command, data);
      if (decoded) log('info', decoded);
    } catch(e) { log('err', `获取失败：${label} · ${String(e)}（未重发）`); throw e; }
  }, [log]);

  const writeBytes = useCallback(async (bytes: Uint8Array) => {
    log('tx', Array.from(bytes, b => b.toString(16).padStart(2,'0').toUpperCase()).join(' '));
    if (window.__JUCE__) await nativeCall('serialWrite', Array.from(bytes));
    else { const w = writerRef.current; if (!w) throw new Error('串口已断开'); await w.write(bytes); }
  }, [log]);
  const writeRaw = useCallback(async (bytes: Uint8Array) => {
    const transport = transportRef.current; if(!transport) throw new Error('请先连接设备');
    await flush();
    await transport.sequence([{wait:SCENE_TIMING.rawBefore},{raw:bytes,wait:SCENE_TIMING.rawAfter}],writeBytes);
  },[flush,writeBytes]);
  const applyScene = useCallback(async (scene: GuitarScene) => {
    const transport = transportRef.current; if(!transport) throw new Error('请先连接设备');
    await flush(); setSyncing(true);
    try { await transport.sequence(sceneSteps(scene),writeBytes,text=>log('info',text)); log('info','琴身指令已应答，曲线包已发送（无回读确认）'); }
    catch(e) { log('err',`场景同步中止，可能仅完成部分配置：${String(e)}`); throw e; }
    finally {setSyncing(false);}
  },[flush,writeBytes,log]);

  useEffect(() => { if (!connected) setMusicModeState(null); }, [connected]);
  useEffect(() => () => {
    if (flushTimer.current) clearTimeout(flushTimer.current);
    transportRef.current?.abort();
    clientRef.current?.close();
  }, []);

  return { supported, connected, logs, connect, disconnect, send, clearLogs, log, readDevice, syncing, musicMode, setMusicMode, storeToGuitar, request, debugGet, writeRaw, guitarSettings, applyScene, flushSlots: flush, syncProgress };
}
