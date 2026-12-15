"""Source selection only: explicit MIDI BPM, metre/feel, section density and reuse."""
import math

def feel(tags, header):
    text=header.lower()
    if 'Swing' in tags or 'swing' in text or 'shuffle' in text:return 'swing'
    if 'Straight' in tags or 'straight' in text:return 'straight'
    return 'unknown'

def choose(pool, target, genres, groove, role, used, verse=None, previous=None, drum_notes=(), bar=4, slap_preference=0, fits=None, avoid=(), borrow=True):
    """Filters run in this order and each only narrows when something is left:
    feel, tempo window, style, verse technique, not already in this disc, chorus weight,
    least used anywhere. The score only ranks what survives."""
    # fits(r): 2 = same feel, 1 = no clashing subdivision, 0 = clashes.
    if fits is None:
        fits=lambda r:2 if groove=='unknown' or r['feel']==groove else 1 if r['feel'] in ('unknown','neutral') else 0
    fresh=lambda r:not used[r['id']] and not (previous and r['id'] in previous)
    reach=[r for r in pool if abs(r['bpm']-target)<=30]
    # A line with no clashing subdivision joins in once the disc's own feel has nothing unplayed.
    for level in (2,1,2):
        matched=[r for r in reach if fits(r)>=level]
        if matched and (level==1 or any(fresh(r) for r in matched) or not any(fits(r)==1 for r in reach)):
            pool=[r for r in pool if fits(r)>=level];break
    # Never interpret a slow recording as double-time just to make its BPM fit.
    near=[r for r in pool if abs(r['bpm']-target)<=25]
    window=25
    wide=[r for r in pool if abs(r['bpm']-target)<=30]
    if not near or (not any(fresh(r) for r in near) and any(fresh(r) for r in wide)):near=wide;window=30
    if not near:
        closest=min(abs(r['bpm']-target) for r in pool)
        near=[r for r in pool if abs(r['bpm']-target)==closest];window=closest
    genre_pool=[r for r in near if r['genre'] in genres]
    # Stay in the style while it still has an unplayed line; only then borrow a neighbouring
    # genre's unplayed line instead of repeating one. Idiomatic styles (borrow=False) repeat
    # across discs rather than borrow, but never play one line for two parts of a disc.
    wider=[r for r in near if not used[r['id']] and r['genre'] not in genres and r['genre'] not in avoid]
    if not genre_pool:near=[r for r in near if r['genre'] not in avoid] or near
    elif borrow:near=genre_pool if any(not used[r['id']] for r in genre_pool) else genre_pool+wider
    else:near=genre_pool if any(not (previous and r['id'] in previous) for r in genre_pool) else genre_pool+wider
    if verse:
        compatible=[r for r in near if all(not verse[k] or r[k] for k in ('heavySlap','walking'))]
        if compatible:near=compatible
        elif abs(verse['bpm']-target)<=30:near=[verse]
    distinct=[r for r in near if not previous or r['id'] not in previous]
    if distinct:near=distinct
    if role=='chorus' and verse:
        fuller=[r for r in near if verse['density']<=r['density']<=max(verse['density']*1.7,verse['density']+3)]
        if fuller:near=fuller
    # A source another disc already plays is the last resort, not a small penalty.
    least=min(used[r['id']] for r in near)
    near=[r for r in near if used[r['id']]==least]
    labels={'verse':'verse','chorus':'chorus','bridge':'bridge','introA':'intro','introB':'intro','fill':'fill','outro':'ending'}
    anchors=[n[0]/480%bar for n in drum_notes if n[1] in (35,36,38,40)]
    def alignment(r):
        if not anchors:return 0
        positions=[n[0]%bar for n in r.get('notes',[]) if n[2]>=49]
        if not positions:return 0
        return sum(min(min(abs(x-y),bar-abs(x-y)) for y in anchors) for x in positions)/len(positions)
    def score(r):
        label=labels[role] in r['name'].lower() or (role=='fill' and 'Fill' in r['tags'])
        # Parts written for one bass song belong together, like the drum parts.
        family=0 if verse and r['header']==verse['header'] else 1
        genre=genres.index(r['genre']) if r['genre'] in genres else len(genres)+2
        density_target={'verse':5,'chorus':max(6,verse['density']*1.25) if verse else 7,'bridge':verse['density'] if verse else 5}.get(role,5)
        density=abs(r['density']-density_target)
        slap_bonus=slap_preference*min(.75,r.get('slapRatio',0))
        return abs(r['bpm']-target)*1.5+genre*5+(0 if label else 10)+family*8+density*3+alignment(r)*6-slap_bonus
    source=min(near,key=lambda r:(score(r),r['id']))
    return source,dict(window=window,tempoDifference=round(abs(source['bpm']-target),3),genreFallback=source['genre'] not in genres,feelFallback=fits(source)<2,reused=used[source['id']])
