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
