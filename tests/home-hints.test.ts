import { expect, test } from 'bun:test';
import { homeHintsReady } from '../src/lib/homeHints';

test('Offline has no location hints even if a previous sync reached full colour', () => {
  expect(homeHintsReady(false, 1, false)).toBe(false);
});
test('Location hints require serial connection and complete colour sync', () => {
  expect(homeHintsReady(true, 0.9, false)).toBe(false);
  expect(homeHintsReady(true, 1, false)).toBe(true);
});
test('Disconnect immediately silences hints during the colour fade', () => {
  expect(homeHintsReady(true, 1, true)).toBe(false);
});