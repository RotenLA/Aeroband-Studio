"""Source selection only: explicit MIDI BPM, metre/feel, section density and reuse."""
import math

def feel(tags, header):
    text=header.lower()
    if 'Swing' in tags or 'swing' in text or 'shuffle' in text:return 'swing'
    if 'Straight' in tags or 'straight' in text:return 'straight'
    return 'unknown'

def choose(pool, target, genres, groove, role, used, verse=None, previous=None, drum_notes=(), bar=4, slap_preference=0):
    # Never interpret a slow recording as double-time just to make its BPM fit.
    near=[r for r in pool if abs(r['bpm']-target)<=25]
    window=25
    if not near:near=[r for r in pool if abs(r['bpm']-target)<=30];window=30
    if not near:
        closest=min(abs(r['bpm']-target) for r in pool)
        near=[r for r in pool if abs(r['bpm']-target)==closest];window=closest
    if groove!='unknown':
        same=[r for r in near if r['feel']==groove]
        uncertain=[r for r in near if r['feel']=='unknown']
        if same:near=same
        elif uncertain:near=uncertain
    genre_pool=[r for r in near if r['genre'] in genres]
    if genre_pool:near=genre_pool
    if verse:
        compatible=[r for r in near if all(not verse[k] or r[k] for k in ('heavySlap','walking'))]
        if compatible:near=compatible
        elif abs(verse['bpm']-target)<=30:near=[verse]
    distinct=[r for r in near if not previous or r['id'] not in previous]
    if distinct:near=distinct
    if role=='chorus' and verse:
        fuller=[r for r in near if verse['density']<=r['density']<=max(verse['density']*1.7,verse['density']+3)]
        if fuller:near=fuller
    labels={'verse':'verse','chorus':'chorus','bridge':'bridge','introA':'intro','introB':'intro','fill':'fill','outro':'ending'}
    anchors=[n[0]/480%bar for n in drum_notes if n[1] in (35,36,38,40)]
    def alignment(r):
        if not anchors:return 0
        positions=[n[0]%bar for n in r.get('notes',[]) if n[2]>=49]
        if not positions:return 0
        return sum(min(min(abs(x-y),bar-abs(x-y)) for y in anchors) for x in positions)/len(positions)
    def score(r):
        label=labels[role] in r['name'].lower() or (role=='fill' and 'Fill' in r['tags'])
        family=0 if verse and r['header']==verse['header'] else 1
        genre=genres.index(r['genre']) if r['genre'] in genres else len(genres)+2
        density_target={'verse':5,'chorus':max(6,verse['density']*1.25) if verse else 7,'bridge':verse['density'] if verse else 5}.get(role,5)
        density=abs(r['density']-density_target)
        # A bridge should contrast its source/phrase, not just be denser again.
        slap_bonus=slap_preference*min(.75,r.get('slapRatio',0))
        return abs(r['bpm']-target)*1.5+genre*5+(0 if label else 10)+family*3+density*3+used[r['id']]*2+alignment(r)*6-slap_bonus
    source=min(near,key=lambda r:(score(r),r['id']))
    return source,dict(window=window,tempoDifference=round(abs(source['bpm']-target),3),genreFallback=source['genre'] not in genres,feelFallback=groove!='unknown' and source['feel']!=groove)
