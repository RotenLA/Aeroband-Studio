import { parseFretMap, type FretMap } from '@/lib/protocol/fretMap';
import { parseStringEvent, type StringPulse } from '@/lib/protocol/stringEvent';
import { useCallback, useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { ProtocolClient } from '@/lib/protocol/client';
import { OtaSession, type OtaProgress } from '@/lib/protocol/ota';
import type { FirmwarePackage } from '@/lib/firmwarePackage';
import { ResourceSessionTransport } from '@/lib/protocol/resource-session';
import { SlotMirror, SERIAL_HOST_ID, APP_ID, GAIN_IDS, MUTE_IDS, CMD, SLOT_COUNT, slotRead, tryParseSlotRead, xmosParamRead, xmosEnableRead, parseXmosParamRead, parseXmosEnable, parsePresetName, parseGainRead, MUSIC_MODE_GET, MUSIC_MODE_NAMES, musicModeSet, setTone, presetNameZh, presetNameEn, saveToFlash, type Command, type DeviceSnapshot } from '@/lib/protocol/xmos';
import { nativeCall, chooseNativePort, listNativePorts, NATIVE_PORT_KEY, beginNativeSerialSession, endNativeSerialSession } from '@/lib/nativeSerial';
import { sceneSteps, SCENE_TIMING, type GuitarScene } from '@/lib/guitarScene';
import { CHORD_RULES_GET, CHORD_MODE_GET, chordModeSet, parseChordMode, updateChordSlots, chordTableWrite, chordEntry, parseChordSlots, type ChordSlot, type Chord } from '@/lib/chords';
import { parseAccField, parseAccParams } from '@/lib/deviceSync';
import { readGuitarSettings, parseBpm, parseToneRead, parseMusicMode, describeGetValue, type GuitarSettings } from '@/lib/protocol/guitarSettings';

import { LatestSnapshotQueue } from '@/lib/latestSnapshotQueue';
import { notificationPatch, acknowledgedPatch } from '@/lib/protocol/notifications';
import { auditionRemaining, type AuditionPlan } from '@/lib/creationHardware';
import type { CreationKind } from '@/lib/creation';
import { PEDAL_CMD } from '@/lib/pedal';

const AUDITION_KEEPALIVE_MS = 2000;
import { hex } from '@/lib/protocol/frame';
import { diagLog, installDiagnostics } from '@/lib/diagnostics';
import { readToneEffects as readToneEffectsSnapshot } from '@/lib/protocol/toneEffects';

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
async function pickWebPort(serial: NonNullable<ReturnType<typeof webSerial>>, preferred?: string): Promise<WebPort> {
  try {
    if (preferred === 'web:new') throw new Error('new');
    if (preferred?.startsWith('web:') && serial.getPorts) { const p = (await serial.getPorts())[Number(preferred.slice(4))]; if (p) { localStorage.setItem(LAST_PORT_KEY, JSON.stringify(p.getInfo?.() ?? {})); return p; } }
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

/** Wait after a 0xEB slot switch before reading names; scanning 20 slots takes a few seconds. */
const TONE_SLOT_SETTLE_MS = 180;
/** Daily traffic is refused while the firmware upgrade owns the port. */
const UPGRADING = '固件升级中，暂停其它串口指令';

/** Line-art sweep position where the body is done and the neck begins (state read before the 1~20 slot scan). */
export const SCAN_START = 0.42;

export function useSerial() {
  const [supported, setSupported] = useState(false);
  const [connected, setConnected] = useState(false);
  const [guitarSettings, setGuitarSettings] = useState<GuitarSettings | null>(null);
  const [liveToneName, setLiveToneName] = useState<string | null>(null);
  const connectingRef = useRef(false);
  const initialSyncRef = useRef(true);
  const toneReportVersion = useRef(0);
  const chordReportVersion = useRef(0);
  const [toneRevision, setToneRevision] = useState(0);
  const guitarSettingsRef = useRef<GuitarSettings | null>(null);
  const connectionEpoch = useRef(0);
  // ---- Serial audition: one AUDITION-scene session, closed on stop, on the guitar's end report or by any other write session ----
  const [auditionKey, setAuditionKey] = useState<string | null>(null);
  const auditionRef = useRef<{ key: string; kind: CreationKind; parts: number; restoreBpm: number; armed: boolean } | null>(null);
  const auditionRun = useRef(0);
  const auditionTimer = useRef<ReturnType<typeof setInterval> | null>(null);
  /** While auditioning the guitar plays the file's tempo; its tempo reports must not replace the app's. */
  const auditionHold = useRef(false);
  const stopAuditionRef = useRef<() => Promise<void>>(async () => {});
  const forgetAudition = useCallback(() => {
    auditionRun.current++; auditionRef.current = null; setAuditionKey(null);
    if (auditionTimer.current) { clearInterval(auditionTimer.current); auditionTimer.current = null; }
  }, []);
  const [logs, setLogs] = useState<LogEntry[]>([]);
  const portRef = useRef<SerialPortLike | null>(null);
  const writerRef = useRef<WritableStreamDefaultWriter<Uint8Array> | null>(null);
  const readerRef = useRef<ReadableStreamDefaultReader<Uint8Array> | null>(null);
  const readLoopRef = useRef<Promise<void> | null>(null);
  const idRef = useRef(0);
  const clientRef = useRef<ProtocolClient | null>(null);
  const transportRef = useRef<ResourceSessionTransport | null>(null);
  const nativeOpenRef = useRef(false);
  const otaRef = useRef<OtaSession | null>(null);
  /** Incoming bytes belong to the upgrade session while one is running. */
  const receive = useCallback((bytes: Uint8Array) => {
    if (otaRef.current) otaRef.current.receive(bytes); else clientRef.current?.receive(bytes);
  }, []);
  const [syncing, setSyncing] = useState(false);
  /** First-connect sync progress 0..1 (guitar settings, then tone + FX); null when not in an initial sync. */
  const [syncProgress, setSyncProgress] = useState<number | null>(null);
  const [fretMap, setFretMap] = useState<FretMap | null>(null);
  const [stringPulse, setStringPulse] = useState<StringPulse | null>(null);
  const stringSequence = useRef(0);
  const [musicMode, setMusicModeState] = useState<number | null>(null);
  const [chords, setChords] = useState<(Chord | null)[] | null>(null);
  const chordSlotsRef = useRef<ChordSlot[] | null>(null);
  const [chordMode, setChordModeState] = useState<number | null>(null);
  const [chordBusy, setChordBusy] = useState(false);
  const chordJob = useRef(false);
  const [serialPorts, setSerialPorts] = useState<{id:string;name:string}[]>([]);
  const [serialPort, updateSerialPort] = useState('');
  const setSerialPort = useCallback((id:string) => {
    updateSerialPort(id);
    if (id && id !== 'web:new') try { localStorage.setItem('aeroband.serialSelection',id); if (window.__JUCE__) localStorage.setItem(NATIVE_PORT_KEY,id); else if(id.startsWith('web:')) void webSerial()?.getPorts?.().then(ports=>{const p=ports[Number(id.slice(4))]; if(p) try {localStorage.setItem(LAST_PORT_KEY,JSON.stringify(p.getInfo?.() ?? {}));} catch { /* preference storage unavailable */ }}); } catch { /* preference storage unavailable */ }
  },[]);
  /** Lists ports inline in the connection card (desktop: all ports; browser: ports already allowed). */
  const scanSerial = useCallback(async () => {
    let list: {id:string;name:string}[] = [];
    if (window.__JUCE__) list = await listNativePorts();
    else { const s = webSerial(); if (s?.getPorts) list = (await s.getPorts()).map((p, i) => { const info = p.getInfo?.() ?? {}; const hex = (v?: number) => v === undefined ? '' : v.toString(16).toUpperCase().padStart(4, '0'); return { id: `web:${i}`, name: info.usbVendorId !== undefined ? `USB 串口 VID:${hex(info.usbVendorId)} PID:${hex(info.usbProductId)}` : `串口 ${i + 1}` }; }); }
    setSerialPorts(list);
    let saved=''; try { saved=localStorage.getItem('aeroband.serialSelection') ?? localStorage.getItem(NATIVE_PORT_KEY) ?? ''; } catch { /* preference storage unavailable */ }
    if (!window.__JUCE__) try { const info=JSON.parse(localStorage.getItem(LAST_PORT_KEY) ?? 'null') as PortInfo|null; if(info) { const ports=await webSerial()?.getPorts?.(); const index=ports?.findIndex(p=>sameInfo(p.getInfo?.() ?? {},info)) ?? -1; if(index>=0) saved=`web:${index}`; } } catch { /* preference storage unavailable */ }
    updateSerialPort(cur => list.some(p => p.id === cur) ? cur : (list.find(p => p.id === saved)?.id ?? list[0]?.id ?? ''));
  }, []);
  const mirrorRef = useRef(new SlotMirror());
  const chainQueue = useRef<LatestSnapshotQueue<Command[]> | null>(null);
  const flushTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => { installDiagnostics(); }, []);
  useEffect(() => {
    setSupported(typeof navigator !== "undefined" && !!webSerial() || !!window.__JUCE__);
  }, []);

  const log = useCallback((dir: LogEntry["dir"], text: string) => {
    // Raw TX/RX bytes are recorded by the desktop host itself; the page adds what only it knows (errors, decoded reports).
    if (dir !== 'tx' && dir !== 'rx') diagLog(`${dir} ${text}`);
    setLogs((prev) => {
      const next = [...prev, { id: ++idRef.current, ts: Date.now(), dir, text }];
      // keep last 500
      return next.length > 500 ? next.slice(next.length - 500) : next;
    });
  }, []);

  const clearLogs = useCallback(() => setLogs([]), []);

  const mergeSettings = useCallback((patch: Partial<GuitarSettings>, preserveReports = false) => {
    const base = guitarSettingsRef.current ?? {zones:[{},{},{}],midi:{}};
    const {zones, midi, ...runtime} = base;
    const next = preserveReports ? {zones,midi,...patch,...runtime} : {...base,...patch};
    guitarSettingsRef.current = next; setGuitarSettings(next);
    if (next.musicMode !== undefined) setMusicModeState(next.musicMode);
  }, []);

  const startReadLoop = useCallback(async () => {
    const port = portRef.current;
    if (!port || !port.readable) return;
    const reader = port.readable.getReader();
    readerRef.current = reader;

    try {
      while (true) {
        const { value, done } = await reader.read();
        if (done) break;
        if (value) receive(value);
      }
    } catch (e) {
      log("err", `Read error: ${(e as Error).message}`);
    } finally {
      connectionEpoch.current++;
      otaRef.current?.lost();
      setConnected(false); setSyncProgress(null);
      transportRef.current?.abort();
      clientRef.current?.close();
      try {
        reader.releaseLock();
      } catch {
        /* noop */
      }
    }
  }, [log, receive]);

  const connect = useCallback(
    async (baudRate: number, portId?: string) => {
      if (connectingRef.current) return;
      connectingRef.current = true;
      const epoch = ++connectionEpoch.current;
      initialSyncRef.current = true;
      chainQueue.current?.cancel(); chainQueue.current = null;
      guitarSettingsRef.current = null; setFretMap(null); setStringPulse(null);
      try {
        if (window.__JUCE__) {
          const path = await chooseNativePort(portId);
          // The host reads on its own thread and pushes bytes; the page no longer polls, so throttled timers cannot stall reception.
          const session = beginNativeSerialSession(
            bytes => { if (nativeOpenRef.current) receive(bytes); },
            reason => {
              if (!nativeOpenRef.current) return;
              nativeOpenRef.current = false;
              otaRef.current?.lost();
              connectionEpoch.current++; log('err',reason); setConnected(false); transportRef.current?.abort(); clientRef.current?.close();
              void nativeCall('serialClose').catch(() => undefined);
            });
          await nativeCall('serialOpen',path,baudRate,session);
          nativeOpenRef.current = true;
          clientRef.current = new ProtocolClient(async bytes => { if (otaRef.current) throw new Error(UPGRADING); await nativeCall('serialWrite',Array.from(bytes)); },log);
          readLoopRef.current = null;
        } else {
          const serial = webSerial();
          if (!serial) throw new Error('请使用Chrome/Edge');
          const port = await pickWebPort(serial, portId);
          await port.open({ baudRate });
          portRef.current = port;
          if (!port.writable) throw new Error('串口不可写');
          writerRef.current = port.writable.getWriter();
          clientRef.current = new ProtocolClient(async bytes => {
            if (otaRef.current) throw new Error(UPGRADING);
            const writer = writerRef.current; if (!writer) throw new Error('串口已断开'); await writer.write(bytes);
          },log);
          readLoopRef.current = startReadLoop();
        }
        const client = clientRef.current;
        if (!client) throw new Error('串口初始化失败');
        client.onNotify = f => {
          if (connectionEpoch.current !== epoch) return;
          const map = parseFretMap(f);
          if (map) { setFretMap(map); return; }
          const event = parseStringEvent(f);
          if (event) { setStringPulse({ ...event, sequence: ++stringSequence.current }); return; }
          const playing = auditionRef.current;
          if (playing?.armed) {
            const left = auditionRemaining(playing.kind, playing.parts, f);
            if (left !== playing.parts) {
              playing.parts = left;
              log('info', left ? `试听部分结束，剩余声部位图 ${left}` : '琴上报试听结束');
              if (!left) void stopAuditionRef.current().catch(e => log('err', String(e)));
              return;
            }
          }
          if (f.op === 3 && [0x0f, 0x27, 0x28, 0x2b].includes(f.cmd)) { log('info', `试听上报 CMD${f.cmd.toString(16).padStart(2,'0').toUpperCase()} 载荷[${hex(f.payload)}]`); return; }
          let patch = notificationPatch(f);
          if (patch && auditionHold.current && patch.bpm !== undefined) { const { bpm: _bpm, ...rest } = patch; patch = Object.keys(rest).length ? rest : null; if (!patch) return; }
          const tag = `OP${f.op.toString(16).padStart(2,'0').toUpperCase()} CMD${f.cmd.toString(16).padStart(2,'0').toUpperCase()} Flags${f.flags.toString(16).padStart(2,'0').toUpperCase()}`;
          if (!patch) { log('info', `硬件上报（未识别，未应用） ${tag} 载荷[${hex(f.payload)}]`); return; }
          mergeSettings(patch);
          log('info', `实时上报 ${tag} ${JSON.stringify(patch)}`);
          if (patch.chordMode !== undefined) {
            setChordModeState(patch.chordMode);
            const version = ++chordReportVersion.current;
            const transport = transportRef.current;
            if (transport) void transport.request(CHORD_RULES_GET).then(bytes => {
              if (connectionEpoch.current !== epoch || version !== chordReportVersion.current) return;
              const slots = parseChordSlots(bytes);
              if (slots) {chordSlotsRef.current = slots; setChords(slots.map(s=>s.chord));}
            }).catch(e=>log('info',`一键和弦上报后回读失败：${String(e)}`));
          }
          if (f.op === 3 && f.cmd === 0xEC) {
            toneReportVersion.current++;
            const name = patch.toneNameZh || patch.toneNameEn || new TextDecoder().decode(f.payload.slice(5,37)).split('\0')[0]?.trim();
            if (name) setLiveToneName(name);
            if (!initialSyncRef.current) setToneRevision(v => v + 1);
          }
        };
        log('info',`USB CDC 通讯身份：Source ID=0x${SERIAL_HOST_ID.toString(16).toUpperCase().padStart(2, '0')}（${SERIAL_HOST_ID === APP_ID ? 'APP' : 'TEST_PC'}），GET Flags=0x40`);
        transportRef.current = new ResourceSessionTransport(client, error => {
          log('err',`资源会话失败: ${error.message}`);
          toast.error(`资源会话失败: ${error.message}`, {id:'xmos-resource-session'});
        });
        transportRef.current.onAuditionClosed = () => { if (auditionRef.current) forgetAudition(); auditionHold.current = false; };
        mirrorRef.current.reset();
        const transport = transportRef.current;
        setSyncing(true); setSyncProgress(0);
        // Connect only reads the guitar (GET, flags 0x40); scenes are written only when the user applies one.
        await new Promise(r=>setTimeout(r,SCENE_TIMING.connect));
        const read = await readGuitarSettings(c=>transport.request(c), text=>log('info',text), ()=>connectionEpoch.current===epoch && transportRef.current===transport, done=>setSyncProgress(done*0.25));
        if (connectionEpoch.current !== epoch || transportRef.current !== transport) return;
        mergeSettings(read, true);
        try {
          const version = chordReportVersion.current;
          const mode = parseChordMode(await transport.request(CHORD_MODE_GET));
          if (connectionEpoch.current !== epoch) return;
          if(version === chordReportVersion.current) setChordModeState(mode);
          const slots = parseChordSlots(await transport.request(CHORD_RULES_GET));
          if (connectionEpoch.current !== epoch) return;
          chordSlotsRef.current = slots; setChords(slots?.map(s => s.chord) ?? null);
          log('info', slots ? '一键和弦14槽回读完成' : '一键和弦表未完整返回，禁止整表覆盖');
        } catch (e) { log('info',`一键和弦未回读：${(e as Error).message}`); }
        log('info','琴身状态回读完成（未下发上位机配置）');
        setConnected(true);
        log('info', `Connected @ ${baudRate} baud · AG02 USB CDC · 连接只读`);
      } catch (e) {
        log("err", `连接或场景同步中止，可能仅完成部分配置：${(e as Error).message}`);
        transportRef.current?.abort(); clientRef.current?.close(); transportRef.current=null; clientRef.current=null;
        nativeOpenRef.current=false;
        try {
          if(window.__JUCE__) { endNativeSerialSession(); await nativeCall('serialClose'); }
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
    [log, startReadLoop, mergeSettings, receive],
  );

  const disconnect = useCallback(async () => {
    // Leave the guitar out of audition before the port closes; a dead link only costs a short wait.
    if (auditionRef.current) await Promise.race([stopAuditionRef.current().catch(() => undefined), new Promise(r => setTimeout(r, 1500))]);
    connectionEpoch.current++;
    chainQueue.current?.cancel(); chainQueue.current = null;
    if (flushTimer.current) { clearTimeout(flushTimer.current); flushTimer.current = null; }
    setConnected(false);
    transportRef.current?.abort();
    clientRef.current?.close();
    try { await transportRef.current?.close(); }
    catch (e) { log('err',`资源会话退出失败: ${String(e)}`); }
    transportRef.current?.abort();
    transportRef.current = null;
    setFretMap(null); setStringPulse(null); guitarSettingsRef.current=null; setGuitarSettings(null); setSyncProgress(null); setLiveToneName(null); setChords(null); chordSlotsRef.current=null; setChordModeState(null);
    clientRef.current?.close();
    clientRef.current = null;
    nativeOpenRef.current = false;
    try {
      if (window.__JUCE__) { endNativeSerialSession(); await nativeCall('serialClose'); }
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

  // Legacy bus descriptors still debounce; Tile 0 UI edits use commitChain below.
  const flush = useCallback(async () => {
    if (flushTimer.current) { clearTimeout(flushTimer.current); flushTimer.current = null; }
    await chainQueue.current?.settled();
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

  /** Apply all descriptors synchronously before capturing the complete five-slot transaction. */
  const commitChain = useCallback(async (commands: string[]) => {
    if (flushTimer.current) { clearTimeout(flushTimer.current); flushTimer.current = null; }
    for (const command of commands) {
      if (!command.startsWith('cmd_xmos_set_slot_') && !command.startsWith('cmd_xmos_set_algo_params')) continue;
      mirrorRef.current.apply(command);
    }
    const snapshot = mirrorRef.current.flush(true);
    const transport = transportRef.current;
    if (!transport) return;
    const epoch = connectionEpoch.current;
    if (!chainQueue.current) chainQueue.current = new LatestSnapshotQueue(async frames => {
      if (epoch !== connectionEpoch.current || transport !== transportRef.current) throw new Error('串口已断开');
      await transport.batch(frames);
    });
    try { await chainQueue.current.submit(snapshot); }
    catch (error) { mirrorRef.current.reset(); chainQueue.current = null; throw error; }
  }, []);

  const finishInitialSync = useCallback(() => {initialSyncRef.current=false;setSyncProgress(null);}, []);
  /** Tone-slot scan carries the sweep from the neck's left end (SCAN_START) toward the headstock. */
  const reportScan = useCallback((done:number) => {setSyncProgress(p=>p===null?null:SCAN_START+(0.98-SCAN_START)*done);}, []);
  const readDevice = useCallback(async (initial = false):Promise<DeviceSnapshot> => {
    const transport = transportRef.current;
    if (!transport) throw new Error('请先连接设备');
    const epoch=connectionEpoch.current;
    const active=()=>transportRef.current===transport && connectionEpoch.current===epoch;
    setSyncing(true);
    const snapshot:DeviceSnapshot={tiles:[],gains:{},mutes:{}};
    const total=2+SLOT_COUNT[0]*3+SLOT_COUNT[1]*3+Object.keys(GAIN_IDS).length+Object.keys(MUTE_IDS).length;
    let completed=0;
    const read=async(c:Command)=>{
      if(!active()) throw new Error('串口已断开，取消回读');
      try {return Array.from(await transport.request({...c,read:true,flags:0x40}));}
      finally {if(active() && initial) setSyncProgress(0.25+(SCAN_START-0.25)*(++completed/total));}
    };
    const attempt=async(c:Command,label:string)=>{
      try {return await read(c);} catch(e) {if(!active()) throw e;log('err',`${label}: ${String(e)}，继续同步其余项`);return [];}
    };
    try {
      // Readback never flushes pending writes or opens a resource session.
      const settings=guitarSettingsRef.current;
      if(settings) {
        for(const key of ['bpm','capo','musicMode','drum','dual','leftMode','rightMode'] as const) {
          const value=settings[key];
          if(value!==undefined) Object.assign(snapshot,{[key]:value});
        }
      }
      const tone=parseToneRead(await attempt({op:3,cmd:0x21,payload:new Uint8Array([0])},'音色'));
      if(tone) {snapshot.tone=tone;log('info',`当前音色 tone_id=${tone}`);}
      else log('info','音色未读到有效编号，保留当前');
      const toneVersion=toneReportVersion.current;
      const presetName=parsePresetName(await attempt({op:3,cmd:0xEE,payload:new Uint8Array([0])},'音色预设名'));
      if(presetName && toneVersion===toneReportVersion.current) {snapshot.presetName=presetName;setLiveToneName(presetName);log('info',`当前音色预设名 ${presetName}`);}
      const slots:DeviceSnapshot['tiles'][number]['slots']=[];
      for(let slot=0;slot<SLOT_COUNT[0];slot++) {
        // Music domain first (0x03/0x23 → MCU); fall back to the XMOS direct domain (0x04/0x02 → 0x0A) like the official tool.
        const parsed=tryParseSlotRead(0,slot,await attempt(slotRead(0,slot),`FX Slot ${slot}`)) ?? parseXmosParamRead(0,slot,await attempt(xmosParamRead(0,slot),`XMOS Slot ${slot}`));
        if(!parsed) {slots.push({slot,algo:0,values:[],enabled:false,unread:true});continue;}
        const en=parsed.algo===0 ? false : parseXmosEnable(0,slot,await attempt(xmosEnableRead(0,slot),`XMOS Slot ${slot} 使能`));
        const enabled=parsed.algo!==0 && en!==false;
        log('info',`FX Slot ${slot}: algo=${parsed.algo}${parsed.algo?` ${enabled?'ON':'BYPASS'}`:' 空'}`);
        mirrorRef.current.setFromDevice(0,slot,parsed.algo,parsed.values,enabled);
        slots.push({slot,...parsed,enabled});
      }
      snapshot.tiles.push({tile:0,slots,algos:slots.map(s=>s.algo)});
      const bus:DeviceSnapshot['tiles'][number]['slots']=[];
      for(let slot=0;slot<SLOT_COUNT[1];slot++) {
        const params=await attempt({cmd:0x71,payload:new Uint8Array([0,1,slot])},`伴奏 Slot ${slot} 参数`);
        const algo=parseAccField(slot,await attempt({cmd:0x77,payload:new Uint8Array([0,slot])},`伴奏 Slot ${slot} 算法`));
        const on=parseAccField(slot,await attempt({cmd:0x73,payload:new Uint8Array([0,slot])},`伴奏 Slot ${slot} 开关`),1);
        const legacy=tryParseSlotRead(1,slot,params);
        const values=legacy?.values ?? parseAccParams(slot,params);
        const id=algo ?? legacy?.algo;
        if(id===null || id===undefined || (id!==0 && (!values || on===null))) {
          bus.push({slot,algo:0,values:[],enabled:false,unread:true});continue;
        }
        const enabled=id!==0 && on===1;
        bus.push({slot,algo:id,values:values ?? [],enabled});
        if(values && values.length<=20) mirrorRef.current.setFromDevice(1,slot,id,values,enabled);
      }
      snapshot.tiles.push({tile:1,slots:bus,algos:bus.map(s=>s.algo)});
      for(const [name,id] of Object.entries(GAIN_IDS)) {
        const gain=parseGainRead(id,await attempt({cmd:CMD.GAIN_GET,payload:new Uint8Array([0,id])},name));
        if(gain!==null) snapshot.gains[name]=gain;
      }
      for(const [name,id] of Object.entries(MUTE_IDS)) {
        const data=await attempt({cmd:0x7B,payload:new Uint8Array([0,0,id])},name);
        if(data.length===4 && data[0]===0 && data[1]===0 && data[2]===id && (data[3]===0 || data[3]===1)) snapshot.mutes[name]=data[3]===1;
      }
      if(!active()) throw new Error('串口已断开，取消旧连接回显');
      log('info','设备读取完成；有效项同步，缺失项保留当前');return snapshot;
    } finally {if(active()) setSyncing(false);}
  },[log]);

  /** No ACC, channel gain/mute or name queries on a tone change. */
  const readToneEffects = useCallback(async ():Promise<DeviceSnapshot> => {
    const transport=transportRef.current, epoch=connectionEpoch.current, version=toneReportVersion.current;
    if (!transport) throw new Error('请先连接设备');
    const active=()=>transportRef.current===transport && connectionEpoch.current===epoch && toneReportVersion.current===version;
    const snapshot=await readToneEffectsSnapshot(c=>transport.request(c),active);
    const name=guitarSettingsRef.current?.toneNameZh || guitarSettingsRef.current?.toneNameEn;
    if (name) snapshot.presetName=name;
    for (const tile of snapshot.tiles) for (const row of tile.slots) {
      if (!row.unread) mirrorRef.current.setFromDevice(0,row.slot,row.algo,row.values,row.enabled);
    }
    return snapshot;
  },[]);

  /** Normal selection sends one switch command; names come from 0xEC, not extra GETs. */
  const switchToneSlot = useCallback(async (slot:number) => {
    if (!Number.isInteger(slot) || slot<1 || slot>20) throw new Error('音色槽位必须为1~20');
    const transport=transportRef.current, epoch=connectionEpoch.current;
    if (!transport) throw new Error('请先连接设备');
    await flush();
    const version=++toneReportVersion.current;
    await transport.request({cmd:0xEB,payload:new Uint8Array([slot])});
    if (transportRef.current!==transport || connectionEpoch.current!==epoch) throw new Error('连接已变化，取消音色切换');
    if (version===toneReportVersion.current) {
      mergeSettings({toneSlot:slot,toneNameZh:'',toneNameEn:''});
      setLiveToneName(null);
      if (!initialSyncRef.current) setToneRevision(v=>v+1);
    }
  },[flush,mergeSettings]);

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
    mergeSettings({musicMode:mode});
    log('info',`已切换音乐模式 music_mode=${mode}（${MUSIC_MODE_NAMES[mode] ?? '未知'}）`);
  },[log, flush, mergeSettings]);

  const setChordMode = useCallback(async (mode: number) => {
    const transport = transportRef.current, epoch = connectionEpoch.current;
    if (!transport) throw new Error('请先连接设备');
    if (chordJob.current) return;
    chordJob.current = true; setChordBusy(true);
    try {
      await flush();
      const replies = await transport.batch([chordModeSet(mode), CHORD_MODE_GET, CHORD_RULES_GET]);
      if (epoch !== connectionEpoch.current || transport !== transportRef.current) return;
      const actual = parseChordMode(replies[1] ?? []);
      // Successful SET confirms the chosen mode if GET provides only a generic ACK.
      setChordModeState(actual ?? mode);
      const slots = parseChordSlots(replies[2] ?? []);
      chordSlotsRef.current = slots; setChords(slots?.map(s => s.chord) ?? null);
      if (!slots) throw new Error('模式已切换，但14槽信息未完整返回；暂不能填入');
    } finally { chordJob.current = false; setChordBusy(false); }
  }, [flush]);

  const writeChords = useCallback(async (slot: number, chord: Chord) => {
    const transport = transportRef.current, epoch = connectionEpoch.current;
    if (!transport) throw new Error('请先连接设备');
    if (chordJob.current) return;
    chordJob.current = true; setChordBusy(true);
    try {
      await flush();
      let current = chordSlotsRef.current;
      if (!current) current = parseChordSlots(await transport.request(CHORD_RULES_GET));
      if (epoch !== connectionEpoch.current || transport !== transportRef.current) return;
      if (!current) throw new Error('14槽尚未完整读取，不能覆盖未读取的和弦');
      if (chordMode === null) throw new Error('请先点击基础/高级切换，确认一键和弦模式');
      const next = updateChordSlots(current, slot, chord, chordMode);
      await transport.batch(chordTableWrite(next));
      if (epoch !== connectionEpoch.current || transport !== transportRef.current) return;
      chordSlotsRef.current = next; setChords(next.map(s => s.chord));
    } finally { chordJob.current = false; setChordBusy(false); }
  },[flush, chordMode]);

  const stopAudition = useCallback(async () => {
    const current = auditionRef.current, transport = transportRef.current, epoch = connectionEpoch.current;
    if (!current) return;
    forgetAudition();
    if (!transport) { auditionHold.current = false; return; }
    auditionHold.current = true;
    try {
      await transport.auditionStop();
      await new Promise(r => setTimeout(r, 300));
    } finally { if (!auditionRef.current) auditionHold.current = false; }
    if (epoch !== connectionEpoch.current || transport !== transportRef.current || auditionRef.current) return;
    // The official app puts its own tempo back after an audition.
    await transport.request(PEDAL_CMD.bpm(current.restoreBpm));
    mergeSettings({ bpm: current.restoreBpm });
  }, [forgetAudition, mergeSettings]);
  stopAuditionRef.current = stopAudition;

  /** Sends a plan and plays it. A newer start or a stop supersedes it. */
  const startAudition = useCallback(async (key: string, plan: AuditionPlan, restoreBpm: number) => {
    const transport = transportRef.current;
    if (!transport) throw new Error('请先连接串口');
    await stopAudition();
    await flush();
    const run = ++auditionRun.current;
    auditionRef.current = { key, kind: plan.kind, parts: plan.parts, restoreBpm, armed: false };
    auditionHold.current = true; setAuditionKey(key);
    try {
      await transport.auditionStart(plan, () => { if (run === auditionRun.current && auditionRef.current) auditionRef.current.armed = true; });
    } catch (e) {
      if (run === auditionRun.current) { forgetAudition(); auditionHold.current = false; }
      throw e;
    }
    if (run !== auditionRun.current) return;
    log('info', `试听开始 ${key}`);
    auditionTimer.current = setInterval(() => { void transport.auditionKeepalive().catch(e => log('err', `试听保活失败: ${String(e)}`)); }, AUDITION_KEEPALIVE_MS);
  }, [flush, forgetAudition, log, stopAudition]);

  /** Full 14-slot rewrite (key change): one 0x80 table + 0x84, device key bytes preserved. */
  const writeChordTable = useCallback(async (table: Chord[]) => {
    const transport = transportRef.current, epoch = connectionEpoch.current;
    if (!transport) throw new Error('请先连接设备');
    if (table.length !== 14) throw new Error('和弦表必须包含14个槽位');
    if (chordJob.current) return false;
    chordJob.current = true; setChordBusy(true);
    try {
      await flush();
      const current = chordSlotsRef.current;
      if (!current) throw new Error('14槽尚未完整读取，不能覆盖未读取的和弦');
      const next = current.map((old, i) => ({ entry: chordEntry(i, table[i] ?? old.chord ?? { letter: 0, acc: 0, attr: 0 }, old.entry[1] ?? 0), chord: { ...(table[i] ?? old.chord ?? { letter: 0, acc: 0, attr: 0 }) } }));
      await transport.batch(chordTableWrite(next));
      if (epoch !== connectionEpoch.current || transport !== transportRef.current) return false;
      chordSlotsRef.current = next; setChords(next.map(s => s.chord));
      return true;
    } finally { chordJob.current = false; setChordBusy(false); }
  }, [flush]);

  /** One guitar-settings command (tap plate, MIDI, MPE); waits for its ACK. */
  const request = useCallback(async (commands: Command[]) => {
    const transport = transportRef.current;
    if (!transport) throw new Error('请先连接设备');
    const epoch = connectionEpoch.current;
    await flush();
    for (const command of commands) {
      await transport.request(command);
      if (epoch !== connectionEpoch.current || transport !== transportRef.current) return;
      const patch = acknowledgedPatch(command); if (patch) mergeSettings(patch);
    }
  },[flush,mergeSettings]);

  /** One explicit GET on the shared queue; never flushes pending writes. The caller decodes the reply. */
  const query = useCallback(async (command: Command) => {
    const transport = transportRef.current, epoch = connectionEpoch.current;
    if (!transport) throw new Error('请先连接设备');
    const data = await transport.request({...command, read:true, flags:0x40});
    if (epoch !== connectionEpoch.current || transport !== transportRef.current) throw new Error('串口已断开');
    return data;
  }, []);

  const readToneSlotConfig = useCallback(async(command: Command) => {
    const transport=transportRef.current, epoch=connectionEpoch.current;
    if(!transport || !command.read) throw new Error('请先连接设备');
    const bytes=await transport.request(command);
    if(epoch!==connectionEpoch.current || transport!==transportRef.current) throw new Error('连接已变化，丢弃槽位回读');
    return Array.from(bytes);
  },[]);

  /** Switches the guitar to preset slot 1~20 (0x03/0xEB) and reads its names: zh 0x03/0xEE, en 0x12/0x55 (skipped when askEn is false). */
  const selectToneSlot = useCallback(async(slot: number, askEn = true) => {
    const transport=transportRef.current, epoch=connectionEpoch.current;
    if(!transport) throw new Error('请先连接设备');
    const live=()=>epoch===connectionEpoch.current && transport===transportRef.current;
    await flush();
    const toneVersion=++toneReportVersion.current;
    await transport.request({cmd:0xEB,payload:new Uint8Array([slot])});
    // Give the firmware time to load the slot before asking for its names.
    await new Promise(r=>setTimeout(r,TONE_SLOT_SETTLE_MS));
    if(!live()) throw new Error('连接已变化，取消槽位读取');
    let zh:string|null=null, en:string|null=null, enOk=askEn;
    try {zh=parsePresetName(Array.from(await transport.request({op:3,cmd:0xEE,payload:new Uint8Array([0]),read:true,flags:0x40})));} catch(e) {if(!live()) throw e;}
    if(askEn) try {en=parsePresetName(Array.from(await transport.request({op:0x12,cmd:0x55,payload:new Uint8Array([0]),read:true,flags:0x40})));} catch(e) {if(!live()) throw e; enOk=false;}
    if(live() && toneVersion===toneReportVersion.current) {mergeSettings({toneSlot:slot,toneNameZh:zh ?? '',toneNameEn:en ?? ''});setLiveToneName(zh || en || null);}
    log('info',`音色槽 ${slot}: ${zh ?? '名称未返回'}${en?` / ${en}`:''}`);
    return {zh,en,enOk};
  },[flush,log,mergeSettings]);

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

  const writeResource = useCallback(async (commands: Command[], flash: boolean, progress: (done: number, total: number) => void) => {
    const transport = transportRef.current; if (!transport) throw new Error('请先连接串口');
    await flush();
    await transport.resource(commands, flash, progress);
  }, [flush]);

  const writeBytes = useCallback(async (bytes: Uint8Array) => {
    if (otaRef.current) throw new Error(UPGRADING);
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

  /**
   * Whole-guitar firmware upgrade. Pending edits are finished first, then the session takes the port;
   * DATA frames stay out of the on-screen log. The guitar reboots when done, so the port is closed.
   */
  const upgradeFirmware = useCallback(async (pkg: FirmwarePackage, onProgress: (p: OtaProgress) => void, onSession: (cancel: () => boolean) => void) => {
    const transport = transportRef.current, client = clientRef.current;
    if (!transport || !client) throw new Error('请先连接串口');
    if (otaRef.current) throw new Error(UPGRADING);
    await flush();
    await transport.sequence([], async () => {});
    await client.idle();
    let stage = '', tenth = -1;
    const session = new OtaSession(async bytes => {
      if (window.__JUCE__) await nativeCall('serialWrite', Array.from(bytes));
      else { const w = writerRef.current; if (!w) throw new Error('串口已断开'); await w.write(bytes); }
    }, p => {
      const decile = p.packets ? Math.floor(p.packet * 10 / p.packets) : 0;
      if (p.stage !== stage || (p.stage === 'transfer' && decile !== tenth)) log('info', `固件升级 ${p.stage} ${p.packet}/${p.packets} ${p.percent}%`);
      stage = p.stage; tenth = decile;
      onProgress(p);
    });
    otaRef.current = session;
    onSession(() => session.cancel());
    // The desktop host refuses to close its window while this is set.
    if (window.__JUCE__) void nativeCall('setBusy', true).catch(() => undefined);
    log('info', `固件升级开始：${pkg.data.length} 字节 CRC32 ${pkg.crc.toString(16).padStart(8, '0').toUpperCase()}`);
    try {
      await session.run(pkg);
      log('info', '固件升级成功，琴正在重启');
    } catch (e) {
      log('err', `固件升级未完成：${(e as Error).message}${(e as { detail?: string }).detail ?? ''}`);
      throw e;
    } finally {
      otaRef.current = null;
      if (window.__JUCE__) void nativeCall('setBusy', false).catch(() => undefined);
    }
    await disconnect();
  }, [flush, log, disconnect]);

  useEffect(() => { if (!connected) { setMusicModeState(null); forgetAudition(); auditionHold.current = false; } }, [connected, forgetAudition]);
  useEffect(() => () => {
    if (auditionTimer.current) clearInterval(auditionTimer.current);
    chainQueue.current?.cancel();
    if (flushTimer.current) clearTimeout(flushTimer.current);
    transportRef.current?.abort();
    clientRef.current?.close();
  }, []);

  return { auditionKey, startAudition, stopAudition, fretMap, stringPulse, supported, connected, logs, connect, disconnect, send, clearLogs, log, readDevice, readToneEffects, switchToneSlot, syncing, musicMode, setMusicMode, storeToGuitar, writeResource, request, query, debugGet, readToneSlotConfig, selectToneSlot, writeRaw, guitarSettings, liveToneName, toneRevision, chords, writeChords, writeChordTable, chordMode, chordBusy, setChordMode, serialPorts, serialPort, setSerialPort, scanSerial, applyScene, flushSlots: flush, commitChain, syncProgress, finishInitialSync, reportScan, upgradeFirmware };
}
