import { expect, test } from 'bun:test';
import { createDraft, setStep } from '../src/lib/creation';
import { auditionPlan, auditionRemaining, hardwareCommands } from '../src/lib/creationHardware';
import { ResourceSessionTransport } from '../src/lib/protocol/resource-session';
import type { ProtocolClient } from '../src/lib/protocol/client';
import type { Command } from '../src/lib/protocol/xmos';
import { FACTORY_FX, FACTORY_TONES } from '../src/config/factoryPresets';
import { buildHexCommands, factoryTonePresets, parseHexCommands } from '../src/components/PresetBar';
import { validTimbre } from '../src/lib/presetPolicy';

const hex = (c: Command) => [c.op ?? 3, c.cmd, ...c.payload].map(b => b.toString(16).padStart(2, '0')).join(' ');
const drum = () => setStep(createDraft(), 'rhythm', 'verse', 'd36', 0, 96);

test('factory sheet: 14 tone presets and 5 effects presets, each effects chain readable and re-exported byte for byte', () => {
  expect(FACTORY_TONES).toHaveLength(14);
  expect(FACTORY_FX.map(p => p.name)).toEqual(['轻混响', '经典合唱', '轻过载1', '现代失真3', '现代失真2']);
  const tones = factoryTonePresets();
  for (const [i, tone] of tones.entries()) {
    expect(validTimbre(tone.timbre)).toBe(true);
    const sheet = [...FACTORY_FX.find(p => p.name === FACTORY_TONES[i]!.fx)!.commands];
    // The sheet's distortion Gain byte 0x80 is above the firmware maximum 64, so the app's 0..255 rule sends 0x20.
    if (FACTORY_TONES[i]!.fx === '现代失真3') sheet[0] = '00 09 20 58 98 CA 71 3E 00';
    if (FACTORY_TONES[i]!.fx === '现代失真2') sheet[1] = '01 06 20 5E 8C B5 50 6B 00';
    expect(buildHexCommands(tone, 'tile1')).toEqual(sheet);
  }
  for (const fx of FACTORY_FX) expect(() => parseHexCommands(fx.commands, 'tile1')).not.toThrow();
});

test('drum audition matches the recorded official flow and never names or saves the disc', () => {
  const plan = auditionPlan({ kind: 'drum', draft: drum(), tone: null }, { type: 'whole' })!;
  expect(plan.play.map(hex)).toEqual(['03 1c 00 01', '03 1e 00 01']);
  expect(plan.stop.map(hex)).toEqual(['03 1e 00 00', '03 1c 00 00']);
  expect(plan.data.some(c => [0xe0, 0xe3, 0xe5, 0xe8].includes(c.cmd) || c.op === 0x12)).toBe(false);
});

test('style audition plays only the chosen part and waits for each enabled part to report its end', () => {
  const d = setStep(drum(), 'part2', 'pick', 'fn', 0, 1);
  d.tones.part2Pick = 'KA000'; d.sourceRhythm = {};
  const all = auditionPlan({ kind: 'style', draft: d, tone: null }, { type: 'cell', track: 'rhythm', section: 'verse' })!;
  expect(all.parts).toBe(16);
  expect(all.play.map(hex)).toEqual(['03 2c 10', '03 2e 01']);
  expect(auditionRemaining('style', 0b10100, { op: 3, cmd: 0x2b, payload: [16] })).toBe(0b10000);
  expect(auditionRemaining('style', 0b10000, { op: 3, cmd: 0x2b, payload: [18] })).toBe(0);
  expect(auditionRemaining('drum', 1, { op: 3, cmd: 0x0f, payload: [3] })).toBe(0);
  expect(auditionRemaining('drum', 1, { op: 3, cmd: 0x27, payload: [0] })).toBe(1);
});

test('the session closes with stop, RESTORE and END2, also when another write needs the guitar', async () => {
  const sent: string[] = [];
  const client = { request: async (c: Command) => { sent.push(hex(c)); return new Uint8Array([0]); } } as unknown as ProtocolClient;
  const transport = new ResourceSessionTransport(client, () => {}, { afterStart: 0, between: 0, beforeEnd2: 0, cooldown: 0, retry: 0 });
  let closed = 0; transport.onAuditionClosed = () => { closed++; };
  const plan = auditionPlan({ kind: 'drum', draft: drum(), tone: null }, { type: 'whole' })!;
  await transport.auditionStart(plan);
  expect(sent[0]).toBe('12 20 00 01 01 01');
  expect(sent.slice(-3)).toEqual(['12 20 00 03 01 01', '03 1c 00 01', '03 1e 00 01']);
  sent.length = 0;
  await transport.resource(hardwareCommands({ cfgId: 150001, kind: 'drum', draft: drum(), nameZh: 'a', nameEn: 'a', tone: null }), false);
  expect(sent.slice(0, 5)).toEqual(['03 1e 00 00', '03 1c 00 00', '12 20 00 04 01 01', '12 20 00 00 01 01', '12 20 00 01 00 02']);
  expect(closed).toBe(1);
});
