import { test, expect } from 'bun:test';
import { fitPanel, isZoomKey } from '../src/lib/viewportSafety';
import { buildPacket, defaultParams, parseRightHand } from '../src/lib/ag2Curve';
import { sceneSteps, defaultScene } from '../src/lib/guitarScene';
test('zoom shortcuts blocked but ordinary typing and app shortcuts retained', () => {
  for (const key of ['+', '=', '-', '_', '0']) {
    expect(isZoomKey({ key, ctrlKey: true, metaKey: false })).toBe(true);
    expect(isZoomKey({ key, ctrlKey: false, metaKey: true })).toBe(true);
    expect(isZoomKey({ key, ctrlKey: false, metaKey: false })).toBe(false);
  }
  expect(isZoomKey({ key: 'c', ctrlKey: true, metaKey: false })).toBe(false);
});
test('panel automatically moves inside the viewport without resizing its controls', () => {
  expect(fitPanel(1000, 600, 440, 600, 1280, 900)).toEqual({ left: 828, top: 288 });
  expect(fitPanel(-50, -20, 340, 300, 1280, 900)).toEqual({ left: 12, top: 12 });
});
test('pluck sensitivity accepts 1..100, never zero on writes', () => {
  for (const pluck of [1, 100]) expect(() => buildPacket({ ...defaultParams(), pluck })).not.toThrow();
  for (const pluck of [0, 101]) expect(() => buildPacket({ ...defaultParams(), pluck })).toThrow();
});
test('legacy firmware zero sensitivity preserves the entire read at minimum 1', () => {
  const bytes = buildPacket(defaultParams()); bytes[4] = 0;
  expect(parseRightHand(bytes)?.pluck).toBe(1);
  expect(parseRightHand(bytes)?.strings).toEqual(defaultParams().strings);
});
test('legacy scene zero clamps on send and obsolete mute field never sends DB', () => {
  const scene = defaultScene(); scene.curve.pluck = 0; scene.muteEnabled = true;
  const cmds = sceneSteps(scene).flatMap(s => s.command ? [s.command] : []);
  expect(cmds.some(c => c.cmd === 0xDB)).toBe(false);
  expect(cmds.at(-1)?.payload[4]).toBe(1);
});
test('full content height moves a capped panel up instead of keeping its truncated position', () => {
  expect(fitPanel(900, 460, 210, 594, 1280, 900)).toEqual({ left: 900, top: 294 });
});
test('a panel taller than the screen starts at the safe top edge', () => {
  expect(fitPanel(100, 300, 440, 700, 1280, 550)).toEqual({ left: 100, top: 12 });
});
