"""Audit every delivered drum hit against the user's real .mid (not the Tap2Find index).
Usage: python tests/ezdrummer-source-audit.py extracted-MIDI [release-data-dir]
"""
import json,sys,math,functools,collections
from pathlib import Path
import mido
sys.path.insert(0,str(Path(__file__).resolve().parents[1]/'scripts'))
from ezdrummer import gm_note
root=Path(sys.argv[1]);data=Path(sys.argv[2]) if len(sys.argv)>2 else Path(__file__).resolve().parents[1]/'src/data'
report=json.loads((data/'drumSources.json').read_text())
@functools.lru_cache(None)
def original(src):
    p=root/src.removeprefix('EZdrummer/');m=mido.MidiFile(p);notes=[]
    mapping={int(k):v for k,v in report['mappingByPack'][p.relative_to(root).parts[0]].items()}
    for tr in m.tracks:
        t=0
        for e in tr:
            t+=e.time
            if e.type=='note_on' and e.velocity>0:notes.append([round(t*480/m.ticks_per_beat),gm_note(e.note,mapping),e.velocity])
    return sorted(notes)
checked=collections.Counter();d=json.loads((data/'drumDiscs.json').read_text())
for group in d['styles']:
    for disc in group['discs']:
        bar=round(disc['ts'][0]*4/disc['ts'][1]*480)
        for role,s in disc['sections'].items():
            length=round(s['beats']*480);period=s['sourcePeriod'];start=s['sourceStart'];shift=s['onsetShift']
            notes=original(s['src']);expected=[];lead=s.get('sourceLead',0);trim=s.get('sourceTailTrim',0)
            # Repetition is allowed only for loops, never for a synthesized tail.
            repeats=range(math.ceil((start+length+shift)/period)+1) if role in ['verse','chorus','bridge'] else range(1)
            for k in repeats:
                for t,n,v in notes:
                    local=t+k*period-start-shift
                    # An early downbeat hit just before the cut starts the slice; nothing else moves.
                    if lead and s['sourceWindow'][0]-lead<=t+k*period<s['sourceWindow'][0]:local=0
                    elif not s['sourceWindow'][0]<=t+k*period<s['sourceWindow'][1]:continue
                    if 0<=local<length:
                        if role=='outro' and local>=bar:continue
                        expected.append([local,n,v])
            expected.sort()
            if trim:
                head={n for t,n,_ in expected if t<=trim}
                expected=[x for x in expected if not (x[0]>=length-trim and x[1] in head)]
            actual=s['notes']
            if role=='outro':
                tail=[n for n in actual if n[0]>=bar]
                assert len(tail)==2 and all(n[0]==bar for n in tail), (disc['name'],tail)
                assert any(n[1] in (35,36) for n in tail) and any(n[1] in (42,46,49,52,55,57) for n in tail)
                actual=[n for n in actual if n[0]<bar]
            assert expected==actual,(group['style'],disc['name'],role,expected[:4],actual[:4])
            checked[role]+=len(expected)
print('PASS: source ticks/velocities match outside the approved outro bar-two exception:',dict(checked),'; source files',original.cache_info().currsize)
