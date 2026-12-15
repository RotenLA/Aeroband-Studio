"""Re-cut INTRO/FILL/OUTRO of the delivered discs so early downbeat hits survive the cut.
Selection, sources and every other note stay as delivered; the old cut must reproduce first.
Usage: python scripts/restore-drum-entries.py extracted-MIDI data-dir
"""
import sys, json, collections
from pathlib import Path
from ezdrummer import read_midi, slice_section, trim_loop_tail, intro_cut, LEAD
from drum_outro import clean_outro


def main(root, data):
    root, data = Path(root), Path(data)
    discs = json.loads((data/'drumDiscs.json').read_text())
    report = json.loads((data/'drumSources.json').read_text())
    maps = {k:{int(a):b for a,b in v.items()} for k,v in report['mappingByPack'].items()}
    counts = collections.Counter()
    roles = {(d['style'], d['disc']): d['roles'] for d in report['discs']}
    def material(section, ts):
        rel = section['src'].removeprefix('EZdrummer/')
        m = read_midi(root/rel, ts, section['sourcePeriod']/480, maps[rel.split('/')[0]])
        if m['length'] != section['sourcePeriod']: raise RuntimeError('Source period changed: '+rel)
        return m
    def keep(old, new):
        return {**new, **{k:v for k,v in old.items() if k not in new}}
    for group in discs['styles']:
        for index, disc in enumerate(group['discs']):
            ts = tuple(disc['ts']); bar = round(ts[0]*4/ts[1]*480); half = ts in [(4,4),(6,8)]
            sections = disc['sections']
            for role in ['introA','fill','outro']:
                old = sections[role]; length = round(old['beats']*480); m = material(old, ts)
                def cut(lead):
                    s = slice_section(m, old['src'], length, tail=True, lead=lead)
                    if role == 'outro': s['notes'] = clean_outro(s['notes'], bar)
                    return s
                new = intro_cut(m, old['src'], length, roles[group['style'], index]['introA'] in ['verse','groove']) if role == 'introA' else cut(LEAD)
                if old['notes'] not in (cut(0)['notes'], cut(LEAD)['notes'], new['notes']): raise RuntimeError(f"{group['style']} {disc['name']} {role}: delivered cut not reproducible")
                if new['sourceStart'] != old['sourceStart']: counts['introA moved to a bar with a downbeat'] += 1
                if not new['notes'] or new['notes'][0][0] != 0: raise RuntimeError('Cut no longer starts on the beat')
                if new['notes'] != old['notes']: counts[role] += 1
                sections[role] = keep(old, new)
            a = sections['introA']; old = sections['introB']
            if half:
                try: new = slice_section(material(a, ts), a['src'], bar//2, start=a['sourceStart']+bar//2, lead=LEAD)
                except ValueError: new = None; counts['introB kept'] += 1
            else: new = {k:v for k,v in a.items() if k != 'sourceBpm'}
            if new:
                if new['notes'] != old['notes']: counts['introB'] += 1
                sections['introB'] = keep(old, new)
            for role in ['verse','chorus','bridge']:
                before = len(sections[role]['notes']); trim_loop_tail(sections[role])
                if len(sections[role]['notes']) != before: counts[role+' tail'] += 1
    (data/'drumDiscs.json').write_text(json.dumps(discs, separators=(',',':'), ensure_ascii=False))
    print(dict(counts))

if __name__ == '__main__': main(*sys.argv[1:])
