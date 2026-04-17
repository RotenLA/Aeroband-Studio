import { useCallback, useEffect, useRef, useState } from "react";

// Minimal Web Serial API typings (Chrome/Edge)
type SerialPortLike = {
  open: (opts: { baudRate: number }) => Promise<void>;
  close: () => Promise<void>;
  readable: ReadableStream<Uint8Array> | null;
  writable: WritableStream<Uint8Array> | null;
};

declare global {
  interface Navigator {
    serial?: {
      requestPort: () => Promise<SerialPortLike>;
      getPorts: () => Promise<SerialPortLike[]>;
    };
  }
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
  const [logs, setLogs] = useState<LogEntry[]>([]);
  const portRef = useRef<SerialPortLike | null>(null);
  const writerRef = useRef<WritableStreamDefaultWriter<Uint8Array> | null>(null);
  const readerRef = useRef<ReadableStreamDefaultReader<Uint8Array> | null>(null);
  const readLoopRef = useRef<Promise<void> | null>(null);
  const idRef = useRef(0);

  useEffect(() => {
    setSupported(typeof navigator !== "undefined" && !!navigator.serial);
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
    const decoder = new TextDecoder();
    let buf = "";
    try {
      while (true) {
        const { value, done } = await reader.read();
        if (done) break;
        if (value) {
          buf += decoder.decode(value, { stream: true });
          // emit lines
          let idx;
          while ((idx = buf.search(/\r\n|\n|\r/)) !== -1) {
            const line = buf.slice(0, idx);
            buf = buf.slice(idx + (buf.startsWith("\r\n", idx) ? 2 : 1));
            if (line.length) log("rx", line);
          }
        }
      }
    } catch (e) {
      log("err", `Read error: ${(e as Error).message}`);
    } finally {
      try {
        reader.releaseLock();
      } catch {
        /* noop */
      }
    }
  }, [log]);

  const connect = useCallback(
    async (baudRate: number) => {
      if (!navigator.serial) {
        log("err", "Web Serial API not supported. Use Chrome/Edge desktop.");
        return;
      }
      try {
        const port = await navigator.serial.requestPort();
        await port.open({ baudRate });
        portRef.current = port;
        if (port.writable) writerRef.current = port.writable.getWriter();
        setConnected(true);
        log("info", `Connected @ ${baudRate} baud`);
        readLoopRef.current = startReadLoop();
      } catch (e) {
        log("err", `Connect failed: ${(e as Error).message}`);
      }
    },
    [log, startReadLoop],
  );

  const disconnect = useCallback(async () => {
    try {
      if (writerRef.current) {
        try {
          await writerRef.current.close();
        } catch {
          /* noop */
        }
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
        await portRef.current.close();
        portRef.current = null;
      }
      setConnected(false);
      log("info", "Disconnected");
    } catch (e) {
      log("err", `Disconnect failed: ${(e as Error).message}`);
    }
  }, [log]);

  // Send a command. MATLAB writeline appends terminator; configureTerminator was CR/LF.
  const send = useCallback(
    async (command: string) => {
      log("tx", command);
      const writer = writerRef.current;
      if (!writer) return; // offline mode: just log
      try {
        const enc = new TextEncoder();
        await writer.write(enc.encode(command + "\r\n"));
      } catch (e) {
        log("err", `Write failed: ${(e as Error).message}`);
      }
    },
    [log],
  );

  return { supported, connected, logs, connect, disconnect, send, clearLogs, log };
}
