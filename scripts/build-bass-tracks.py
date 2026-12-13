#!/usr/bin/env python3
"""Build fixed offline A9 bass material from Toontrack EZbass SQLite.
Only Single Chord sources are selected: no guessed progression is accepted.
Root is inferred from stable notes, with evidence stored in the manifest.
Usage: python3 scripts/build-bass-tracks.py database output-dir
"""
import sys,json,sqlite3,math,re,collections
from pathlib import Path
A9={9,1,4,7,11}
def near(delta): return (delta+6)%12-6
def snap(p,allowed): return min((p+d for d in range(-6,6) if (p+d)%12 in allowed),key=lambda n:(abs(n-p),n))
def parse(text):
    notes=[]; marks=[]; end=0
    for line in text.splitlines():
        a=line.split()
        if not a: continue
        if a[0]=='EndTime': end=float(a[1])
        elif a[0]=='Events':
            i=1
            while i<len(a):
                x=int(a[i]);status=x&255
                if status==0x90:
                    notes.append({'p':(x>>8)&127,'v':(x>>16)&127,'s':float(a[i+1]),'e':float(a[i+2])});i+=3
                elif status in (0xa0,0xb0,0xd0,0xe0):i+=2
                else:raise ValueError(f'Unknown event status {status}')
        else: marks.append(a)
    # Union explicit techniques and actual overlaps. Group direction is preserved.
    parent=list(range(len(notes))); directions={}
    def find(i):
        while parent[i]!=i: i=parent[i]
        return i
    def union(a,b):
        if 0<=a<len(notes) and 0<=b<len(notes):parent[find(b)]=find(a)
    for m in marks:
        if m[0] in ('SlideSeq','LegatoSeq') and len(m)>=3 and 'kTypeNonLegato' not in m:
            a,b=int(m[1]),int(m[2]);union(a,b)
            if m[0]=='SlideSeq' and 'kTypeSlideOut' in m: directions[a]='out'
        elif m[0]=='Slide' and len(m)>=4: union(int(m[2]),int(m[3]))
        elif m[0] in ('GraceUp','GraceDown'):
            for ix in m[1:]:
                if ix.isdigit():
                    i=int(ix)
                    if i<len(notes):notes[i]['grace']=-1 if m[0]=='GraceUp' else 1
        elif m[0] in ('Ghost','Muted','LoudMute','Slap','Pop'):
            for ix in m[1:]:
                if ix.isdigit() and int(ix)<len(notes):
                    n=notes[int(ix)]; n['v']= min(16,max(1,n['v']//8)) if m[0]=='Ghost' else min(48,max(33,n['v']//3)) if m[0] in ('Muted','LoudMute') else min(127,max(111,n['v']))
    for i in range(len(notes)-1):
        if notes[i]['e']>notes[i+1]['s']+.001 and notes[i+1]['s']>=notes[i]['s']: union(i,i+1)
    groups=collections.defaultdict(list)
    for i in range(len(notes)):groups[find(i)].append(i)
    for ids in groups.values():
        if len(ids)<2: continue
        ids.sort(key=lambda i:notes[i]['s']); anchor=ids[0] if any(directions.get(i)=='out' for i in ids) else ids[-1]
        for j,i in enumerate(ids):
            notes[i]['anchor']=anchor
            notes[i]['v']=max(49,min(110,notes[i]['v']))
            if j<len(ids)-1: notes[i]['e']=max(notes[i]['e'],notes[ids[j+1]]['s']+.03)
    return notes,end

def root_of(notes):
    stable=[n for n in notes if n['v']>=49 and n['p']>=24]
    if not stable:stable=notes
    first=stable[0]['p']%12
    weights=collections.Counter()
    for n in stable: weights[n['p']%12]+=max(.03,n['e']-n['s'])
    scores=[]
    for r in range(12):
        score=max(sum(weights[(r+d)%12] for d in shape) for shape in ((0,4,7,10,2),(0,3,7,10,2)))+weights[r]*.7+(sum(weights.values())*.2 if r==first else 0)
        scores.append((score,r))
    ranked=sorted(scores,reverse=True);return ranked[0][1],round((ranked[0][0]-ranked[1][0])/max(1,ranked[0][0]),3)

def normalize(notes,root):
    delta=near(9-root);out=[]
    for i,n in enumerate(notes):
        anchor=notes[n.get('anchor',i)]['p']+delta; shift=snap(anchor,A9)-anchor
        p=n['p']+delta+shift
        if not 0<=p<=127:raise ValueError('Pitch outside MIDI range')
        out.append([n['s'],p,n['v'],max(.01,n['e']-n['s']),snap(anchor,A9),notes[n.get('anchor',i)]['s']])
        if 'grace' in n:
            # Short MIDI overlap rendition, not a claim about Toontrack's internal synthesis.
            start=max(0,n['s']-.06);velocity=max(49,min(110,n['v']))
            out[-1][2]=velocity
            out.append([start,p+n['grace'],velocity,n['s']-start+.03,snap(anchor,A9),notes[n.get('anchor',i)]['s']])
    return out

def fit(notes,srcbeats,beats,key,bar):
    # Preserve intro/fill lead-in rests; crop tails for fill/outro, heads for loops.
    start=max(0,srcbeats-beats) if key in ('fill','outro') else 0
    result=[]
    repeats=math.ceil(beats/max(srcbeats,.01)) if key in ('verse','chorus','bridge') else 1
    for repeat in range(repeats):
        for s,p,v,d,a,anchor_time in notes:
            t=s-start+repeat*srcbeats
            if 0<=t<beats and round(t*480)<round(beats*480):result.append([round(t*480),p,v,max(1,round(min(d,beats-t)*480)),a,round((anchor_time-start+repeat*srcbeats)*480)])
    return sorted(result)

def build(database,outdir):
    c=sqlite3.connect(f'file:{database}?mode=ro',uri=True)
    rows=c.execute("""select e.ID,e.Name,g.Name,ts.Name,e.Tempo,e.Keysign,h.Name,m.MIDI from MIDIENTITY e join GENRE g on g.ID=e.GenreID join TIMESIGS ts on ts.ID=e.TimeSigID join HEADER h on h.ID=e.HeaderID join MIDI_INFO m on m.EntID=e.ID where e.ID in(select r.EntID from REL_ENT_TAGS r join TAGS t on t.ID=r.TagID where t.Name='Single Chord')""").fetchall()
    tags={}
    for id,name in c.execute('select r.EntID,t.Name from REL_ENT_TAGS r join TAGS t on t.ID=r.TagID'):tags.setdefault(id,set()).add(name)
    pool=[]
    for id,name,genre,ts,bpm,keys,header,text in rows:
        ns,end=parse(text)
        if ts not in ('4/4','3/4','2/4','6/8') or not ns or end<=0:continue
        root,confidence=root_of(ns)
        pool.append(dict(id=id,name=name,genre=genre,ts=ts,bpm=bpm,header=header,notes=normalize(ns,root),beats=end,root=root,confidence=confidence,slap='Slap' in tags.get(id,set()) or any(line.startswith('Slap ') for line in text.splitlines())))
    genres=[['Pop/Rock','Soul/R&B','Disco'],['Pop/Rock','Hard Rock','Metal'],['Country','Pop/Rock'],['Jazz','Boogie'],['Blues','Boogie','Pop/Rock'],['Fusion','Funk'],['Funk','Fusion','Disco'],['Latin'],['Latin','Jazz'],['House','Disco','Funk']]
    drums=json.loads(Path('src/data/drumDiscs.json').read_text());result=[];manifest=[];used=collections.Counter()
    for si,style in enumerate(drums['styles']):
        tracks=[]
        for di,disc in enumerate(style['discs']):
            ts='/'.join(map(str,disc['ts']));bar=disc['ts'][0]*4/disc['ts'][1];sections={};sources={}
            candidates=[r for r in pool if r['ts']==ts]
            if not candidates:raise ValueError(f'No bass sources for {ts}')
            for key,section in disc['sections'].items():
                labels={'introA':'intro','introB':'intro','verse':'verse','chorus':'chorus','bridge':'bridge','fill':'fill','outro':'ending'}
                def score(r):
                    genre=genres[si].index(r['genre']) if r['genre'] in genres[si] else 5
                    match=labels[key] in r['name'].lower() or (key=='fill' and 'Fill' in tags.get(r['id'],set()))
                    return genre*18+abs(r['bpm']-disc['bpm'])*.25+(0 if match else 12)+used[r['id']]*.3-(10 if si in (5,6) and r['slap'] else 0)
                source=min(candidates,key=score);used[source['id']]+=1
                notes=fit(source['notes'],source['beats'],section['beats'],key,bar)
                if key=='outro':
                    # The final bar is a single root with a sixteenth-note release gap,
                    # or a simultaneous release at the earliest drum Foot after its onset.
                    end=2*bar-.25
                    feet=[n[0]/480 for n in section['notes'] if n[1]==44 and n[0]/480>=bar]
                    if feet:end=min(end,min(feet))
                    notes=[n for n in notes if n[0]<bar*480]
                    for n in notes:n[3]=max(1,min(n[3],round(bar*480-n[0])))
                    if end>bar:notes.append([round(bar*480),45,85,round((end-bar)*480),45,round(bar*480)])
                sections[key]={'beats':section['beats'],'notes':notes,'src':str(source['id'])}
                sources[key]={'rootStatus':'estimated_from_single_chord', **{k:source[k] for k in ('id','name','header','genre','bpm','root','confidence','slap')}}
            tracks.append({'channel':10,'sections':sections});manifest.append({'style':si,'disc':di,'sources':sources})
        result.append(tracks)
    out=Path(outdir);out.mkdir(parents=True,exist_ok=True)
    (out/'bassTracks.json').write_text(json.dumps(result,separators=(',',':')))
    (out/'bassSources.json').write_text(json.dumps(manifest,separators=(',',':')))
    print('195 bass tracks; unique sources',len(used),'technique notes',sum(1 for s in result for d in s for sec in d['sections'].values() for n in sec['notes'] if n[1]!=n[4]))
if __name__=='__main__': build(sys.argv[1],sys.argv[2])
