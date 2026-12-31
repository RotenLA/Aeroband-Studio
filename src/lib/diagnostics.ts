import { hasNativeHost, nativeCall } from './nativeSerial';

const LIMIT = 4000;
let installed = false;

/** Opens only the host's fixed diagnostic directory; no user-supplied path is accepted. */
export async function openLogFolder() {
  if (!hasNativeHost()) throw new Error('仅桌面端可打开日志文件夹');
  await nativeCall('openLogFolder');
}

/** Adds a line to the desktop host's diagnostic file. Does nothing in a browser; logging can never fail the caller. */
export function diagLog(text: string) {
  if (!hasNativeHost()) return;
  nativeCall('diagLog', text.length > LIMIT ? text.slice(0, LIMIT) : text).catch(() => undefined);
}

const describe = (e: unknown) => e instanceof Error ? `${e.name}: ${e.message}${e.stack ? `\n${e.stack}` : ''}` : String(e);

/** Once per page: records the web engine and forwards uncaught page errors to the diagnostic file. */
export function installDiagnostics() {
  if (installed || !hasNativeHost()) return;
  installed = true;
  diagLog(`env ${navigator.userAgent} · ${window.innerWidth}x${window.innerHeight} dpr=${window.devicePixelRatio} lang=${navigator.language}`);
  window.addEventListener('error', e => diagLog(`error ${e.message} @ ${e.filename}:${e.lineno}:${e.colno}${e.error ? `\n${describe(e.error)}` : ''}`));
  window.addEventListener('unhandledrejection', e => diagLog(`unhandled rejection ${describe(e.reason)}`));
}
