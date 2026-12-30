import { expect, test } from 'bun:test';
import { part1Chain, readStylePart1 } from '../src/lib/stylePart1';
import type { Command } from '../src/lib/protocol/xmos';

// Beginner mode: the tone card follows style part 1. Reverb bytes are the captured real slot reply.
const REVERB = [0, 20, 82, 24, 128, 0, 255, 4, 0, 96, 128];
const answer = (c: Command) => Uint8Array.from(c.cmd === 0x31 ? [0, ...Buffer.from('GA001')] : c.payload[0] === 0 ? REVERB : [c.payload[0]!, 0]);

test('part 1 is read from the guitar and drawn as the chain', async () => {
  const sent: number[] = [];
  const tone = (await readStylePart1(async c => { expect(c.read).toBe(true); sent.push(c.cmd); return answer(c); }))!;
  expect(sent).toEqual([0x31, 0x3b, 0x3b, 0x3b, 0x3b, 0x3b]);
  expect(tone.timbre).toBe('GA001');
  const chain = part1Chain(tone);
  expect(chain.order).toEqual([7]);
  expect(chain.active[7]).toBe('reverb_t1');
});

test('a guitar that only acknowledges gives no part 1, and no part 1 draws an empty chain', async () => {
  expect(await readStylePart1(async () => Uint8Array.of(0))).toBeNull();
  expect(part1Chain(null).order).toEqual([]);
});
