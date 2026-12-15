#!/usr/bin/env python3
"""Build offline keyboard material (CH8) from Toontrack EZkeys MIDI containers.
Each note is shifted only by its verified .midinfo chord root to C; chord quality,
scales and allowed notes are decided at runtime. Original velocity, timing and CC64 kept.
Usage: python3 scripts/build-keys-tracks.py <extracted MIDI dir>
"""
import sys,os,io,json,re,collections
from pathlib import Path
import mido
sys.path.insert(0,str(Path(__file__).resolve().parent))
from ttfs import root as ttfs_files
from bass_selection import feel as disc_feel
PPQ=480
def near(delta): return (delta+6)%12-6
SECTION={'verse':'verse','a':'verse','a_section':'verse','main_theme':'verse','chorus':'chorus','b':'chorus','b_section':'chorus','bridge':'bridge','c':'bridge','c_section':'bridge'}
EXCLUDE=('MELODIC_PERCUSSION','MOVIE_SCORES','MUSIC_THEORY','EPIC_THEMES','DARK_INDUSTRIAL','_LIBRARIES','_ADD-ON','_THIRD_PARTY')
GENRES=[['POP#ROCK','MODERN_POP','PIANO_POP','INDIE_POP','UK_POP','EIGHTIES_POP','SIXTIES_POP','SEVENTIES_POP','MELANCHOLIC_POP','ACOUSTIC_POP','BALLADS'],
 ['BASIC_ROCK','POP#ROCK','WEST_COAST_ROCK','AOR','BRITISH_INVASION','GOTH_ROCK','ROCK_BALLADS','POWER_BALLADS','NEW_WAVE','SEVENTIES_PROG'],
 ['SINGER_SONGWRITER','ACOUSTIC_SONGWRITER','AMERICANA','COUNTRY','COUNTRY_POP','COUNTRY_ROOTS','FOLK','SINGER-SONGWRITER'],
 ['JAZZ','JAZZ_BALLADS','BIG_BAND','URBAN_JAZZ'],
 ['BLUES','BOOGIE','SHUFFLES','GOSPEL'],
 ['FUSION','URBAN_JAZZ','NEO_SOUL','SEVENTIES_PROG'],
 ['FUNK','MODERN_FUNK','DISCO','CLASSIC_SOUL','DETROIT_SOUL','RETRO_SOUL','MODERN_SOUL'],
 ['LATIN','LATIN_POP','LATIN_CUBAN','WORLD_MUSIC'],
 ['LATIN_BALLADS','LATIN','JAZZ_BALLADS','JAZZ'],
 ['EDM','HOUSE','TROPICAL_HOUSE','SYNTH_POP','SYNTHWAVE','HIP-HOP','EIGHTIES_POP']]
# PG 65 acoustic piano / 66 Rhodes (1-based, sent as 64/65).
PROGRAM=[65,65,65,66,65,66,66,65,65,66]

def chords(text):
    out=[]
    for line in text.splitlines():
        a=line.split()
        if a and a[0]=='Chord' and len(a)>=5: out.append((float(a[4]),int(a[1])%12))
    return sorted(out)

def read(data,info):
    m=mido.MidiFile(file=io.BytesIO(data));scale=PPQ/m.ticks_per_beat
    tempo=ts=None;notes=[];pedal=[];on=collections.defaultdict(list);end=0
    for t in m.tracks:
        tick=0
        for e in t:
            tick+=e.time;x=round(tick*scale);end=max(end,x)
            if e.type=='set_tempo' and tempo is None: tempo=mido.tempo2bpm(e.tempo)
            elif e.type=='time_signature' and ts is None: ts=f'{e.numerator}/{e.denominator}'
            elif e.type=='note_on' and e.velocity>0: on[e.note].append((x,e.velocity))
            elif e.type in('note_off','note_on') and on[e.note]:
                s,v=on[e.note].pop(0);notes.append([s,e.note,v,max(1,x-s)])
            elif e.type=='control_change' and e.control==64: pedal.append([x,e.value])
    spans=chords(info)
    if not spans or tempo is None or not notes: return None
    def rootAt(tick):
        b=tick/PPQ;r=spans[0][1]
        for at,pc in spans:
            if at<=b+1e-6:r=pc
        return r
    shifted=[[s,p+near(0-rootAt(s)),v,d] for s,p,v,d in sorted(notes)]
    return dict(bpm=round(tempo,3),ts=ts,notes=shifted,pedal=sorted(pedal),end=end,roots=sorted({pc for _,pc in spans}))

def library(base):
    songs=collections.defaultdict(lambda:collections.defaultdict(list))
    for f in sorted(os.listdir(base)):
        p=os.path.join(base,f)
        if not os.path.isfile(p) or any(x in f for x in EXCLUDE): continue
        d=open(p,'rb').read();files=ttfs_files(d);index={n:(o,s) for n,o,s in files}
        container=f.split('@',1)[-1]
        for path,o,s in files:
            if not path.endswith('.mid') or path+'info' not in index: continue
            parts=path.split('/')
            if len(parts)<3: continue
            sec=parts[-2].split('@',1)[-1].lower()
            role=SECTION.get(sec)
            if not role: continue
            mt=re.search(r'(Straight|Swing)_(\d+)#(\d+)',path)
            m=re.match(r'(\d+)-S(\d+)',parts[-2])
            if not mt or not m: continue
            io_,is_=index[path+'info']
            r=read(d[o:o+s],d[io_:io_+is_].decode('latin1'))
            if not r or r['ts']!=f'{mt.group(2)}/{mt.group(3)}': continue
            genre=[x.split('@',1)[-1] for x in parts[:-3] if '@_' in x]
            key=(container,'/'.join(parts[:-2]),m.group(1)+'-S'+m.group(2)[:-1])
            r.update(path=f+'/'+path,role=role,feel=mt.group(1).lower(),genres={container,*[g.lstrip('_') for g in genre]})
            songs[key][role].append(r)
    return {k:v for k,v in songs.items() if all(v.get(x) for x in('verse','chorus','bridge'))}

def density(r):
    bars=max(1,r['end']/PPQ/4);return len(r['notes'])/bars

def fit(r,beats,bar):
    length=max(bar,-(-r['end']//round(bar*PPQ))*bar)
    notes=[];pedal=[];total=round(beats*PPQ);L=round(length*PPQ)
    for k in range(-(-total//L)):
        for s,p,v,d in r['notes']:
            t=s+k*L
            if t<total: notes.append([t,p,v,max(1,min(d,total-t))])
        for s,v in r['pedal']:
            t=s+k*L
            if t<total: pedal.append([t,v])
    if pedal and pedal[-1][1]>=64: pedal.append([max(0,total-1),0])
    return sorted(notes),sorted(pedal)

def build(base):
    songs=library(base)
    drums=json.loads(Path('src/data/drumDiscs.json').read_text())
    used=collections.Counter();result=[];manifest=[]
    for si,style in enumerate(drums['styles']):
        tracks=[]
        for di,disc in enumerate(style['discs']):
            ts='/'.join(map(str,disc['ts']));bar=disc['ts'][0]*4/disc['ts'][1]
            target=disc['sections']['verse'].get('sourceBpm',disc['bpm'])
            groove=disc_feel(set(),disc['sections']['verse'].get('src',''))
            pool=[(k,v) for k,v in songs.items() if v['verse'][0]['ts']==ts]
            if not pool: raise ValueError(f'No keys songs for {ts}')
            bpm=lambda v:v['verse'][0]['bpm']
            for w in (25,30,None):
                near_=[x for x in pool if w is None or abs(bpm(x[1])-target)<=w]
                if near_: break
            if w is None:
                c=min(abs(bpm(v)-target) for _,v in near_);near_=[x for x in near_ if abs(bpm(x[1])-target)==c]
            same=[x for x in near_ if groove=='unknown' or x[1]['verse'][0]['feel']==groove]
            if same: near_=same
            g=GENRES[si]
            def rank(x):
                gs=x[1]['verse'][0]['genres'];gr=min((g.index(n) for n in gs if n in g),default=len(g)+3)
                return (abs(bpm(x[1])-target)*1.5+gr*5+used[x[0]]*6,x[0])
            key,song=min(near_,key=rank);used[key]+=1
            verse=sorted(song['verse'],key=density)[len(song['verse'])//2]
            vd=density(verse)
            chorus=min(song['chorus'],key=lambda r:(abs(density(r)-max(vd,vd*1.25)),r['path']))
            bridge=min(song['bridge'],key=lambda r:(abs(density(r)-vd),r['path']))
            sections={};sources={}
            for role,r in (('verse',verse),('chorus',chorus),('bridge',bridge)):
                n,p=fit(r,disc['sections'][role]['beats'],bar)
                sections[role]={'beats':disc['sections'][role]['beats'],'notes':n,'pedal':p,'src':r['path']}
                sources[role]={'path':r['path'],'bpm':r['bpm'],'tempoOrigin':'MIDI Set Tempo','feel':r['feel'],'roots':r['roots'],'rootOrigin':'EZkeys .midinfo Chord','density':round(density(r),3),'tempoDifference':round(abs(r['bpm']-target),3)}
            for k in ('introA','introB','fill','outro'): sections[k]={'beats':0,'notes':[],'pedal':[]}
            keys_tempos=[sources[k]['bpm'] for k in ('verse','chorus','bridge')]
            ts_=disc.get('tempoSources',{})
            all_=list(ts_.get('drums',[]))+list(ts_.get('bass',[]))+keys_tempos
            disc['bpm']=round(sum(all_)/len(all_));ts_['keys']=keys_tempos;disc['tempoSources']=ts_
            tracks.append({'channel':8,'program':PROGRAM[si],'sections':sections})
            manifest.append({'style':si,'disc':di,'song':list(key),'sources':sources})
        result.append(tracks)
    Path('src/data/drumDiscs.json').write_text(json.dumps(drums,separators=(',',':'),ensure_ascii=False))
    Path('src/data/keysTracks.json').write_text(json.dumps(result,separators=(',',':')))
    Path('src/data/keysSources.json').write_text(json.dumps(manifest,separators=(',',':'),ensure_ascii=False))
    print('songs',len(songs),'unique used',len(used),'max diff',max(s['tempoDifference'] for m in manifest for s in m['sources'].values()))
if __name__=='__main__': build(sys.argv[1])
