#!/usr/bin/env python3
"""Build offline Ax bass material from Toontrack EZbass SQLite.
Sources are Single Chord lines plus progressions whose bar-aligned roots are stated in the
original .midchordinfo and agree with the notes; estimating roots stays opt-in.
Only root shifts happen offline; chord-tone snapping is runtime-only.
Usage: python3 scripts/build-bass-tracks.py database output-dir [midi-zip] [drum-root] [--estimated-progressions] [--sustain-only]
Run from a folder holding src/data/drumDiscs.json (the drum candidates).
"""
import sys,json,sqlite3,math,re,collections,zipfile,io
import mido
sys.path.insert(0,str(__import__("pathlib").Path(__file__).resolve().parent))
from bass_selection import choose,feel
from ezdrummer import measure_feel,feel_clash
from pathlib import Path
def near(delta): return (delta+6)%12-6
VELOCITY_LAYERS={'ghost':(1,16),'slapGhost':(17,32),'mute':(33,48),'sustain':(49,110),'slap':(111,127)}
def layer_velocity(v,kind):
    lo,hi=VELOCITY_LAYERS[kind];v=max(1,min(127,v))
    return lo+((v-1)*(hi-lo)+63)//126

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
                    notes.append({'p':(x>>8)&127,'v':(x>>16)&127,'s':float(a[i+1]),'e':float(a[i+2]),'flags':set()});i+=3
                elif status in (0xa0,0xb0,0xd0,0xe0):i+=2
                else:raise ValueError(f'Unknown event status {status}')
        else: marks.append(a)
    parent=list(range(len(notes))); directions={}
    def find(i):
        while parent[i]!=i: i=parent[i]
        return i
    def union(a,b):
        if 0<=a<len(notes) and 0<=b<len(notes):parent[find(b)]=find(a)
    # Original note IDs are retained across Events rows. Damp is not an index list.
    for m in marks:
        if m[0] in ('SlideSeq','LegatoSeq') and len(m)>=3 and 'kTypeNonLegato' not in m:
            a,b=int(m[1]),int(m[2]);union(a,b)
            if m[0]=='SlideSeq' and 'kTypeSlideOut' in m: directions[a]='out'
        elif m[0]=='Slide' and len(m)>=4: union(int(m[2]),int(m[3]))
        elif m[0] in ('Ghost','Muted','LoudMute','Slap','Pop','GraceUp','GraceDown'):
            for ix in m[1:]:
                if ix.isdigit() and int(ix)<len(notes):
                    n=notes[int(ix)];n['flags'].add(m[0])
                    if m[0] in ('GraceUp','GraceDown'):n['grace']=-1 if m[0]=='GraceUp' else 1
    # Short connected pitched runs can render as legato; lingering sustains and
    # simultaneous/chord notes are not joined into a clip-wide technique group.
    ordered=sorted(range(len(notes)),key=lambda i:notes[i]['s'])
    for a,b in zip(ordered,ordered[1:]):
        x,y=notes[a],notes[b]
        if 0<y['s']-x['s']<=.5 and x['e']>y['s']+.001 and abs(x['p']-y['p'])<=4 and not ((x['flags']|y['flags']) & {'Ghost','Muted','LoudMute','Slap','Pop'}):union(a,b)
    groups=collections.defaultdict(list)
    for i in range(len(notes)):groups[find(i)].append(i)
    for ids in groups.values():
        if len(ids)<2: continue
        ids.sort(key=lambda i:notes[i]['s']);anchor=ids[0] if any(directions.get(i)=='out' for i in ids) else ids[-1]
        for j,i in enumerate(ids):
            notes[i]['anchor']=anchor
            if j<len(ids)-1:notes[i]['e']=max(notes[i]['e'],notes[ids[j+1]]['s']+.03)
    for n in notes:
        flags=n['flags'];n['originalVelocity']=n['v']
        kind='sustain' if 'anchor' in n or 'grace' in n else 'slapGhost' if 'Ghost' in flags and ('Slap' in flags or 'Pop' in flags) else 'ghost' if 'Ghost' in flags else 'mute' if flags & {'Muted','LoudMute'} else 'slap' if flags & {'Slap','Pop'} else 'sustain'
        n['technique']=kind;n['v']=layer_velocity(n['originalVelocity'],kind)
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

def harmony_of(notes,end,bar):
    """Estimated bar-aligned roots, never presented as Toontrack chord metadata."""
    spans=[];previous=None
    for start in range(math.ceil(end/bar)):
        a=start*bar;b=min(end,a+bar)
        stable=[n for n in notes if a<=n['s']<b and n['technique'] in ('sustain','slap') and n['p']>=24 and 'grace' not in n and 'anchor' not in n]
        if not stable:stable=[n for n in notes if a<=n['s']<b and n['p']>=24 and n['technique'] not in ('ghost','slapGhost')]
        if stable:root,confidence=root_of(stable)
        elif previous is not None:root,confidence=previous,0
        else:root,confidence=root_of(notes)
        spans.append({'start':a,'end':b,'root':root,'confidence':confidence,'evidenceCount':len(stable)})
        previous=root
    return spans

def stated_harmony(text,notes,end,bar):
    """Chord roots written by Toontrack next to the MIDI: Note root bass minor, Time start end.
    Used only when every chord starts on a bar line and the notes confirm the roots."""
    chords=[(list(map(int,m[1].split())),list(map(float,m[2].split()))) for m in re.finditer(r'Chord \{\s*Note ([^\n]*)\nTime ([^\n]*)',text)]
    if not chords or any(len(n)<2 or len(t)<2 or abs(t[0]/bar-round(t[0]/bar))>1e-6 for n,t in chords):return None
    chords.sort(key=lambda c:c[1][0]);spans=[];agree=checked=0
    for i,(note,time) in enumerate(chords):
        a=time[0] if i else 0;b=chords[i+1][1][0] if i+1<len(chords) else max(end,time[1])
        inside=[n for n in notes if a-.02<=n['s']<b-.02 and n['p']>=24 and n['technique'] in ('sustain','slap')]
        if inside:checked+=1;agree+=inside[0]['p']%12 in (note[0]%12,note[1]%12)
        spans.append({'start':a,'end':b,'root':note[0]%12,'confidence':1,'evidenceCount':len(inside)})
    if not checked or agree<checked*.75:return None
    return spans

def normalize(notes,root):
    # One root shift for each harmony span, including all members of a gesture.
    spans=root if isinstance(root,list) else [{'start':0,'end':float('inf'),'root':root}]
    out=[]
    for i,n in enumerate(notes):
        anchor_note=notes[n.get('anchor',i)];at=anchor_note['s']
        span=next((r for r in spans if r['start']<=at<r['end']),spans[-1])
        delta=near(9-span['root']);p=n['p']+delta;anchor=anchor_note['p']+delta
        if not 0<=p<=127:raise ValueError('Pitch outside MIDI range')
        out.append([n['s'],p,n['v'],max(.01,n['e']-n['s']),anchor,at])
        if 'grace' in n:
            start=max(0,n['s']-.06)
            out.append([start,p+n['grace'],n['v'],n['s']-start+.03,anchor,at])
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

def material_profile(notes, beats, bar):
    ordered=sorted(notes,key=lambda n:n['s'])
    bars=max(beats/bar,1)
    density=len(ordered)/bars
    long_ratio=sum(n['e']-n['s']>=2 for n in ordered)/max(1,len(ordered))
    slap_ratio=sum(n['technique'] in ('slap','slapGhost') for n in ordered)/max(1,len(ordered))
    # Walking is a measured rhythmic/pitch feature, not a database tag.
    pairs=list(zip(ordered,ordered[1:]))
    quarters=sum(abs(b['s']-a['s']-1)<.12 for a,b in pairs)/max(1,len(pairs))
    steps=sum(0<abs(b['p']-a['p'])<=2 for a,b in pairs)/max(1,len(pairs))
    return dict(density=round(density,3),longRatio=round(long_ratio,3),heavySlap=slap_ratio>=.2,slapRatio=round(slap_ratio,4),walking=density>=3 and quarters>=.7 and steps>=.6)

def compatible_material(source, verse):
    return all(not verse[k] or source[k] for k in ('heavySlap','walking'))

# Curated set: discs kept per style and metre, taken in order from the drum candidates.
CURATED_LIMIT={'4/4':5,'2/4':3,'3/4':3,'6/8':3}
def build(database,outdir,estimated_progressions=False,midi_archive=None,drum_root=None,sustain_only=False):
    c=sqlite3.connect(f'file:{database}?mode=ro',uri=True)
    rows=c.execute("""select e.ID,e.Name,g.Name,ts.Name,e.Tempo,e.Keysign,h.Name,m.MIDI from MIDIENTITY e join GENRE g on g.ID=e.GenreID join TIMESIGS ts on ts.ID=e.TimeSigID join HEADER h on h.ID=e.HeaderID join MIDI_INFO m on m.EntID=e.ID""").fetchall()
    archive=zipfile.ZipFile(midi_archive) if midi_archive else None
    files={id:'MIDI/'+path.replace('_EZB_','')+name for id,path,name in c.execute('select e.ID,p.Path,f.Name from MIDIENTITY e join PATHS p on p.ID=e.PathID join FILENAMES f on f.ID=e.FilenameID')}
    def midi_tempo(id,bpm):
        if archive:
            path=files[id]
            if path not in archive.namelist():return None
            midi=mido.MidiFile(file=io.BytesIO(archive.read(path)))
            tempos=[mido.tempo2bpm(e.tempo) for t in midi.tracks for e in t if e.type=='set_tempo']
            # No estimation from notes, density or filename; reject missing metadata.
            return tempos[0] if tempos else None
        return bpm
    tags={}
    for id,name in c.execute('select r.EntID,t.Name from REL_ENT_TAGS r join TAGS t on t.ID=r.TagID'):tags.setdefault(id,set()).add(name)
    names=set(archive.namelist()) if archive else set()
    pool=[]
    for id,name,genre,ts,bpm,keys,header,text in rows:
        single='Single Chord' in tags.get(id,set())
        if ts not in ('4/4','3/4','2/4','6/8'):continue
        ns,end=parse(text)
        if not ns or end<=0:continue
        bar=int(ts.split('/')[0])*4/int(ts.split('/')[1]);stated=None
        info=files[id][:-4]+'.midchordinfo'
        if not single and info in names:stated=stated_harmony(archive.read(info).decode('utf-8','replace'),ns,end,bar)
        if not single and not stated and not estimated_progressions:continue
        bpm=midi_tempo(id,bpm)
        if not bpm:continue
        harmony=stated or harmony_of(ns,end,bar)
        root,confidence=root_of(ns)
        if single and 'Chord Progression' not in tags.get(id,set()):
            for h in harmony:h['root']=root;h['confidence']=confidence
        supported=[h for h in harmony if h['evidenceCount']>0]
        # Reject heavily ambiguous progression estimates, rather than inventing certainty.
        if not stated and 'Chord Progression' in tags.get(id,set()) and (not supported or sum(h['confidence']>=.08 for h in supported)<len(supported)*.5):continue
        # Sustain-only sets take a line only when every note is in the sustain layer; nothing is re-layered.
        if sustain_only and any(n['technique']!='sustain' for n in ns):continue
        profile=material_profile(ns,end,bar)
        meter=tuple(map(int,ts.split('/')));onsets=[round(n['s']*480) for n in ns]
        declared='swing' if '@swing_' in files[id].lower() else 'straight' if '@straight_' in files[id].lower() else None
        measured=measure_feel(onsets,meter)
        pool.append(dict(**profile,tags=tags.get(id,set()),onsets=onsets,declared=declared,stated=bool(stated),feel=measured if measured!='neutral' else declared or 'unknown',id=id,name=name,genre=genre,ts=ts,bpm=bpm,header=header,notes=normalize(ns,harmony),beats=end,root=root,confidence=confidence,layerCounts=dict(collections.Counter(n['technique'] for n in ns)),harmony=harmony,progression='Chord Progression' in tags.get(id,set()),slap='Slap' in tags.get(id,set()) or any(line.startswith('Slap ') for line in text.splitlines())))
    genres=[['Pop/Rock','Soul/R&B','Disco'],['Pop/Rock','Hard Rock','Metal'],['Country','Pop/Rock'],['Jazz','Boogie'],['Blues','Boogie','Pop/Rock'],['Fusion','Funk'],['Funk','Fusion','Disco'],['Latin'],['Latin','Jazz'],['House','Disco','Funk']]
    drums=json.loads(Path('src/data/drumDiscs.json').read_text());result=[];manifest=[];used=collections.Counter()
    dropped=[];renumber={}
    for si,style in enumerate(drums['styles']):
        tracks=[];kept=[];per_meter=collections.Counter()
        for candidate,disc in enumerate(style['discs']):
            di=len(kept)
            ts='/'.join(map(str,disc['ts']));bar=disc['ts'][0]*4/disc['ts'][1];sections={};sources={}
            candidates=[r for r in pool if r['ts']==ts]
            if sustain_only and (per_meter[ts]>=CURATED_LIMIT[ts] or not candidates):
                if not candidates:dropped.append(dict(style=style['style'],disc=disc['name'],ts=ts,reason='no sustain-only bass line in this metre'))
                continue
            if not candidates:raise ValueError(f'No bass sources for {ts}')
            picked=[]
            drum_tempos=[]
            for k,section in disc['sections'].items():
                if drum_root:
                    midi=mido.MidiFile(Path(drum_root)/section['src'].removeprefix('EZdrummer/'))
                    tempos=[mido.tempo2bpm(e.tempo) for t in midi.tracks for e in t if e.type=='set_tempo']
                    if not tempos:raise ValueError(f'Missing drum MIDI tempo: {section["src"]}')
                    section['sourceBpm']=tempos[0]
                drum_tempos.append(section.get('sourceBpm',disc['bpm']))
            target=disc['sections']['verse'].get('sourceBpm',disc['bpm'])
            groove=disc.get('feel') or feel(set(),disc['sections']['verse']['src'])
            meter=tuple(disc['ts'])
            def fits(r,groove=groove,meter=meter):
                # 2: the line is in the disc's own feel; 1: it has no subdivision that fights it.
                if groove in ('unknown','neutral'):return 2
                if feel_clash(r['onsets'],meter,groove)>.08:return 0
                agrees=not r['declared'] or r['declared']==('straight' if groove=='straight' else 'swing')
                return 2 if agrees and r['feel'] in (groove,'unknown') else 1
            verse_source=None;verse_selection=None
            selected_ids=[]
            for key in ('verse','chorus','bridge','introA','introB','fill','outro'):
                section=disc['sections'][key]
                labels={'introA':'intro','introB':'intro','verse':'verse','chorus':'chorus','bridge':'bridge','fill':'fill','outro':'ending'}
                if key in ('verse','chorus','bridge'):
                    source,selection=choose(candidates,target,genres[si],groove,key,used,verse_source if key!='verse' else None,selected_ids if key!='verse' else None,section['notes'],bar,slap_preference=70 if si==6 else 30 if si==5 else 0,fits=fits,avoid=('Reggae',) if si==1 else ('Metal','Hard Rock','Reggae'),borrow=si not in (3,7,8))
                    picked.append((source,selection))
                    selected_ids.append(source['id'])
                else:
                    # The bass only sounds in the loops; the other parts stay on the verse line.
                    source,selection=verse_source,verse_selection
                if key=='verse':verse_source=source;verse_selection=selection
                notes=fit(source['notes'],source['beats'],section['beats'],key,bar)
                if key=='outro':
                    # The final bar is a single root held for the final bar,
                    # or a simultaneous release at the earliest drum Foot after its onset.
                    end=2*bar
                    feet=[n[0]/480 for n in section['notes'] if n[1]==44 and n[0]/480>=bar]
                    if feet:end=min(end,min(feet))
                    notes=[n for n in notes if n[0]<bar*480]
                    for n in notes:n[3]=max(1,min(n[3],round(bar*480-n[0])))
                    if end>bar:notes.append([round(bar*480),45,85,round((end-bar)*480),45,round(bar*480)])
                sections[key]={'beats':section['beats'],'notes':notes,'src':str(source['id'])}
                sources[key]={'selection':selection,'midiPath':files[source['id']],'tempoOrigin':'MIDI Set Tempo' if archive else 'database Tempo','feel':source['feel'],'rootStatus':('stated_midchordinfo_bar_aligned' if source['stated'] else 'estimated_bar_aligned_not_verified' if source['progression'] else 'estimated_single_chord_not_verified'), **{k:source[k] for k in ('id','name','header','genre','bpm','root','confidence','slap','progression','harmony','layerCounts','density','longRatio','heavySlap','slapRatio','walking')}}
            # A curated disc needs all three loops near the drum tempo and free of a clashing subdivision.
            reason=next((f"{k}: {round(sel['tempoDifference'])} BPM from the drums" for k,(src,sel) in zip(('verse','chorus','bridge'),picked) if sel['tempoDifference']>30),None) or next((f'{k}: feel clashes' for k,(src,sel) in zip(('verse','chorus','bridge'),picked) if fits(src)<1),None)
            if len({src['id'] for src,_ in picked})<3:reason=reason or 'fewer than three different bass lines fit'
            if sustain_only and reason:dropped.append(dict(style=style['style'],disc=disc['name'],ts=ts,reason=reason));continue
            for source,_ in picked:used[source['id']]+=1
            per_meter[ts]+=1;kept.append(disc);renumber[(style['style'],candidate)]=di
            # Bass actually plays these loop roles; INTRO/FILL do not create a new bass source.
            bass_tempos=[sources[k]['bpm'] for k in ('verse','chorus','bridge')]
            disc['bpm']=math.floor(sum(drum_tempos+bass_tempos)/len(drum_tempos+bass_tempos)+.5)
            disc['tempoSources']={'drums':drum_tempos,'bass':bass_tempos}
            tracks.append({'channel':6,'sections':sections});manifest.append({'style':si,'disc':di,'sources':sources})
        style['discs']=kept
        result.append(tracks)
    out=Path(outdir);out.mkdir(parents=True,exist_ok=True)
    (out/'drumDiscs.json').write_text(json.dumps(drums,separators=(',',':'),ensure_ascii=False))
    (out/'bassTracks.json').write_text(json.dumps(result,separators=(',',':')))
    (out/'bassSources.json').write_text(json.dumps(manifest,separators=(',',':')))
    print('pool',len(pool),'stated progressions',sum(r['stated'] for r in pool),'loop slots',sum(used.values()),'sources on two or more discs',sum(1 for n in used.values() if n>1),'max',max(used.values()))
    if sustain_only:
        # The drum manifests follow the discs that were kept, renumbered in their new order.
        report=Path('src/data/drumSources.json');outros=Path('src/data/drumOutroSources.json')
        if report.exists():
            data=json.loads(report.read_text());data['discs']=[dict(d,disc=renumber[(d['style'],d['disc'])]) for d in data['discs'] if (d['style'],d['disc']) in renumber]
            (out/'drumSources.json').write_text(json.dumps(data,indent=2,ensure_ascii=False))
        if outros.exists():
            names={(g['style'],d['name']) for g in drums['styles'] for d in g['discs']}
            (out/'drumOutroSources.json').write_text(json.dumps([o for o in json.loads(outros.read_text()) if (o['style'],o['disc']) in names],indent=2,ensure_ascii=False))
    if sustain_only:(out/'bassSelectionExceptions.json').write_text(json.dumps(dict(policy='Sustain-only bass lines; a disc without three fitting loops is not made.',dropped=dropped),indent=2,ensure_ascii=False))
    print(sum(len(t) for t in result),'bass tracks; unique sources',len(used),'technique notes',sum(1 for s in result for d in s for sec in d['sections'].values() for n in sec['notes'] if n[1]!=n[4]))
if __name__=='__main__':
    args=[a for a in sys.argv[1:] if not a.startswith('--')]
    build(args[0],args[1],'--estimated-progressions' in sys.argv,args[2] if len(args)>2 else None,args[3] if len(args)>3 else None,'--sustain-only' in sys.argv)
