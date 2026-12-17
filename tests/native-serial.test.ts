import { test, expect } from 'bun:test';
import { beginNativeSerialSession, endNativeSerialSession } from '../src/lib/nativeSerial';

// Minimal stand-in for the desktop host's event bridge.
const listeners = new Map<string, ((d: unknown) => void)[]>();
(globalThis as unknown as { window: unknown }).window = { __JUCE__: { backend: {
  addEventListener: (name: string, fn: (d: unknown) => void) => { listeners.set(name, [...(listeners.get(name) ?? []), fn]); },
  emitEvent: () => undefined,
} } };
const fire = (name: string, data: unknown) => (listeners.get(name) ?? []).forEach(fn => fn(data));

test('pushed bytes reach only the connection that is open now', () => {
  const got: number[][] = [];
  const first = beginNativeSerialSession(b => got.push([...b]), () => undefined);
  fire('serialData', { id: first, bytes: [0x5a, 1, 2] });
  const second = beginNativeSerialSession(b => got.push([...b]), () => undefined);
  expect(second).not.toBe(first);
  fire('serialData', { id: first, bytes: [9, 9] });       // late bytes of the previous connection
  fire('serialData', { id: second, bytes: [3] });
  fire('serialData', { id: second });                      // malformed event
  expect(got).toEqual([[0x5a, 1, 2], [3]]);
  expect(listeners.get('serialData')?.length).toBe(1);     // one permanent bridge listener, never stacked
});

test('a drop is reported once with the host reason, then the connection is silent', () => {
  const got: number[][] = [], reasons: string[] = [];
  const id = beginNativeSerialSession(b => got.push([...b]), r => reasons.push(r));
  fire('serialClosed', { id: id + 1, reason: 'other connection' });
  expect(reasons).toEqual([]);
  fire('serialClosed', { id, reason: '串口断开：设备节点已消失' });
  fire('serialClosed', { id, reason: 'again' });
  fire('serialData', { id, bytes: [1] });
  expect(reasons).toEqual(['串口断开：设备节点已消失']);
  expect(got).toEqual([]);
});

test('ending a connection stops delivery without reporting a drop', () => {
  const got: number[][] = [], reasons: string[] = [];
  const id = beginNativeSerialSession(b => got.push([...b]), r => reasons.push(r));
  endNativeSerialSession(id);
  fire('serialData', { id, bytes: [1] });
  fire('serialClosed', { id, reason: 'x' });
  expect(got).toEqual([]); expect(reasons).toEqual([]);
});
