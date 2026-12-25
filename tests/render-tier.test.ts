import { describe, expect, test } from 'bun:test';
import { classifyRenderer } from '../src/lib/renderTier';

describe('graphics tier', () => {
  test('discrete GPUs get full effects', () => {
    expect(classifyRenderer('ANGLE (NVIDIA, NVIDIA GeForce RTX 5090 Direct3D11)', false)).toBe('high');
    expect(classifyRenderer('ANGLE (NVIDIA, NVIDIA GeForce RTX 4060 Laptop GPU)', false)).toBe('high');
  });
  test('integrated or software rendering gets the lite path', () => {
    expect(classifyRenderer('Intel(R) Iris(TM) Plus Graphics 655', false)).toBe('lite');
    expect(classifyRenderer('Google SwiftShader', false)).toBe('lite');
    expect(classifyRenderer('ANGLE (NVIDIA RTX 4060)', true)).toBe('lite');
  });
});

test('automatic detection ignores a previously saved manual lite preference', async () => {
  const originalDocument = globalThis.document;
  const originalStorage = globalThis.localStorage;
  let result: unknown;
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: { getItem: () => { throw new Error('Manual preference must not be read'); } } });
  Object.defineProperty(globalThis, 'document', { configurable: true, value: {
    createElement: () => ({ getContext: () => ({ getExtension: () => null, getParameter: () => 'NVIDIA RTX 4060' }) }),
    documentElement: { classList: { toggle: (_name: string, enabled: boolean) => { result = enabled; } } },
  } });
  try {
    const { initRenderTier } = await import('../src/lib/renderTier');
    expect(await initRenderTier()).toBe('high');
    expect(result).toBe(false);
  } finally {
    Object.defineProperty(globalThis, 'document', { configurable: true, value: originalDocument });
    Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: originalStorage });
  }
});
