"""Curate the owner's original EZdrummer MIDI. No generated notes or velocities.
Usage: python scripts/build-drum-discs.py extracted-MIDI MidiDB output-dir template-json
The template preserves disc counts and meters where native material is available.
"""
import sys, re, json, sqlite3, collections, functools, hashlib
from pathlib import Path
from ezdrummer import read_midi, slice_section, trim_loop_tail, intro_cut, GM_MAP, LEAD
from drum_outro import clean_outro, outro_score

STYLES = ['pop','rock','folk','jazz','blues','fusion','funk','latin','bossa','electronic']
PACKS = {
 'pop':['MODERN_POP','EIGHTIES_POP','SIXTIES_POP','UK_POP','POP!','SONGWRITERS','BALLADS','EZD_POP#ROCK'],
 'rock':['CLASSIC_ROCK','ROCK_SOLID','ROCK_SONGS','AMERICAN_ROCK','BASIC_ROCK','ROCK!','ROCK','EZD_POP#ROCK'],
 'folk':['ACOUSTIC_SONGWRITER','SINGER_SONGWRITER','COUNTRY','AMERICANA','INDIE_FOLK'],
 'jazz':['JAZZ','ROOTS','BIG_BAND'], 'blues':['BLUES'],
 'fusion':['FUSION'], 'funk':['FUNK','IN_THE_POCKET','POCKET_GROOVES'],
 'latin':['LATIN','SALSA','ROOTS'], 'bossa':['ROOTS','LATIN','JAZZ'],
 'electronic':['ELECTRONIC','EDM','SYNTHWAVE','DANCE','BEATS_OF_BERLIN']}


def canonical(part):
    part = re.sub(r'^_EZD2MIDI_', '', part)
    if '@' in part:
        number, label = part.split('@',1)
        part = str(int(number))+'@'+label if number.isdigit() else part
    return re.sub(r'[^a-z0-9@#]', '', part.lower())


def main(root, database, output, template):
    root, output = Path(root), Path(output)
    output.mkdir(parents=True,exist_ok=True)
    files={tuple(canonical(x) for x in p.relative_to(root).parts):p for p in sorted(root.rglob('*.mid'))}
    db=sqlite3.connect('file:'+str(Path(database).resolve())+'?mode=ro',uri=True)
    query='''select e.ID,p.Path,f.Name,e.Name,e.Tempo,e.Length,h.Name,t.Name,g.Name,l.FormattedName,e.LibraryID
      from MIDIENTITY e join PATHS p on e.PathID=p.ID join FILENAMES f on e.FilenameID=f.ID
      join HEADER h on h.ID=e.HeaderID join TIMESIGS t on t.ID=e.TimeSigID
      join GENRE g on g.ID=e.GenreID join LIBRARY l on l.ID=e.LibraryID'''
    records=[]
    for id,path,filename,name,bpm,length,header,ts,genre,library,libid in db.execute(query):
        meter=tuple(map(int,ts.split('/'))) if '/' in ts else ()
        if meter not in [(2,4),(3,4),(4,4),(6,8)]:continue
        key=tuple(canonical(x) for x in (path.strip('/')+'/'+filename).split('/'))
        physical=files.get(key)
        if not physical:continue
        pack=physical.relative_to(root).parts[0]
        text=(name+' '+physical.parent.name).lower()
        role=next((r for r,pattern in [('outro','ending|outro'),('fill','fills?'),('intro','intro'),('bridge','bridge'),('chorus','(?<!pre )chorus'),('verse','verse')] if re.search(pattern,text)), 'groove')
        if re.search(r'\bpre[-_ ]?chorus\b',text):role='bridge'
        records.append(dict(id=id,path=physical,src='EZdrummer/'+physical.relative_to(root).as_posix(),name=name,
                            bpm=bpm,beats=length,header=header,ts=meter,genre=genre,pack=pack,library=library,libid=libid,role=role))
    # Resolve mapping conflicts using the exact library's single-kit original index.
    identities=collections.defaultdict(collections.Counter)
    for libid,blob,kit in db.execute("select e.LibraryID,m.MIDI,k.Name from MIDI_INFO m join MIDIENTITY e on e.ID=m.EntID join KITCOUNT kc on kc.EntID=e.ID and kc.KitCount=1 join REL_ENT_KITS r on r.EntID=e.ID join KITPIECES k on k.ID=r.KitID"):
        for i in range(4,len(blob),5):identities[(libid,blob[i])][kit]+=1
    kit_defaults={'Kick':36,'Snare':38,'Sidestick':37,'Hi-Hat Open':46,'Hi-Hat Closed':42,'Hi-Hat Pedal':44,'Crash':49,'Ride':51,'Splash':55,'China':52,'Tambourine':54,'Cowbell':56,'Claps':39}
    maps={}
    for r in records:
        if r['libid'] in maps:continue
        mapping=dict(GM_MAP)
        if 'SUPERIOR_DRUMMER_3' in r['pack'].upper():
            for mute in [50,54,56,58,83,94,95,106,107,118]:mapping[mute]=None
            mapping.update({39:38,55:57,84:49,85:49,86:49,87:49,88:49,89:49,90:49,91:49,92:49,93:49,96:57,97:57,98:57,99:57,100:57,101:57,102:57,103:57,104:57,105:57,108:52,109:52,110:52,111:52,112:52,113:51,114:53,115:59,116:51,117:53})
        for (libid,note),counts in identities.items():
            if libid!=r['libid']:continue
            kit,count=counts.most_common(1)[0]
            if count/sum(counts.values())<.8:continue
            if kit=='Toms':
                if note in mapping:mapping[note]=GM_MAP.get(note)
                continue
            if kit in kit_defaults:
                target=kit_defaults[kit]
                if kit=='Snare' and note in [40,71]:target=40
                if kit=='Ride' and note in [30,53,114,117]:target=53
                if kit=='Crash' and note in [31,32,57,101,102,103,104,105]:target=57
                mapping[note]=target
            else:mapping[note]=None
        # Verified EZX Jazz 6/8: entry117680's only unknown note116 and remaining kit is Ride.
        if 'EZX_JAZZ' in r['pack'].upper():mapping[116]=51
        maps[r['libid']]=mapping
    rejected=collections.Counter()
    @functools.lru_cache(maxsize=12000)
    def material(src):
        r=by_src[src]
        try:return read_midi(r['path'],r['ts'],r['beats'],maps[r['libid']])
        except ValueError as error:rejected[str(error)]+=1;return None
    by_src={r['src']:r for r in records}
    def fits(r,style):
        p=r['pack'].upper();text=(r['header']+' '+r['src']).lower()
        if style=='bossa':return 'bossa' in text
        if style=='latin':return r['genre']=='Latin' and 'bossa' not in text
        if style in ['jazz','blues','fusion','funk']:
            return r['genre']==style.title() or any(x in p for x in PACKS[style])
        return any(x in p for x in PACKS[style])
    def signature(r):return (r['pack'],r['header'],r['ts'])
    def rank(r,style):
        p=r['pack'].upper()
        return (next((i for i,x in enumerate(PACKS[style]) if x in p),len(PACKS[style])),r['header'],r['src'])
    out=[];report=[];used=set();used_patterns=set();meter_changes=[]
    for group in json.load(open(template))['styles']:
        style=group['style'];pool=sorted([r for r in records if fits(r,style)],key=lambda r:rank(r,style))
        families=collections.defaultdict(list)
        for r in pool:families[signature(r)].append(r)
        family_usage=collections.Counter();discs=[]
        for index,old in enumerate(group['discs']):
            desired=tuple(old['ts']);meters=[desired]+([(4,4)] if desired!=(4,4) else [])
            chosen=None
            for meter in meters:
                eligible=[r for r in pool if r['ts']==meter and r['role'] in ['verse','groove'] and r['src'] not in used]
                eligible.sort(key=lambda r:(family_usage[signature(r)],r['role']!='verse',rank(r,style)))
                for v in eligible:
                    m=material(v['src'])
                    if not m:continue
                    siblings=families[signature(v)]
                    others=[r for r in pool if r['ts']==meter and signature(r)!=signature(v)]
                    bar=m['bar'];half=meter in [(4,4),(6,8)]
                    def pick(role,length,exclude=(),pair=False):
                        # Same original song first; only then same-style, same-meter fallback.
                        for candidates in (siblings,others):
                            allowed=[r for r in candidates if r['src'] not in exclude]
                            if role in ['chorus','bridge']:
                                allowed=[r for r in allowed if r['role'] in [role,'groove','verse','chorus','bridge']]
                            elif role=='intro':allowed=[r for r in allowed if r['role'] in ['intro','fill','verse','groove']]
                            elif role=='outro':allowed=[r for r in allowed if r['role'] in ['outro','fill','verse','groove','chorus','bridge']]
                            else:allowed=[r for r in allowed if r['role'] in [role,'fill']]
                            allowed.sort(key=lambda r:(r['role']!=role, abs(r['bpm']-v['bpm']),rank(r,style)))
                            scored=[]
                            for r in allowed:
                                a=material(r['src'])
                                if not a or (role=='outro' and a['length']<length):continue
                                if role in ['chorus','bridge'] and any(material(x) and material(x)['notes']==a['notes'] for x in exclude):continue
                                try:
                                    native_length=a['bar']*(8 if a['length']>4*a['bar'] else 4) if role in ['chorus','bridge'] else length
                                    s=intro_cut(a,r['src'],length,r['role'] in ['verse','groove']) if role=='intro' else slice_section(a,r['src'],native_length,tail=role in ['fill','outro'],lead=LEAD if role in ['fill','outro'] else 0)
                                    if role in ['chorus','bridge']:trim_loop_tail(s)
                                    if pair and half and not any(n[0]==bar//2 for n in s['notes']):continue
                                    if role=='outro':
                                        s['notes']=clean_outro(s['notes'],bar)
                                        if not s['notes'] or s['notes'][0][0]!=0:continue
                                        scored.append((outro_score(s['notes'],bar,4*480/meter[1],a['length']),r,s))
                                    else:return r,s
                                except ValueError:continue
                            if scored:
                                _,r,s=min(scored,key=lambda x:x[0]);return r,s
                        return None
                    # Native 4/8-bar loops only; short patterns repeat without new notes.
                    loop_length=bar*(8 if m['length']>4*bar else 4)
                    vs=trim_loop_tail(slice_section(m,v['src'],loop_length))
                    fingerprint=(meter,tuple(tuple(n) for n in vs['notes']))
                    if fingerprint in used_patterns:continue
                    cp=pick('chorus',loop_length,exclude=[v['src']])
                    bp=pick('bridge',loop_length,exclude=[v['src'],cp[0]['src']] if cp else [v['src']])
                    ip=pick('intro',bar,pair=True);fp=pick('fill',bar);op=pick('outro',2*bar)
                    if not all([cp,bp,ip,fp,op]):continue
                    ia=ip[1]
                    # B is the second half of A's bar, cut from the source so its own early hit is kept.
                    try:ib=slice_section(material(ia['src']),ia['src'],bar//2,start=ia['sourceStart']+bar//2,lead=LEAD) if half else dict(ia)
                    except ValueError:continue
                    sections=dict(introA=ia,introB=ib,verse=vs,chorus=cp[1],bridge=bp[1],fill=fp[1],outro=op[1])
                    if any(not s['notes'] or s['notes'][0][0]!=0 for s in sections.values()):continue
                    chosen=(v,sections);break
                if chosen:break
            if not chosen:raise RuntimeError(f'{style} disc {index}: no original source set')
            v,sections=chosen;used.add(v['src']);used_patterns.add((v['ts'],tuple(tuple(n) for n in sections['verse']['notes'])));family_usage[signature(v)]+=1
            tempos=[material(s['src'])['bpm'] or by_src[s['src']]['bpm'] for s in sections.values()]
            bpm=round(sum(tempos)/len(tempos));bpm=max(40,min(300,bpm))
            name=v['header']+' · '+v['name']+' · '+v['library']
            discs.append(dict(name=name,bpm=bpm,ts=list(v['ts']),sections=sections))
            if v['ts']!=desired:meter_changes.append(dict(style=style,disc=index,old=list(desired),new=list(v['ts'])))
            report.append(dict(style=style,disc=index,source=v['src'],id=v['id'],sha256=hashlib.sha256(v['path'].read_bytes()).hexdigest(),
                               roles={k:by_src[s['src']]['role'] for k,s in sections.items()},sameSong={k:signature(by_src[s['src']])==signature(v) for k,s in sections.items()}))
        out.append(dict(style=style,packs=sorted({by_src[s['src']]['library'] for d in discs for s in d['sections'].values()}),discs=discs))
        print(style,len(discs),collections.Counter(tuple(d['ts']) for d in discs),flush=True)
    (output/'drumDiscs.json').write_text(json.dumps(dict(ppq=480,styles=out),separators=(',',':'),ensure_ascii=False))
    (output/'drumSources.json').write_text(json.dumps(dict(policy='Original Toontrack MIDI; verified core GM mapping, 38/40 distinct; unsupported articulations excluded; no generated velocities.',
       matchedIndexRows=len(records),physicalFiles=len(files),mapping=GM_MAP,mappingByPack={r['pack']:maps[r['libid']] for r in records},rejected=dict(rejected),meterChanges=meter_changes,discs=report),indent=2,ensure_ascii=False))
    outros=[dict(style=g['style'],disc=d['name'],src=d['sections']['outro']['src'],preferredFinish=not outro_score(d['sections']['outro']['notes'],round(d['ts'][0]*4/d['ts'][1]*480),4*480/d['ts'][1],round(d['sections']['outro']['beats']*480))[0]) for g in out for d in g['discs']]
    (output/'drumOutroSources.json').write_text(json.dumps(outros,indent=2,ensure_ascii=False))
    print('Total',len(report),'meter changes',meter_changes,flush=True)

if __name__=='__main__':main(*sys.argv[1:])
