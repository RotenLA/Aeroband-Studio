"""Build src/data/drumDiscs.json from the user's Groove Monkee Mega Pack GM folder.
Usage: python3 scripts/build-drum-discs.py "/path/to/Mega Pack GM"
Notes are copied from the source MIDI (already GM drum keys); only section cutting/looping is done here."""
import sys, os, re, json, mido
ROOT = sys.argv[1]
PPQ = 480
STYLES = [  # (style, pack, song folders filter)
  ('jazz', 'Jazz GM', ['Basic Swing','Be Bop','Bluesy','Fast Jazz','Funky','Latin','Loud Jazz','Slow Jazz','Smooth','Soft Jazz']),
  ('rock', 'Contemporary Rock GM', None),
  ('funk', 'Retro Funk GM', None),
  ('pop', 'Ballads GM', None),
  ('blues', 'Blues Rock GM', None),
]
def read(path):
  m = mido.MidiFile(path); scale = PPQ / m.ticks_per_beat; num, den = 4, 4; notes = []; end = 0
  for tr in m.tracks:
    t = 0
    for msg in tr:
      t += msg.time
      if msg.type == 'time_signature' and t == 0: num, den = msg.numerator, msg.denominator
      if msg.type == 'note_on' and msg.velocity > 0: notes.append([round(t*scale), msg.note, msg.velocity])
      end = max(end, t*scale)
  bar = round(num*4/den*PPQ)
  length = max(bar, -(-round(end)//bar)*bar) if notes else 0
  bad = [n for n in notes if not 35 <= n[1] <= 81]
  if bad: raise SystemExit(f'non-GM drum note {bad[0][1]} in {path}')
  return dict(num=num, den=den, bar=bar, len=length, notes=sorted(notes))
def cut(src, start, length):
  return [[n[0]-start, n[1], n[2]] for n in src['notes'] if start <= n[0] < start+length]
def loop(src, length):
  out = []; k = 0
  while k*src['len'] < length:
    out += [[n[0]+k*src['len'], n[1], n[2]] for n in src['notes'] if n[0]+k*src['len'] < length]; k += 1
  return out
def mids(folder):
  r = []
  for d, _, fs in os.walk(folder):
    r += [os.path.join(d, f) for f in fs if f.lower().endswith('.mid')]
  return sorted(r)
def name(p): return os.path.basename(p)[:-4].lower()
def pick(files, need, avoid=()):
  for f in files:
    n = name(f)
    if all(w in n for w in need) and not any(w in n for w in avoid): return f
  return None
GROOVE_AVOID = ('fill', 'crash', 'outro', 'ending', 'intro', ' f1', ' f2', ' f3', ' f4', ' f5', ' f6')
def build(folder, label):
  fs = [f for f in mids(folder) if 'preview' not in f.lower() and 'full song' not in f.lower()]
  verse = pick(fs, ['verse'], GROOVE_AVOID) or pick([f for f in fs if not re.search(r'fill|intro|outro', name(f))], [], ('crash',))
  chorus = pick(fs, ['chorus'], GROOVE_AVOID) or next((f for f in fs if f != verse and not re.search(r'fill|intro|outro|crash', name(f))), verse)
  fill = pick(fs, ['verse', 'fill']) or pick(fs, ['fill'], ('intro', 'outro'))
  intro = pick(fs, ['intro', 'fill']) or pick(fs, ['intro']) or fill
  outro = pick(fs, ['outro'], ('fill',)) or pick(fs, ['ending']) or pick(fs, ['outro'])
  if not (verse and fill): return None
  v = read(verse); bar = v['bar']
  if v['num'] not in (3, 4, 6, 12) : return None
  srcs = {k: read(p) for k, p in dict(chorus=chorus, fill=fill, intro=intro).items()}
  if any(s['bar'] != bar for s in srcs.values()): return None
  f, i = srcs['fill'], srcs['intro']
  sec = {
    'introA': dict(beats=bar/PPQ, notes=cut(i, i['len']-bar, bar), src=os.path.basename(intro)),
    'introB': dict(beats=bar/2/PPQ, notes=cut(i, i['len']-bar//2, bar//2), src=os.path.basename(intro)),
    'verse': dict(beats=4*bar/PPQ, notes=loop(v, 4*bar), src=os.path.basename(verse)),
    'chorus': dict(beats=4*bar/PPQ, notes=loop(srcs['chorus'], 4*bar), src=os.path.basename(chorus)),
    'fill': dict(beats=bar/PPQ, notes=cut(f, f['len']-bar, bar), src=os.path.basename(fill)),
  }
  if outro:
    o = read(outro); ol = min(o['len'], 2*bar)
    sec['outro'] = dict(beats=ol/PPQ, notes=cut(o, 0, ol), src=os.path.basename(outro))
  else:  # no outro file: the verse downbeat hits only, held one bar
    sec['outro'] = dict(beats=bar/PPQ, notes=[n for n in v['notes'] if n[0] < PPQ//4], src=os.path.basename(verse)+' (downbeat)')
  m = re.match(r'(\d{2,3})\b', os.path.basename(verse)) or re.search(r'\b(\d{3})\b', label)
  bpm = int(m.group(1)) if m else 120
  for s in sec.values():
    if not s['notes']: return None
  return dict(name=label, bpm=bpm, ts=[v['num'], v['den']], sections=sec)
out = []
for style, pack, only in STYLES:
  base = os.path.join(ROOT, pack)
  dirs = only or sorted(d for d in os.listdir(base) if os.path.isdir(os.path.join(base, d)) and d not in ('Intros', 'Preview Files', 'Bonus', 'Bonus Fills'))
  discs = []
  for d in dirs:
    r = build(os.path.join(base, d), d)
    if r: discs.append(r)
    if len(discs) == 10: break
  if len(discs) < 10: raise SystemExit(f'{style}: only {len(discs)} usable')
  out.append(dict(style=style, pack=pack, discs=discs))
os.makedirs('src/data', exist_ok=True)
json.dump(dict(ppq=PPQ, styles=out), open('src/data/drumDiscs.json', 'w'), separators=(',', ':'))
for s in out:
  print(s['style'], s['pack'])
  for d in s['discs']: print('  ', d['name'], d['bpm'], d['ts'], {k: (v['src'], len(v['notes'])) for k, v in d['sections'].items()})
