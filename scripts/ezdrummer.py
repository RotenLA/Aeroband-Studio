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


# A drummer's downbeat often lands a few ticks ahead of the bar line. A cut placed on the
# bar line would drop that hit, so hits this close before the cut start the slice instead.
LEAD = 20


def slice_section(material, src, length, tail=False, start=None, normalize=True, lead=0):
    period = material['length']
    start = max(0,period-length) if tail else (start or 0)
    if tail:
        notes = [[t-start,n,v] for t,n,v in material['notes'] if start-lead<=t<start+length]
    else:
        notes = [[t+k*period-start,n,v] for k in range(math.ceil((start+length)/period))
                 for t,n,v in material['notes'] if start-lead<=t+k*period<start+length]
    early = any(t<0 for t,_,_ in notes)
    notes = sorted([max(0,t),n,v] for t,n,v in notes)
    if not notes:
        raise ValueError('Empty slice')
    shift = notes[0][0] if normalize else 0
    if shift>30:
        raise ValueError('Slice starts with a musical rest')
    notes = [[t-shift,n,v] for t,n,v in notes]
    return dict(beats=length/480, notes=notes, src=src, sourceLead=lead if early else 0,
                sourceStart=start, onsetShift=material['onsetShift']+shift, sourcePeriod=period,
                sourceWindow=[start+material['onsetShift'], start+length+material['onsetShift']])


def trim_loop_tail(section, lead=LEAD):
    """A loop cut out of a longer take can end on the next bar's early downbeat hit.
    The loop already plays that drum on its own first beat, so the stray copy is dropped."""
    length = round(section['beats']*480)
    section['sourceTailTrim'] = section.get('sourceTailTrim', 0)
    if length % section['sourcePeriod'] == 0:
        return section
    head = {n for t,n,_ in section['notes'] if t<=lead}
    kept = [x for x in section['notes'] if not (x[0]>=length-lead and x[1] in head)]
    if len(kept) != len(section['notes']):
        section['notes'] = kept; section['sourceTailTrim'] = lead
    return section


STRONG = {35, 36, 38, 40, 49, 52, 55, 57}


def opens_strong(notes, lead=LEAD):
    return any(n in STRONG for t,n,_ in notes if t<=lead)


def intro_cut(material, src, bar, groove):
    """INTRO is the source's last bar. A groove standing in for an intro may leave its last
    bar without a downbeat (two-bar patterns), so it uses its latest bar that opens with one."""
    tail = slice_section(material, src, bar, tail=True, lead=LEAD)
    if not groove or opens_strong(tail['notes']):
        return tail
    for start in range(material['length']-2*bar, -1, -bar):
        try: s = slice_section(material, src, bar, start=start, lead=LEAD)
        except ValueError: continue
        if opens_strong(s['notes']):
            return s
    return tail


def measure_feel(onsets, ts):
    """Subdivision feel measured from note onsets (ticks at 480 PPQ), not from labels.
    swing = triplet eighths (shuffle, jazz ride), swing16 = swung sixteenths,
    neutral = too few off-beat hits to tell, so it fits any feel."""
    if ts[1] == 8:
        pos = [t % 240 for t in onsets]
        straight = sum(95 <= p < 140 for p in pos); swung = sum(140 <= p <= 185 for p in pos)
        if swung >= 2 and swung > 1.5*straight: return 'swing16'
        return 'straight'
    pos = [t % 480 for t in onsets]
    e = sum(205 <= p < 270 for p in pos); t3 = sum(270 <= p <= 340 for p in pos)
    s16 = sum(95 <= p < 140 for p in pos) + sum(340 < p < 380 for p in pos)
    late = sum(380 <= p <= 430 for p in pos); mid = sum(140 <= p <= 185 for p in pos)
    if t3 >= 2 and t3 > 1.5*e and t3 >= s16: return 'swing'
    if e >= 2 and late >= 2 and late+mid > 1.5*s16: return 'swing16'
    if e+s16 >= 2 and e+s16 > 1.5*(t3+late): return 'straight'
    return 'neutral'


def same_feel(a, b):
    return a == b or 'neutral' in (a, b)


def feel_clash(onsets, ts, feel):
    """Share of onsets that land on a subdivision the given feel does not have.
    Plain eighths sit inside swung sixteenths, so they do not clash with them."""
    if not onsets or feel == 'neutral':
        return 0
    if ts[1] == 8:
        pos = [t % 240 for t in onsets]
        straight = sum(95 <= p < 140 for p in pos); swung = sum(140 <= p <= 185 for p in pos)
        return (straight if feel == 'swing16' else swung)/len(pos)
    pos = [t % 480 for t in onsets]
    e = sum(205 <= p < 270 for p in pos); t3 = sum(270 <= p <= 340 for p in pos)
    s16 = sum(95 <= p < 140 for p in pos) + sum(340 < p < 380 for p in pos)
    late = sum(380 <= p <= 430 for p in pos); mid = sum(140 <= p <= 185 for p in pos)
    wrong = {'straight': t3+late+mid, 'swing': e+s16+late, 'swing16': s16+t3}[feel]
    return wrong/len(pos)
