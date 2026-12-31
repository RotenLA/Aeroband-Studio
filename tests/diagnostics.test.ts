import { test, expect } from 'bun:test';
import { diagLog, installDiagnostics, openLogFolder } from '../src/lib/diagnostics';

type Call = { name: string; params: unknown[] };
const calls: Call[] = [];
const pageListeners = new Map<string, (e: unknown) => void>();
const host = { backend: {
  addEventListener: () => undefined,
  emitEvent: (_: string, data: unknown) => { calls.push(data as Call); },
} };
const win = { innerWidth: 1400, innerHeight: 950, devicePixelRatio: 2, addEventListener: (name: string, fn: (e: unknown) => void) => { pageListeners.set(name, fn); } } as Record<string, unknown>;
(globalThis as unknown as { window: unknown }).window = win;
Object.defineProperty(globalThis, 'navigator', { value: { userAgent: 'TestKit/16.4', language: 'zh-CN' }, configurable: true });
const lines = () => calls.filter(c => c.name === 'diagLog').map(c => String(c.params[0]));

test('in a browser nothing is recorded and nothing throws', () => {
  diagLog('info hello');
  installDiagnostics();
  expect(calls).toEqual([]);
  expect(pageListeners.size).toBe(0);
});

test('in the desktop host lines reach the diagnostic file, capped at 4000 characters', () => {
  win['__JUCE__'] = host;
  diagLog('err 请求超时');
  diagLog('x'.repeat(9000));
  expect(lines()[0]).toBe('err 请求超时');
  expect(lines()[1]?.length).toBe(4000);
});

test('installing records the web engine once and forwards uncaught page errors', () => {
  calls.length = 0;
  installDiagnostics();
  installDiagnostics();
  expect(lines().length).toBe(1);
  expect(lines()[0]).toContain('TestKit/16.4');
  pageListeners.get('error')?.({ message: 'boom', filename: 'app.js', lineno: 3, colno: 9, error: new TypeError('boom') });
  pageListeners.get('unhandledrejection')?.({ reason: new Error('late failure') });
  pageListeners.get('unhandledrejection')?.({ reason: 'plain text' });
  expect(lines()[1]).toContain('error boom @ app.js:3:9');
  expect(lines()[1]).toContain('TypeError: boom');
  expect(lines()[2]).toContain('unhandled rejection Error: late failure');
  expect(lines()[3]).toBe('unhandled rejection plain text');
});

test('opening the log folder calls the fixed native endpoint without path arguments', () => {
  calls.length = 0; win['__JUCE__'] = host;
  void openLogFolder();
  expect(calls).toEqual([expect.objectContaining({name:'openLogFolder',params:[]})]);
});
