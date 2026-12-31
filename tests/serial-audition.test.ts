import { expect, test } from 'bun:test';
import { createDraft, setStep } from '../src/lib/creation';
import { auditionPlan, auditionRemaining, hardwareCommands } from '../src/lib/creationHardware';
import { ResourceSessionTransport } from '../src/lib/protocol/resource-session';
import type { ProtocolClient } from '../src/lib/protocol/client';
import type { Command } from '../src/lib/protocol/xmos';
import { FACTORY_FX, FACTORY_TONES } from '../src/config/factoryPresets';
import { buildHexCommands, correctFactoryCopies, factoryTonePresets, parseHexCommands } from '../src/components/PresetBar';
import { validTimbre } from '../src/lib/presetPolicy';

const hex = (c: Command) => [c.op ?? 3, c.cmd, ...c.payload].map(b => b.toString(16).padStart(2, '0')).join(' ');
const drum = () => setStep(createDraft(), 'rhythm', 'verse', 'd36', 0, 96);

// The sheet predates the ranges: amp/dist Gain 255 -> 64, amp/dist/cab level and volume 255 -> 127.
const SCALED: Record<string, Record<number, string>> = {
  '轻过载1': { 0: '00 0A 00 B5 0D 00' },
  '现代失真3': { 0: '00 09 20 58 98 CA 71 1F 00', 1: '01 10 00 0C' },
  '现代失真2': { 0: '00 0A 03 69 23 00', 1: '01 06 20 5E 8C B5 28 6B 00', 2: '02 0E 00 0C' },
};

test('factory sheet: 14 tone presets and 5 effects presets, each effects chain readable and re-exported byte for byte', () => {
  expect(FACTORY_TONES).toHaveLength(14);
  expect(FACTORY_FX.map(p => p.name)).toEqual(['轻混响', '经典合唱', '轻过载1', '现代失真3', '现代失真2']);
  const tones = factoryTonePresets();
  for (const [i, tone] of tones.entries()) {
    expect(validTimbre(tone.timbre)).toBe(true);
    const sheet = [...FACTORY_FX.find(p => p.name === FACTORY_TONES[i]!.fx)!.commands];
    for (const [slot, row] of Object.entries(SCALED[FACTORY_TONES[i]!.fx] ?? {})) sheet[Number(slot)] = row;
    expect(buildHexCommands(tone, 'tile1')).toEqual(sheet);
  }
  for (const fx of FACTORY_FX) expect(() => parseHexCommands(fx.commands, 'tile1')).not.toThrow();
});

test('an untouched unscaled factory copy is corrected, an edited one is kept', () => {
  const tone = factoryTonePresets().find(p => p.name === '经典失真')!;
  const sheet = FACTORY_FX.find(p => p.name === '现代失真3')!.commands;
  const unscaled = { ...tone, commands: tone.commands!.map(c => c.includes(' 0 0 9 32 ') ? c.replace(/ 31 0$/, ' 62 0') : c.replace(/ 0 1 16 0 12$/, ' 0 1 16 0 25')) };
  expect(buildHexCommands(unscaled, 'tile1')[0]).toBe('00 09 20 58 98 CA 71 3E 00');
  expect(buildHexCommands(unscaled, 'tile1').slice(1)).toEqual(sheet.slice(1));
  expect(buildHexCommands(correctFactoryCopies([unscaled], 'tone')[0]!, 'tile1')).toEqual(buildHexCommands(tone, 'tile1'));
  const edited = { ...unscaled, commands: unscaled.commands.map(c => c.replace(/ 62 0$/, ' 50 0')) };
  expect(correctFactoryCopies([edited], 'tone')[0]).toBe(edited);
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
  const one = auditionPlan({ kind: 'style', draft: d, tone: null }, { type: 'cell', track: 'part2', section: 'pick' })!;
  expect(one.parts).toBe(4);
  expect(one.data.filter(c => [0x3d, 0x3e, 0x3f].includes(c.cmd)).every(c => c.payload[0] === 16)).toBe(true);
  expect(one.data.filter(c => ![0x3d, 0x3e, 0x3f].includes(c.cmd)).map(hex)).toEqual(['03 32 01 ff 4b 41 30 30 30']);
  expect(one.play.map(hex)).toEqual(['03 2c 04', '03 2e 01']);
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

test('the guitar has no single-section drum audition, in either kind of disc', () => {
  for (const kind of ['drum', 'style'] as const) expect(auditionPlan({ kind, draft: drum(), tone: null }, { type: 'cell', track: 'rhythm', section: 'verse' })).toBeNull();
});

test('part 1 effects travel inside the audition upload, before END1', async () => {
  const fx = Array.from({ length: 5 }, (_, slot) => Uint8Array.from([slot, 0, ...Array<number>(20).fill(0)]));
  const d = drum(); d.tones.part1 = 'x';
  const sent: string[] = [];
  const client = { request: async (c: Command) => { sent.push(hex(c)); return new Uint8Array([0]); } } as unknown as ProtocolClient;
  const transport = new ResourceSessionTransport(client, () => {}, { afterStart: 0, between: 0, beforeEnd2: 0, cooldown: 0, retry: 0 });
  await transport.auditionStart(auditionPlan({ kind: 'style', draft: d, tone: { timbre: 'GA000', fx } }, { type: 'whole' })!);
  const end1 = sent.indexOf('12 20 00 03 01 01');
  expect(sent.map((s, i) => s.startsWith('03 3a ') ? i < end1 : null).filter(v => v !== null)).toEqual([true, true, true, true, true]);
});

test('a not-ready answer is sent again, any other refusal ends the audition', async () => {
  const plan = auditionPlan({ kind: 'drum', draft: drum(), tone: null }, { type: 'whole' })!;
  const run = async (code: string, times: number) => {
    let left = times, tries = 0;
    const client = { request: async (c: Command) => { if (hex(c) === '03 1e 00 01') { tries++; if (left-- > 0) throw new Error(code); } return new Uint8Array([0]); } } as unknown as ProtocolClient;
    const transport = new ResourceSessionTransport(client, () => {}, { afterStart: 0, between: 0, beforeEnd2: 0, cooldown: 0, retry: 0 });
    const ok = await transport.auditionStart(plan).then(() => true, () => false);
    return { ok, tries };
  };
  expect(await run('ACK=09 ERR_NOT_READY', 2)).toEqual({ ok: true, tries: 3 });
  expect(await run('ACK=09 ERR_NOT_READY', 99)).toEqual({ ok: false, tries: 6 });
  expect(await run('ACK=03 ERR_INVALID_PARAM', 1)).toEqual({ ok: false, tries: 1 });
});

 test('single part 1 audition does not upload sibling patterns, drum tones or unrelated parts', () => {
  const d = setStep(drum(), 'part1', 'strum', 'fn', 0, 2); d.tones.part1 = 'saved';
  const fx = Array.from({length:5}, (_,slot) => Uint8Array.from([slot,0,...Array<number>(20).fill(0)]));
  const p = auditionPlan({kind:'style', draft:d, tone:{timbre:'GA000',fx}}, {type:'cell',track:'part1',section:'strum'})!;
  expect(p.data.filter(c => [0x3d,0x3e,0x3f].includes(c.cmd)).map(c=>c.payload[0])).not.toHaveLength(0);
  expect(p.data.filter(c => [0x3d,0x3e,0x3f].includes(c.cmd)).every(c=>c.payload[0]===15)).toBe(true);
  expect(p.data.filter(c=>c.cmd===0x3a)).toHaveLength(5);
  expect(p.data.filter(c=>[0x32,0x34,0x36,0x38].includes(c.cmd))).toHaveLength(0);
});
