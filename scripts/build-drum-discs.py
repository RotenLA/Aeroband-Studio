"""Curate the owner's original EZdrummer MIDI. No generated notes or velocities.
Usage: python scripts/build-drum-discs.py extracted-MIDI MidiDB output-dir template-json
The template preserves disc counts and meters where native material is available.

Selection rules, in order: style-typical packs first; one original song per disc wherever it
has the part; every part of a disc shares the verse's measured feel (straight / swing / swung
sixteenths); no source file or identical pattern is used by two discs.
"""
import sys, re, json, sqlite3, collections, functools, hashlib
from pathlib import Path
from ezdrummer import read_midi, slice_section, trim_loop_tail, intro_cut, measure_feel, same_feel, GM_MAP, LEAD
from drum_outro import clean_outro, outro_score

STYLES = ['pop','rock','folk','jazz','blues','fusion','funk','latin','bossa','electronic']
# Pack names after "@", grouped in tiers: the first tier is the style's own library.
PACKS = {
 'pop':[['MODERN_POP_GROOVES','EIGHTIES_POP_GROOVES','UK_POP_GROOVES','SIXTIES_POP_GROOVES','POP!','EZX_ALCHEMY_OF_POP','EZX_DREAM_POP','EZX_NUMBER_1_HITS','HITMAKER'],
        ['BALLADS','AOR_BALLAD_GROOVES','SONGWRITERS_PACK','SONGWRITERS_PACK_2','SONGWRITERS_PACK_3','SONGWRITERS_PACK_4','SESSION_ESSENTIALS','LAID-BACK_GROOVES','BACKBEATS','EZX_MODERN_RETRO'],
        ['EZD_POP#ROCK','EZDRUMMER_3','EZDRUMMER_2_MODERN#VINTAGE']],
 'rock':[['CLASSIC_ROCK_GROOVES','AMERICAN_ROCK','ROCK_SOLID','ROCK!','BASIC_ROCK','BASIC_ROCK_2','ARENA_ROCK','AOR_GROOVES','WEST_COAST_ROCK_GROOVES','BRITISH_INVASION_GROOVES','HARD_ROCK_GROOVES','ROCK_SONGS'],
         ['ALT-ROCK_GROOVES','HEAVY_ROCK_GROOVES','EZX_SEVENTIES_ROCK','EZX_BIG_ROCK_DRUMS','EZX_CLASSIC_ROCK','EZX_HARD_ROCK','LEGACY_OF_ROCK','THE_ROCK_WAREHOUSE','EZX_VINTAGE_ROCK','SESSION_DRUMS'],
         ['EZD_POP#ROCK','EZDRUMMER_3']],
 'folk':[['ACOUSTIC_SONGWRITER_GROOVES','SINGER_SONGWRITER_GROOVES','INDIE_FOLK','AMERICANA','COUNTRY_GROOVES','EZX_ACOUSTIC_SONGWRITER','EZX_SINGER-SONGWRITER'],
         ['EZX_TRADITIONAL_COUNTRY','EZX_NASHVILLE','MUSIC_CITY_USA'],[]],
 'jazz':[['BASIC_JAZZ','EZX_JAZZ','JAZZ','THE_JAZZ_SESSIONS','BIG_BAND_GROOVES','URBAN_JAZZ_GROOVES'],['EZX_BIG_BAND','ROOTS','DECADES'],[]],
 'blues':[['THE_BLUES','BLUES','SHUFFLED_BACKBEATS'],['MUSIC_CITY_USA','EZX_NASHVILLE','AMERICANA','EZX_VINTAGE_ROCK','THE_CLASSIC'],[]],
 'fusion':[['FOUNDATIONAL_FUSION','FUSION_GROOVES','LINEAR_FUSION','GOSPEL_FUSION','EZX_FUSION'],['EZDRUMMER_3'],[]],
 'funk':[['EZX_FUNKMASTERS','MODERN_FUNK_GROOVES','FUNK','POCKET_GROOVES'],['SESSION_DRUMS','BACKBEATS','EZX_IN_THE_POCKET','EZX_VINTAGE_ROCK','SOUL_GROOVES','EZDRUMMER_3'],['EZD_POP#ROCK']],
 'latin':[['LATIN_RHYTHMS','SALSA_GROOVES','LATIN_JAZZ_GROOVES','EZX_LATIN_CUBAN_DRUMS'],['JAZZ','EZX_JAZZ','EZX_VINTAGE_ROCK','EZDRUMMER_3','EZX_FUNKMASTERS'],[]],
 'bossa':[['BIG_BAND_GROOVES','EZX_BIG_BAND','ROOTS','EZX_VINTAGE_ROCK','HITMAKER','DECADES'],['LATIN_JAZZ_GROOVES','EZX_COCKTAIL','EZX_VINTAGE_ROCK'],[]],
 'electronic':[['ELECTRONIC_BEATS','EDM_GROOVES','EZX_ELECTRONIC'],['EZX_ELECTRONIC_EDGE','EZX_DANCE','EZX_SYNTHWAVE','EZX_NUMBER_1_HITS','HITMAKER','EZDRUMMER_3','EZX_ELEMENTS','DISCO_GROOVES'],[]]}
# Which database genre a record must carry in a pack that mixes genres.
GENRES = {'jazz':'Jazz','blues':'Blues','fusion':'Fusion','funk':'Funk','latin':'Latin','electronic':'Electronic'}
OTHER_STYLE = r'bossa|samba|mambo|songo|latin|afro|cha cha|salsa|rumba|calypso|reggae'
LOOPS = ['verse','chorus','bridge','groove']
# Jazz is ride-swing material; a blues set keeps shuffles in the majority.
STRAIGHT_LIMIT = {'jazz':0,'blues':5}
# Pop, rock and folk may borrow a rare metre from any other Toontrack pop/rock library.
BORROW = ['pop','rock','folk']
NOT_BORROWED = r'METAL|DEATH|DOOM|HARDCORE|PUNK|PROG|EXTREME|HELL|DARK|THRASH|BLACK|EVIL|DESTRUCTION|INDUSTRIAL|PERCUSSION|ORCHESTRAL|FILL|MONSTER|TWISTED|CLAUSTROPHOBIC|ACTION|POST-|HIP-HOP|REGGAE|KICKS|DEMOS|EZPLAYER|FIELDS_OF_ROCK'
# One original song feeds at most this many discs, each with its own variations.
SONG_LIMIT = {'bossa':3}


def canonical(part):
    part = re.sub(r'^_EZD2MIDI_', '', part)
    if '@' in part:
        number, label = part.split('@',1)
        part = str(int(number))+'@'+label if number.isdigit() else part
    return re.sub(r'[^a-z0-9@#]', '', part.lower())


def role_of(name, folder, tags):
    text=(name+' '+folder).lower().replace('_',' ')
    if re.search(r'count|swell|crescendo|snare roll|only perc|pickup',text) or tags & {'Count-In','Snare Roll','Cymbal Swell','Jam Track','Percussion'}:return None
    if 'Ending' in tags or re.search(r'ending|outro',text):return 'outro'
    if 'Fill' in tags or 'fill' in text:return 'fill'
    if re.search(r'intro',text):return 'intro'
    if re.search(r'bridge|pre[- ]?chorus|break|build[- ]?up|middle|d section|solo',text):return 'bridge'
    if re.search(r'chorus|drop|coro',text):return 'chorus'
    if re.search(r'verse',text):return 'verse'
    return 'groove'


def declared_feel(src):
    if re.search(r'@SWING_',src,re.I):return 'swing'
    if re.search(r'@STRAIGHT_',src,re.I):return 'straight'
    return None


def density(notes, bars):
    return sum(1 if n in (35,36,38,40,41,43,45,47,48) else .5 for _,n,_ in notes)/max(1,bars)


def rhythm(section):
    """The pattern as heard: which drum on which sixteenth, ignoring touch and microtiming."""
    return frozenset((round(t/120),n) for t,n,_ in section['notes'])


def playable(section, bar, floor):
    """A loop needs at least two of kick, snare and cymbals, and enough hits to carry a bar."""
    kinds={0 if n in (35,36) else 1 if n in (37,38,40) else 2 if n in (42,44,46,49,51,52,53,55,57,59) else 3 for _,n,_ in section['notes']}
    return len(kinds-{3})>=2 and len(section['notes'])/(section['beats']*480/bar)>=floor


def main(root, database, output, template):
    root, output = Path(root), Path(output)
    output.mkdir(parents=True,exist_ok=True)
    files={tuple(canonical(x) for x in p.relative_to(root).parts):p for p in sorted(root.rglob('*.mid'))}
    db=sqlite3.connect('file:'+str(Path(database).resolve())+'?mode=ro',uri=True)
    tags=collections.defaultdict(set)
    for ent,tag in db.execute('select r.EntID,t.Name from REL_ENT_TAGS r join TAGS t on t.ID=r.TagID'):tags[ent].add(tag)
    query='''select e.ID,p.Path,f.Name,e.Name,e.Tempo,e.Length,h.Name,t.Name,g.Name,l.FormattedName,e.LibraryID
      from MIDIENTITY e join PATHS p on e.PathID=p.ID join FILENAMES f on e.FilenameID=f.ID
      join HEADER h on h.ID=e.HeaderID join TIMESIGS t on t.ID=e.TimeSigID
      join GENRE g on g.ID=e.GenreID join LIBRARY l on l.ID=e.LibraryID'''
    records=[];seen=set()
    for id,path,filename,name,bpm,length,header,ts,genre,library,libid in db.execute(query):
        meter=tuple(map(int,ts.split('/'))) if '/' in ts else ()
        if meter not in [(2,4),(3,4),(4,4),(6,8)]:continue
        key=tuple(canonical(x) for x in (path.strip('/')+'/'+filename).split('/'))
        physical=files.get(key)
        if not physical:continue
        # Several packs ship the same files under two names; a file counts once.
        digest=hashlib.sha1(physical.read_bytes()).digest()
        if digest in seen:continue
        seen.add(digest)
        parts=physical.relative_to(root).parts;pack=parts[0]
        role=role_of(name,physical.parent.name,tags[id])
        if not role:continue
        family=None
        records.append(dict(id=id,path=physical,src='EZdrummer/'+physical.relative_to(root).as_posix(),name=name,folder=physical.parent.name,
                            bpm=bpm,beats=length,header=header,ts=meter,genre=genre,pack=pack,short=pack.split('@',1)[-1].upper(),library=library,libid=libid,role=role,
                            family=family,tags=tags[id],declared=declared_feel(physical.as_posix()),folders='/'.join(parts[1:-1])))
    # A header names one song when its files share a tempo; a generic header (many tempi)
    # is split by folder, and a header holding a single file joins its same-named siblings.
    headers=collections.defaultdict(list)
    for r in records:headers[(r['pack'],r['header'])].append(r)
    for (pack,header),rs in headers.items():
        song=re.sub(r'\s*/?\s*\d+(-\d+)?\s*BPM.*$','',header,flags=re.I) if 'BPM' in header.upper() and len(rs)<4 else header
        generic='BPM' not in header.upper() and len({r['bpm'] for r in rs})>3
        for r in rs:r['family']=(pack,song,r['ts'],r['folders'] if generic else '')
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
    by_src={r['src']:r for r in records}
    @functools.lru_cache(maxsize=None)
    def material(src):
        r=by_src[src]
        try:return read_midi(r['path'],r['ts'],r['beats'],maps[r['libid']])
        except ValueError as error:rejected[str(error)]+=1;return None
    def tier(r,style):
        for i,names in enumerate(PACKS[style]):
            if r['short'] in names:return i
        return len(PACKS[style]) if style in BORROW and not re.search(NOT_BORROWED,r['short']) else None
    def fits(r,style):
        text=(r['header']+' '+r['src']).lower()
        if tier(r,style) is None:return False
        if 'PROGRESSIVE' in r['short']:return False
        if style=='bossa':return 'bossa' in text or (tier(r,style)==1 and 'samba' in text)
        if style=='latin':return r['genre']=='Latin' and 'bossa' not in text
        if style in GENRES:
            if r['genre']!=GENRES[style]:return False
            return style in ('latin',) or not re.search(OTHER_STYLE,text)
        if r['genre']!='Pop/Rock/Country':return False
        if 'EZD_POP#ROCK' in r['short']:return r['header'] in (['Pop/Rock Grooves','Ballad Grooves','Sidestick Grooves'] if style=='pop' else ['Pop/Rock Grooves'])
        return True
    def fingerprint(section):return tuple(tuple(n) for n in section['notes'])
    def compatible(r,section,feel):
        if not same_feel(measure_feel([n[0]+section['sourceStart'] for n in section['notes']],r['ts']),feel):return False
        return not r['declared'] or feel=='neutral' or r['declared']==('straight' if feel=='straight' else 'swing')
    def time_tag(r):return next((t for t in ('Half Time','Double Time') if t in r['tags']),'Normal Time')
    used=collections.Counter();used_patterns=set();used_rhythms=set();relaxed=collections.Counter();family_usage=collections.Counter()
    def cut(role,r,bar):
        a=material(r['src'])
        if not a:return None
        try:
            if role in ('verse','chorus','bridge'):
                s=trim_loop_tail(slice_section(a,r['src'],a['bar']*(8 if a['length']>4*a['bar'] else 4)))
            elif role=='intro':s=intro_cut(a,r['src'],bar,r['role'] in LOOPS)
            elif role=='fill':s=slice_section(a,r['src'],bar,tail=True,lead=LEAD)
            else:
                if a['length']<2*bar:return None
                s=slice_section(a,r['src'],2*bar,tail=True,lead=LEAD);s['notes']=clean_outro(s['notes'],bar)
        except ValueError:return None
        if not s['notes'] or s['notes'][0][0]!=0:return None
        return s
    out=[];report=[];meter_changes=[];missing=[]
    for group in json.load(open(template))['styles']:
        style=group['style'];pool=[r for r in records if fits(r,style)]
        families=collections.defaultdict(list)
        for r in pool:families[r['family']].append(r)
        for rs in families.values():rs.sort(key=lambda r:(r['folder'],r['name'],r['src']))
        pack_usage=collections.Counter();feels=collections.Counter();discs=[]
        def attempt(family,meter,strict):
            rs=families[family];bar=round(meter[0]*4/meter[1]*480);half=meter in [(4,4),(6,8)]
            taken=set();shapes=set();floor=meter[0]+1 if meter[1]==4 else 4
            def free(r,s,loop=False):
                if r['src'] in taken or fingerprint(s) in shapes:return False
                if loop and (rhythm(s) in shapes or not playable(s,bar,floor)):return False
                if not strict:return True
                return not used[r['src']] and fingerprint(s) not in used_patterns and not (loop and rhythm(s) in used_rhythms)
            def first(role,candidates,feel,check=None):
                loop=role in ('chorus','bridge')
                for r in candidates:
                    s=cut(role,r,bar)
                    if not s or not free(r,s,loop) or not compatible(r,s,feel):continue
                    if check and not check(r,s):continue
                    taken.add(r['src']);shapes.add(fingerprint(s))
                    if loop:shapes.add(rhythm(s))
                    return r,s
                return None
            labelled=[r for r in rs if r['role']=='verse']
            grooves=[r for r in rs if r['role']=='groove']
            verse=None
            # Electronic songs have no verse: their breakdown is the quiet section.
            for v in labelled or grooves or sorted([r for r in rs if r['role']=='bridge'],key=lambda r:'breakdown' not in r['folder'].lower()):
                if not 50<=v['bpm']<=200:continue
                s=cut('verse',v,bar)
                if not s or not free(v,s,True):continue
                feel=measure_feel([n[0] for n in s['notes']],meter)
                if v['declared'] and feel!='neutral' and v['declared']!=('straight' if feel=='straight' else 'swing'):continue
                if feel=='neutral':feel=v['declared']
                if not feel:continue
                if feel=='straight' and meter[1]==4 and feels['straight']>=STRAIGHT_LIMIT.get(style,99):continue
                verse=(v,s);taken.add(v['src']);shapes.update([fingerprint(s),rhythm(s)]);break
            if not verse:return None
            v,vs=verse;weight=density(vs['notes'],vs['beats']*480/bar)
            def near(r):return abs(r['bpm']-v['bpm'])<=max(8,v['bpm']*.12) and time_tag(r)==time_tag(v)
            others=sorted([r for r in pool if r['ts']==meter and r['family']!=family and near(r)],key=lambda r:(tier(r,style),abs(r['bpm']-v['bpm']),r['src']))
            def from_song(roles):return [r for role in roles for r in rs if r['role']==role]
            def elsewhere(roles):return [r for role in roles for r in others if r['role']==role]
            fuller=lambda r,s:density(s['notes'],s['beats']*480/bar)>=weight*.95
            chorus=first('chorus',from_song(['chorus']),feel,fuller) or first('chorus',from_song(['chorus']),feel) or first('chorus',[r for r in from_song(['groove','verse']) if r['folder']!=v['folder']],feel,fuller) \
                or first('chorus',from_song(['groove','verse','bridge']),feel,fuller) or first('chorus',elsewhere(['chorus','groove']),feel,fuller)
            if not chorus:return None
            apart={v['folder'],chorus[0]['folder']}
            bridge=first('bridge',from_song(['bridge']),feel) or first('bridge',[r for r in from_song(['groove','verse','chorus']) if r['folder'] not in apart],feel) \
                or first('bridge',from_song(['groove','verse','chorus']),feel) or first('bridge',elsewhere(['bridge','groove']),feel)
            if not bridge:return None
            whole=lambda r,s:r['beats']*480>=bar
            fill=first('fill',from_song(['fill']),feel,whole) or first('fill',elsewhere(['fill']),feel,whole) or first('fill',from_song(['fill'])+elsewhere(['fill']),feel)
            if not fill:return None
            def second_half(r,s):
                if not half:return True
                try:b=slice_section(material(r['src']),r['src'],bar//2,start=s['sourceStart']+bar//2,lead=LEAD)
                except ValueError:return False
                return same_feel(measure_feel([n[0]+b['sourceStart'] for n in b['notes']],meter),feel)
            intro=first('intro',from_song(['intro']),feel,second_half) or first('intro',from_song(['fill','groove','verse']),feel,second_half) \
                or first('intro',elsewhere(['intro','fill','groove']),feel,second_half)
            if not intro:return None
            def best_outro(candidates):
                scored=[]
                for r in candidates:
                    s=cut('outro',r,bar)
                    if not s or not free(r,s) or not compatible(r,s,feel):continue
                    scored.append((outro_score(s['notes'],bar,4*480/meter[1],material(r['src'])['length']),len(scored),r,s))
                    if len(scored)>=24:break
                if not scored:return None
                _,_,r,s=min(scored);taken.add(r['src']);return r,s
            outro=best_outro(from_song(['outro'])) or best_outro(from_song(['fill','groove','verse','chorus','bridge'])) or best_outro(elsewhere(['outro','fill','groove']))
            if not outro:return None
            ia=intro[1]
            ib=slice_section(material(ia['src']),ia['src'],bar//2,start=ia['sourceStart']+bar//2,lead=LEAD) if half else dict(ia)
            return v,feel,dict(introA=ia,introB=ib,verse=vs,chorus=chorus[1],bridge=bridge[1],fill=fill[1],outro=outro[1])
        for index,old in enumerate(group['discs']):
            # A curated template (strictMeter) never trades a missing metre for 4/4: that disc is simply not made.
            desired=tuple(old['ts']);meters=[desired]+([(4,4)] if desired!=(4,4) and not group.get('strictMeter') else [])
            chosen=None
            for meter in meters:
                order=sorted([f for f in families if f[2]==meter and family_usage[f]<SONG_LIMIT.get(style,2)],key=lambda f:(family_usage[f],tier(families[f][0],style),pack_usage[f[0]],-len({r['role'] for r in families[f]}),hashlib.md5(repr(f).encode()).hexdigest()))
                for strict in (True,False):
                    for family in order:
                        chosen=attempt(family,meter,strict)
                        if chosen:break
                    if chosen:
                        if not strict:relaxed[style]+=1
                        break
                if chosen:break
            if not chosen:
                if group.get('strictMeter'):missing.append(dict(style=style,ts=list(desired)));continue
                raise RuntimeError(f'{style} disc {index}: no original source set')
            v,feel,sections=chosen
            for k,s in sections.items():used[s['src']]+=k!='introB'
            for k,s in sections.items():
                if k!='introB':used_patterns.add(fingerprint(s))
                if k in ('verse','chorus','bridge'):used_rhythms.add(rhythm(s))
            family_usage[v['family']]+=1;pack_usage[v['pack']]+=1;feels[feel if v['ts'][1]==4 else 'compound']+=1
            tempos=[material(s['src'])['bpm'] or by_src[s['src']]['bpm'] for s in sections.values()]
            bpm=round(sum(tempos)/len(tempos));bpm=max(40,min(300,bpm))
            name=v['header']+' · '+v['name']+' · '+v['library']
            discs.append(dict(name=name,bpm=bpm,ts=list(v['ts']),feel=feel,sections=sections))
            if v['ts']!=desired:meter_changes.append(dict(style=style,disc=len(discs)-1,old=list(desired),new=list(v['ts'])))
            report.append(dict(style=style,disc=len(discs)-1,source=v['src'],id=v['id'],sha256=hashlib.sha256(v['path'].read_bytes()).hexdigest(),feel=feel,song=' | '.join(str(x) for x in v['family'] if x),
                               roles={k:by_src[s['src']]['role'] for k,s in sections.items()},sameSong={k:by_src[s['src']]['family']==v['family'] for k,s in sections.items()}))
        out.append(dict(style=style,packs=sorted({by_src[s['src']]['library'] for d in discs for s in d['sections'].values()}),discs=discs))
        print(style,len(discs),dict(collections.Counter(tuple(d['ts']) for d in discs)),dict(feels),dict(pack_usage),flush=True)
    print('relaxed uniqueness',dict(relaxed),'songs on two or more discs',sum(1 for n in family_usage.values() if n>1),flush=True)
    (output/'drumDiscs.json').write_text(json.dumps(dict(ppq=480,styles=out),separators=(',',':'),ensure_ascii=False))
    (output/'drumSources.json').write_text(json.dumps(dict(policy='Original Toontrack MIDI; verified core GM mapping, 38/40 distinct; unsupported articulations excluded; no generated velocities.',
       matchedIndexRows=len(records),physicalFiles=len(files),mapping=GM_MAP,mappingByPack={r['pack']:maps[r['libid']] for r in records},rejected=dict(rejected),meterChanges=meter_changes,missingMeters=missing,discs=report),indent=2,ensure_ascii=False))
    outros=[dict(style=g['style'],disc=d['name'],src=d['sections']['outro']['src'],preferredFinish=not outro_score(d['sections']['outro']['notes'],round(d['ts'][0]*4/d['ts'][1]*480),4*480/d['ts'][1],round(d['sections']['outro']['beats']*480))[0]) for g in out for d in g['discs']]
    (output/'drumOutroSources.json').write_text(json.dumps(outros,indent=2,ensure_ascii=False))
    print('Total',len(report),'meter changes',meter_changes,flush=True)

if __name__=='__main__':main(*sys.argv[1:])
