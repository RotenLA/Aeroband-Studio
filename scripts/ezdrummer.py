"""Verified core Toontrack kit → GM; unsupported articulations reject the source.
GM Note Off does not reliably choke drum samples. Never invent a crash for a choke.
38/40 are distinct snare/rim samples in the owner's sound module.
"""
from pathlib import Path
import math
import mido

GM_MAP = {n: n for n in (35,36,37,38,39,40,41,42,43,44,45,46,47,48,49,50,51,52,53,54,55,56,57,59)}
# Cross-checked against MIDI_INFO + single-kit REL_ENT_KITS in the supplied index.
GM_MAP.update({50:48,34:36,10:44,11:42,12:42,13:46,14:46,15:46,16:46,17:46,
               21:44,22:42,23:46,24:46,25:46,26:46,60:46,61:42,62:42,63:42,64:42,
               33:38,66:38,67:37,68:38,69:38,70:38,71:40,76:37,
               72:41,73:41,74:43,75:43,77:45,78:45,79:47,80:47,81:48,82:48,
               27:49,28:49,29:51,30:53,31:57,32:57})
# Kit identities from the supplied index override this core map per library.
# Public cross-check: https://www.toontrack.com/forums/topic/superior-drummer-preset-midi-map-data/
# Tom/articulation cross-check: https://drumverter.com/engines/superior-drummer3/


def gm_note(note, mapping=None):
    mapping = GM_MAP if mapping is None else mapping
    if note not in mapping or mapping[note] is None:
        raise ValueError(f'Unsupported Toontrack articulation {note}')
    return mapping[note]


def read_midi(path, ts, beats=None, mapping=None):
    midi = mido.MidiFile(path)
    notes, tempo, end = [], None, 0
    for track in midi.tracks:
        tick = 0
        for event in track:
            tick += event.time
            t = round(tick * 480 / midi.ticks_per_beat)
            end = max(end, t)
            if event.type == 'set_tempo' and tempo is None:
                tempo = mido.tempo2bpm(event.tempo)
            if event.type == 'note_on' and event.velocity > 0:
                notes.append([t, gm_note(event.note, mapping), event.velocity])
    if not notes:
        raise ValueError('Empty MIDI')
    notes.sort()
    # Only tiny recorded onset offsets are normalized. Real rests are not erased.
    shift = notes[0][0]
    if shift > 30:
        raise ValueError('Leading musical rest; select a natural alternative')
    notes = [[t-shift,n,v] for t,n,v in notes]
    bar = round(ts[0]*4/ts[1]*480)
    length = round(beats*480) if beats else math.ceil((end-shift)/bar)*bar
    length = max(bar, math.ceil(length/bar)*bar)
    return dict(notes=notes, length=length, bar=bar, bpm=tempo, onsetShift=shift)


def slice_section(material, src, length, tail=False, start=None, normalize=True):
    period = material['length']
    start = max(0,period-length) if tail else (start or 0)
    if tail:
        notes = [[t-start,n,v] for t,n,v in material['notes'] if start<=t<start+length]
    else:
        notes = [[t+k*period-start,n,v] for k in range(math.ceil((start+length)/period))
                 for t,n,v in material['notes'] if start<=t+k*period<start+length]
    notes.sort()
    if not notes:
        raise ValueError('Empty slice')
    shift = notes[0][0] if normalize else 0
    if shift>30:
        raise ValueError('Slice starts with a musical rest')
    notes = [[t-shift,n,v] for t,n,v in notes]
    return dict(beats=length/480, notes=notes, src=src,
                sourceStart=start, onsetShift=material['onsetShift']+shift, sourcePeriod=period,
                sourceWindow=[start+material['onsetShift'], start+length+material['onsetShift']])
