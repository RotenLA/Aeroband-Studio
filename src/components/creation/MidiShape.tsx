import { ARP_CODE, BASS_LANE, BASS_PITCH_LANE, BASS_ROOT, DRUM_LANES, STRING_NOTES, fretMuteAt, fretStepAt, type Cell, type TrackId } from '@/lib/creation';

const FAMILY_Y: Readonly<Record<string, number>> = { cymbal: 0, hat: 14, tom: 28, snare: 42, kick: 56 };

/** A miniature piano roll of one cell: where the notes sit and how long they are, not how loud. */
export function MidiShape({ track, cell, from = 0, steps }: { track: TrackId; cell: Cell | undefined; from?: number; steps: number }) {
  const marks: { key: string; x: number; y: number; w: number; h: number; kind: string }[] = [];
  const add = (kind: string, x: number, y: number, w: number, h: number, voice = '') => marks.push({ key: `${kind}:${voice}:${x}:${y}`, x, y, w, h, kind });
  for (let i = 0; i < steps; i++) {
    const step = from + i;
    if (track === 'rhythm') {
      // Drums by instrument family, cymbals on top and kick lowest; bass below them, higher pitch higher up, drawn at its length.
      DRUM_LANES.forEach(lane => { if (cell?.[lane.id]?.[step]) add('drum', i, FAMILY_Y[lane.group] ?? 56, 0.85, 9, lane.id); });
      const length = cell?.[BASS_LANE.id]?.[step] ?? 0;
      if (length) {
        const pitch = cell?.[BASS_PITCH_LANE]?.[step] || BASS_ROOT;
        add('bass', i, 72 + (72 - Math.max(36, Math.min(72, pitch))) * 0.6, Math.max(0.85, Math.min(length, steps - i) - 0.15), 6);
      }
      continue;
    }
    // Technique parts: six string rows, string 1 on top.
    const x = fretStepAt(cell, step);
    if (x) {
      if (x.note === ARP_CODE) STRING_NOTES.forEach((_, k) => { if (x.arp?.[k]) add('pluck', i + (x.up ? 5 - k : k) * 0.12, (5 - k) * 15, 0.55, 9); });
      else {
        const string = STRING_NOTES.indexOf(x.note as typeof STRING_NOTES[number]);
        if (string >= 0) add('pluck', i, (5 - string) * 15, 0.85, 9);
        else if (x.note <= 3) add(x.note === 0 ? 'down' : x.note === 2 ? 'up' : 'muted', i + 0.2, 0, 0.45, x.note === 1 || x.note === 3 ? 48 : 84);
        else add('hit', i, 88, 0.85, 7);
      }
    }
    if (fretMuteAt(cell, step)) add('mute', i, 97, 1, 3);
  }
  return <svg className="crt-shape" viewBox={`0 0 ${steps} 100`} preserveAspectRatio="none" aria-hidden="true">
    {Array.from({ length: Math.floor((steps - 1) / 4) }, (_, i) => <line key={i} x1={(i + 1) * 4} x2={(i + 1) * 4} y1="0" y2="100" />)}
    {marks.map(m => <rect key={m.key} className={m.kind} x={m.x} y={m.y} width={m.w} height={m.h} />)}
  </svg>;
}
