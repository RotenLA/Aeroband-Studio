import { test, expect } from 'bun:test';
import { stringFadeMs } from '../src/components/home/PerformanceGlow';

test('right-hand velocity 1..127 fades linearly from 0.5 to 3 seconds', () => {
  expect(stringFadeMs(1)).toBe(500);
  expect(stringFadeMs(64)).toBe(1750);
  expect(stringFadeMs(127)).toBe(3000);
  for (let velocity = 2; velocity <= 127; velocity++) {
    expect(stringFadeMs(velocity)).toBeGreaterThan(stringFadeMs(velocity - 1));
  }
});
