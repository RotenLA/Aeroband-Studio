#!/usr/bin/env python3
"""Keep every delivered disc within the hardware rhythm limit (500 txt rows per drum file).

Run after build-drum-discs.py / build-bass-tracks.py / restore-drum-entries.py. Idempotent.
Order: shorten 8-bar loops to 4 bars (bridge, chorus, verse, only as far as needed), then thin the busiest
cymbal/percussion/ghost-snare voice of the loops; kick, clap and accented snare are never touched and no
velocity or timing is changed.
"""
import json
from pathlib import Path

from ezdrummer import measure_feel, same_feel

DATA = Path(__file__).resolve().parent.parent / 'src' / 'data'
LIMIT = 500
# Rows that are not notes: intro marker, tempo, metre, two CC64 spans, six section markers, end marker.
FIXED_ROWS = 12
LOOPS = ('bridge', 'chorus', 'verse')
KICK, CLAP = 36, 39
SNARES = {37, 38, 40}
GHOST_BELOW = 60  # a snare hit under this velocity is a ghost note and may be thinned
SECTIONS = ('introA', 'introB', 'verse', 'chorus', 'bridge', 'fill', 'outro')


def rows(disc, bass):
    total = FIXED_ROWS
    for name in SECTIONS:
        section = disc['sections'].get(name)
        if section is None:
            continue
        total += len(section['notes'])
        line = bass['sections'].get(name) if bass else None
        if line is None and bass and name not in LOOPS:
            line = bass['sections'].get('verse')
        if line:
            end = round(section['beats'] * 4) * 120
            total += sum(1 for note in line['notes'] if note[0] < end)
    return total


def shorten(disc, bass, name):
    """Keep 4 of the 8 bars: the first half, or the second when the first would no longer have the disc's feel."""
    bar = disc['ts'][0] * 4 / disc['ts'][1]
    section = disc['sections'][name]
    if section['beats'] < 8 * bar:
        return False
    beats = 4 * bar
    cut = round(beats * 480)
    for start in (0, cut):
        notes = [n for n in section['notes'] if start <= n[0] < start + cut]
        downbeat = {n[1] for n in notes if n[0] - start < 30}
        notes = [[n[0] - start, *n[1:]] for n in notes if not (n[0] - start >= cut - 30 and n[1] in downbeat)]
        onsets = [n[0] + section['sourceStart'] for n in notes]
        if same_feel(measure_feel(onsets, tuple(disc['ts'])), disc['feel']):
            break
    else:
        return False
    section['notes'] = notes
    section['beats'] = int(beats) if float(beats).is_integer() and isinstance(section['beats'], int) else beats
    line = bass['sections'].get(name) if bass else None
    if line and line['beats'] > beats:
        offset = start if line['beats'] * 480 >= start + cut else 0
        # Bass rows carry their gesture anchor tick in the last column, which moves with the note.
        line['notes'] = [[n[0] - offset, *n[1:5], n[5] - offset, *n[6:]] for n in line['notes'] if offset <= n[0] < offset + cut]
        line['beats'] = float(beats)
    return True


def removable(note):
    if note[1] in (KICK, CLAP):
        return False
    return note[1] not in SNARES or note[2] < GHOST_BELOW


def thin(disc, excess):
    removed = 0
    while removed < excess:
        # Always thin the busiest hi-hat/ride/percussion/ghost voice, so no instrument disappears from a loop.
        voices = {}
        for name in LOOPS:
            for note in disc['sections'][name]['notes']:
                if removable(note):
                    voices.setdefault((name, note[1]), []).append(note)
        if not voices:
            raise SystemExit(f"{disc['name']}: cannot reach {LIMIT} rows without removing kick, clap or accented snare")
        key = max(voices, key=lambda k: (len(voices[k]), len(disc['sections'][k[0]]['notes']), k))
        # Off the beat before on it, softest first, then spread across the loop rather than from its start.
        victim = min(voices[key], key=lambda n: (n[0] % 480 == 0, n[2], (n[0] * 2654435761) % 4294967296))
        disc['sections'][key[0]]['notes'].remove(victim)
        removed += 1
    return removed


def main():
    drum_path, bass_path = DATA / 'drumDiscs.json', DATA / 'bassTracks.json'
    drums = json.loads(drum_path.read_text(encoding='utf-8'))
    bass = json.loads(bass_path.read_text(encoding='utf-8'))
    changed = 0
    for s, style in enumerate(drums['styles']):
        for d, disc in enumerate(style['discs']):
            line = bass[s][d]
            before = rows(disc, line)
            if before <= LIMIT:
                continue
            cut = []
            for name in LOOPS:
                if rows(disc, line) > LIMIT and shorten(disc, line, name):
                    cut.append(name)
            dropped = thin(disc, rows(disc, line) - LIMIT) if rows(disc, line) > LIMIT else 0
            changed += 1
            print(f"{style['style']}{d + 1:02d} {before} -> {rows(disc, line)} shortened={','.join(cut) or '-'} dropped={dropped}")
    if changed:
        drum_path.write_text(json.dumps(drums, ensure_ascii=False, separators=(',', ':')), encoding='utf-8')
        bass_path.write_text(json.dumps(bass, ensure_ascii=False, separators=(',', ':')), encoding='utf-8')
    print('discs changed:', changed)


if __name__ == '__main__':
    main()
