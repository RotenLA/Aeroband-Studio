"""Curate real GM notes; preserve timing, prefer naturally sounding section starts.
Usage: python3 scripts/build-drum-discs.py 'Mega Pack GM.zip'
"""
import sys, re, json, zipfile, io, functools, mido, os
from drum_outro import clean_outro, outro_score
def tempo_of(path):
  "Tempo from the file's own Set Tempo meta event; never guessed from the file name."
  v=read(path).get('bpm'); return v if v and 40<=v<=300 else None
def disc_bpm(srcs):
  t=[v for v in map(tempo_of,srcs) if v]
  return round(sum(t)/len(t)) if t else 120
Z = zipfile.ZipFile(sys.argv[1]); PPQ=480
FILES=sorted(n for n in Z.namelist() if n.lower().endswith('.mid') and not re.search(r'preview|full.song|count.in',n,re.I))
STYLES=[('pop',30,['Ballads GM','Variety Pack GM']),('rock',30,['Contemporary Rock GM','Classic Rock GM','Rock Essentials 1 GM','Rock Essentials 2 GM']),('folk',30,['Country GM','Country Outlaws GM','Ballads GM']),('jazz',15,['Jazz GM','Jazz Buddy GM']),('blues',15,['Blues GM','Blues Classics GM','Blues Rock GM']),('fusion',15,['Fusion GM']),('funk',15,['Retro Funk GM','Funk HH RB GM']),('latin',15,['World Beats GM']),('bossa',15,['World Beats GM']),('electronic',15,['Electronic GM','Breakbeats GM'])]
@functools.lru_cache(None)
def read(p):
 m=mido.MidiFile(file=io.BytesIO(Z.read(p))); notes=[]; end=0; num,den=4,4; bpm=None
 for tr in m.tracks:
  tick=0
  for e in tr:
   tick+=e.time; t=round(tick*PPQ/m.ticks_per_beat)
   if e.type=='time_signature' and tick==0:num,den=e.numerator,e.denominator
   if e.type=='set_tempo' and bpm is None:bpm=mido.tempo2bpm(e.tempo)
   if e.type=='note_on' and e.velocity>0:notes.append([t,e.note,e.velocity])
   end=max(end,t)
 bar=round(num*4/den*PPQ)
 return {'bpm':bpm,'ts':[num,den],'bar':bar,'len':max(bar,((end+bar-1)//bar)*bar),'notes':sorted(notes)}
def valid(s):return s['ts'] in [[2,4],[3,4],[4,4],[6,8]] and bool(s['notes']) and all(35<=n[1]<=81 for n in s['notes'])
def cut(s,start,length):return [[t-start,n,v] for t,n,v in s['notes'] if start<=t<start+length]
def loop(s,length):return [[t+k*s['len'],n,v] for k in range((length+s['len']-1)//s['len']) for t,n,v in s['notes'] if t+k*s['len']<length]
def family(p):
 a=p.split('/');return '/'.join(a[:4]) if a[2] in ['4-4 Grooves','6-8 Grooves','3-4 Grooves'] else '/'.join(a[:3])
def isfill(p):return bool(re.search(r'fill|outro|ending|intro|crash|break',p.split('/')[-1],re.I) or re.search(r'/[^/]*(fill|outro|intro)[^/]*/',p,re.I))
def section(p,bars=None,tail=False,half=False):
 s=read(p); length=(s['bar']//2 if half else s['bar']) if bars is None else bars*s['bar']
 start=max(0,s['len']-length) if tail else 0
 notes=cut(s,start,length) if tail else loop(s,length)
 if bars==2 and tail:notes=clean_outro(notes,s['bar'])
 return dict(beats=length/PPQ,notes=notes,src=p)
def choose(pool,ts,kind,half=False):
 eligible=[]
 for p in pool:
  s=read(p)
  if not valid(s) or s['ts']!=ts:continue
  sec=section(p,bars=2 if kind=='outro' else None,tail=True,half=half)
  if not sec['notes']:continue
  # Choose alternatives before ever shifting notes. Leading rests kept if every candidate has them.
  full=section(p,tail=True)
  score=((sec['notes'][0][0]!=0, *outro_score(sec['notes'],s['bar'],4*PPQ/ts[1],s['len']), 0 if kind in p.lower() else 1)
         if kind=='outro' else (sec['notes'][0][0]!=0, 0 if kind in p.lower() else 1, abs(s['len']-s['bar'])))
  eligible.append((score,p))
 return min(eligible)[1] if eligible else None
if '--roles-only' in sys.argv:
 # Re-pick verse/chorus/bridge from the same original song family: never edit notes, only choose files.
 # Names from the pack win (Verse/Chorus/Bridge); otherwise density decides (verse sparser, chorus denser, bridge contrasts).
 data=json.load(open('src/data/drumDiscs.json'));report=[]
 verses={d['sections']['verse']['src'] for g in data['styles'] for d in g['discs']}
 def main(p):
  s=read(p);bars=8 if s['len']>4*s['bar'] else 4;return section(p,bars=bars)
 def dens(p):
  s=read(p);sec=main(p);return len(sec['notes'])/max(1,sec['beats']*PPQ/s['bar'])
 def named(ps,word):
  return [p for p in ps if re.search(word,p.split('/')[-1],re.I)]
 for group in data['styles']:
  for d in group['discs']:
   vp=d['sections']['verse']['src'];v=read(vp)
   fam=[p for p in FILES if family(p)==family(vp) and not isfill(p)]
   ok=[p for p in fam if valid(read(p)) and read(p)['ts']==v['ts'] and read(p)['notes'][0][0]==0]
   if vp not in ok:ok.append(vp)
   dn={p:dens(p) for p in ok}
   # Each disc keeps its own verse groove; a named Verse replaces it only when no other disc uses that file.
   nv=[p for p in named(ok,'verse') if p==vp or p not in verses];verse=min(nv,key=lambda p:(p!=vp and 'verse' in vp.split('/')[-1].lower(),dn[p],'alt' in p.lower())) if nv else vp;verses.discard(vp);verses.add(verse)
   rest=[p for p in ok if p!=verse]
   nc=[p for p in named(rest,r'(?<!pre)(?<!pre )chorus')];denser=[p for p in rest if dn[p]>dn[verse]*1.05]
   chorus=(max(nc,key=lambda p:dn[p]) if nc else max(denser,key=lambda p:dn[p]) if denser else d['sections']['chorus']['src'])
   rest=[p for p in rest if p!=chorus]
   nb=named(rest,'bridge')
   bridge=(nb[0] if nb else max(rest,key=lambda p:abs(dn[p]-dn[verse])) if rest else d['sections']['bridge']['src'])
   picks={'verse':verse,'chorus':chorus,'bridge':bridge}
   for k,src in picks.items():
    if d['sections'][k]['src']!=src:d['sections'][k]=main(src)
   d['bpm']=disc_bpm([x['src'] for x in d['sections'].values()])
   report.append({'style':group['style'],'disc':d['name'],**{k:os.path.basename(x) for k,x in picks.items()},'density':{k:round(dens(x),2) for k,x in picks.items()},'byName':{'verse':bool(nv),'chorus':bool(nc),'bridge':bool(nb)}})
 with open('src/data/drumDiscs.json','w') as f:json.dump(data,f,separators=(',',':'))
 with open('src/data/drumRoleSources.json','w') as f:json.dump(report,f,ensure_ascii=False,indent=2)
 print('discs',len(report),'chorus denser',sum(r['density']['chorus']>r['density']['verse'] for r in report),'named',sum(all(r['byName'].values()) for r in report),flush=True)
 raise SystemExit(0)
if '--outros-only' in sys.argv:
 data=json.load(open('src/data/drumDiscs.json'));report=[]
 for group in data['styles']:
  pool=[p for p in FILES if p.split('/')[1] in group['packs']]
  if group['style']=='bossa':pool=[p for p in pool if 'bossa' in p.lower()]
  if group['style']=='latin':pool=[p for p in pool if 'bossa' not in p.lower() and any(x in p.lower() for x in ['samba','rumba','mambo','cha cha','tumbao','songo','baiao','merengue','mozambique','bembe'])]
  candidates=[p for p in pool if re.search(r'outro|ending',p,re.I)] or [p for p in pool if isfill(p)]
  for d in group['discs']:
   old=d['sections']['outro']['src']
   p=choose(sorted(set(candidates+[old])),d['ts'],'outro') or old
   d['sections']['outro']=section(p,bars=2,tail=True)
   d['bpm']=disc_bpm([s['src'] for s in d['sections'].values()])
   s=read(p);score=outro_score(d['sections']['outro']['notes'],s['bar'],4*PPQ/d['ts'][1],s['len'])
   report.append({'style':group['style'],'disc':d['name'],'src':p,'preferredFinish':not score[0]})
 with open('src/data/drumDiscs.json','w') as f:json.dump(data,f,separators=(',',':'))
 with open('src/data/drumOutroSources.json','w') as f:json.dump(report,f,ensure_ascii=False,indent=2)
 print('outros',len(report),'preferred endings',sum(r['preferredFinish'] for r in report),flush=True)
 raise SystemExit(0)
out=[]; used=set(); reports=[]
for style,count,packs in STYLES:
 pool=[p for p in FILES if p.split('/')[1] in packs]
 if style=='bossa':pool=[p for p in pool if 'bossa' in p.lower()]
 if style=='latin':pool=[p for p in pool if 'bossa' not in p.lower() and any(x in p.lower() for x in ['samba','rumba','mambo','cha cha','tumbao','songo','baiao','merengue','mozambique','bembe'])]
 grooves=[p for p in pool if not isfill(p)]
 # Round-robin families, so variants do not monopolise the collection.
 groups={}
 for p in grooves:groups.setdefault(family(p),[]).append(p)
 ordered=[]
 while any(groups.values()):
  for g in groups.values():
   if g:ordered.append(g.pop(0))
 discs=[]; extra=[]
 # Time-signature mix: 4/4 and 3/4 lead, 6/8 and 2/4 add variety; shortfalls are refilled afterwards.
 share={(4,4):.47,(3,4):.3,(6,8):.15,(2,4):.08}
 quota={k:max(1,round(count*v)) for k,v in share.items()}; quota[(4,4)]+=count-sum(quota.values())
 have={k:0 for k in quota}
 for vp in ordered:
  if len(discs)==count:break
  tk=tuple(read(vp)['ts'])
  if tk in have and have[tk]>=quota[tk] and len(extra)>=count:continue
  if vp in used:continue
  v=read(vp)
  if not valid(v) or v['notes'][0][0]!=0:continue
  related=[p for p in pool if family(p)==family(vp)]
  variants=[p for p in related if not isfill(p) and p!=vp and valid(read(p)) and read(p)['ts']==v['ts'] and read(p)['notes'][0][0]==0]
  if not variants:variants=[vp]
  fills=[p for p in related if isfill(p)]
  # Some rhythm libraries keep their fills in pack-level sibling folders.
  if not fills:fills=[p for p in pool if isfill(p)]
  fp=choose(fills,v['ts'],'fill')
  if not fp:continue
  ip=choose([p for p in fills if 'intro' in p.lower()] or fills,v['ts'],'intro',half=v['ts'] in [[4,4],[6,8]]) or fp
  op=choose([p for p in fills if 'outro' in p.lower() or 'ending' in p.lower()] or fills,v['ts'],'outro') or fp
  cp=next((p for p in variants if 'chorus' in p.lower()),variants[0]); bp=next((p for p in variants if p!=cp),vp)
  def main(p):
   s=read(p);bars=8 if s['len']>4*s['bar'] else 4;return section(p,bars=bars)
  half=v['ts'] in [[4,4],[6,8]]
  ib=choose(fills,v['ts'],'intro',half=half) or ip
  secs={'introA':section(ip,tail=True),'introB':section(ib,tail=True,half=half),'verse':main(vp),'chorus':main(cp),'bridge':main(bp),'fill':section(fp,tail=True),'outro':section(op,bars=2,tail=True)}
  # A and B share the same complete bar, with B cropped from its second half.
  for alt in [ip]+related+[p for p in pool if p not in related]:
   a=read(alt)
   if not valid(a) or a['ts']!=v['ts']:continue
   sa=section(alt,tail=True); sb=section(alt,tail=True,half=half)
   if sa['notes'] and sb['notes'] and sa['notes'][0][0]==0 and sb['notes'][0][0]==0:
    secs['introA']=sa;secs['introB']=sb;break
  # Reuse close-style sources instead of time-shifting natural rests.
  for key,sec in list(secs.items()):
   if key in ['introA','introB'] or (sec['notes'] and sec['notes'][0][0]==0):continue
   candidates=related+[p for p in pool if p not in related]
   for alt in candidates:
    a=read(alt)
    if not valid(a) or a['ts']!=v['ts']:continue
    altsec=section(alt,bars=2 if key=='outro' else None,tail=True,half=key=='introB' and half)
    if altsec['notes'] and altsec['notes'][0][0]==0:
     secs[key]=altsec;break
  if any(not s['notes'] or s['notes'][0][0]!=0 for s in secs.values()):continue
  # No zero-padding. Short OUTRO material is held to the strict 2-bar duration.
  rests={k:s['notes'][0][0] for k,s in secs.items() if s['notes'][0][0]>0}
  if rests:reports.append(dict(style=style,source=vp,retainedRests=rests))
  bpm=disc_bpm([s['src'] for s in secs.values()])
  d=dict(name=os.path.basename(vp)[:-4],bpm=bpm,ts=v['ts'],sections=secs,_i=len(discs)+len(extra))
  if have[tk]<quota[tk]:discs.append(d);have[tk]+=1;used.add(vp)
  elif len(extra)<count and vp not in used:d['_vp']=vp;extra.append(d)
 prio=[(4,4),(3,4),(6,8),(2,4)]
 extra.sort(key=lambda d:prio.index(tuple(d['ts'])))
 for d in extra:
  if len(discs)==count:break
  discs.append(d);used.add(d.pop('_vp'))
 discs.sort(key=lambda d:d.pop('_i'))
 for d in extra:d.pop('_i',None);d.pop('_vp',None)
 if len(discs)<count:raise SystemExit(f'{style}: {len(discs)}/{count} usable')
 out.append(dict(style=style,packs=packs,discs=discs));print(style,len(discs),{k:sum(tuple(d['ts'])==k for d in discs) for k in prio},flush=True)
os.makedirs('src/data',exist_ok=True)
with open('src/data/drumDiscs.json','w') as f:json.dump(dict(ppq=PPQ,styles=out),f,separators=(',',':'))
with open('src/data/drumSources.json','w') as f:json.dump(dict(policy='Original timing; naturally sounding alternatives preferred. Short tails held to 2 bars.',retainedRests=reports),f,ensure_ascii=False,indent=2)
print('total',sum(len(s['discs']) for s in out),'retained-rest sections',len(reports),flush=True)
