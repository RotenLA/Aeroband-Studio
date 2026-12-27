import sys, unittest, tempfile, json
from pathlib import Path
import mido
sys.path.insert(0,str(Path(__file__).resolve().parents[1]/'scripts'))
from ezdrummer import gm_note, read_midi, slice_section, trim_loop_tail, intro_cut, measure_feel, same_feel, feel_clash, LEAD
DATA=Path(__file__).resolve().parents[1]/'src/data'

class EZdrummerRules(unittest.TestCase):
    def test_owner_snare_and_rim_are_separate(self):
        self.assertEqual(gm_note(38),38)
        self.assertEqual(gm_note(40),40)
    def test_verified_hat_articulations(self):
        for n in [22,61,62,63]:self.assertEqual(gm_note(n),42)
        for n in [24,25,26,60]:self.assertEqual(gm_note(n),46)
        self.assertEqual(gm_note(21),44)
        self.assertEqual(gm_note(34),36)
        self.assertEqual(gm_note(28),49)
        self.assertEqual(gm_note(31),57)
        self.assertEqual(gm_note(75),43)
        self.assertEqual(gm_note(82),48)
    def test_unverified_controller_or_mute_keys_never_become_fake_crashes(self):
        with self.assertRaises(ValueError):gm_note(50,{50:None})
        self.assertEqual(gm_note(116,{116:51}),51)
        for n in [7,18,20,83,123]:
            with self.assertRaises(ValueError):gm_note(n)
    def test_original_velocity_and_microtiming_preserved(self):
        with tempfile.TemporaryDirectory() as tmp:
            p=Path(tmp)/'source.mid';m=mido.MidiFile(ticks_per_beat=960);t=mido.MidiTrack();m.tracks.append(t)
            t.extend([mido.Message('note_on',note=38,velocity=29,time=0),mido.Message('note_on',note=40,velocity=113,time=247),mido.Message('note_on',note=22,velocity=57,time=717)])
            m.save(p);s=read_midi(p,[4,4],4)
            self.assertEqual(s['notes'],[[0,38,29],[124,40,113],[482,42,57]])
            self.assertEqual(slice_section(s,'test',3840)['notes'][:3],s['notes'])
    def test_early_downbeat_before_a_tail_cut_starts_the_slice(self):
        # Two bars; the second bar's kick is played 3 ticks early, its hat on the line.
        m=dict(notes=[[0,36,100],[1917,36,96],[1920,42,81],[2400,38,110]],length=3840,bar=1920,bpm=120,onsetShift=0)
        self.assertEqual(slice_section(m,'t',1920,tail=True)['notes'],[[0,42,81],[480,38,110]])
        s=slice_section(m,'t',1920,tail=True,lead=LEAD)
        self.assertEqual(s['notes'],[[0,36,96],[0,42,81],[480,38,110]])
        self.assertEqual(s['sourceLead'],LEAD)
    def test_grace_notes_further_ahead_stay_out_of_the_cut(self):
        m=dict(notes=[[0,36,100],[1920-LEAD-1,38,30],[1920,36,100]],length=3840,bar=1920,bpm=120,onsetShift=0)
        s=slice_section(m,'t',1920,tail=True,lead=LEAD)
        self.assertEqual(s['notes'],[[0,36,100]]);self.assertEqual(s['sourceLead'],0)
    def test_loop_cut_from_a_longer_take_drops_only_the_duplicate_downbeat(self):
        s=dict(beats=4,sourcePeriod=5760,notes=[[0,36,94],[0,42,85],[960,38,110],[1905,36,87],[1906,51,63]])
        self.assertEqual(trim_loop_tail(s)['notes'],[[0,36,94],[0,42,85],[960,38,110],[1906,51,63]])
        whole=dict(beats=4,sourcePeriod=1920,notes=[[0,36,94],[1905,36,87]])
        self.assertEqual(trim_loop_tail(whole)['notes'],[[0,36,94],[1905,36,87]])
    def test_groove_used_as_intro_takes_its_latest_bar_with_a_downbeat(self):
        # Two-bar pattern: only odd bars open with the kick.
        notes=[[b*1920+t,n,v] for b in range(4) for t,n,v in ([[0,36,100]] if b%2==0 else [])+[[0,42,80],[960,38,100]]]
        m=dict(notes=sorted(notes),length=7680,bar=1920,bpm=120,onsetShift=0)
        self.assertEqual(intro_cut(m,'t',1920,True)['sourceStart'],3840)
        self.assertEqual(intro_cut(m,'t',1920,True)['notes'],[[0,36,100],[0,42,80],[960,38,100]])
        # A real intro keeps its own last bar, count-in or not.
        self.assertEqual(intro_cut(m,'t',1920,False)['sourceStart'],5760)
    def test_real_leading_rests_are_not_time_shifted(self):
        with tempfile.TemporaryDirectory() as tmp:
            p=Path(tmp)/'rest.mid';m=mido.MidiFile();t=mido.MidiTrack();m.tracks.append(t);t.append(mido.Message('note_on',note=38,velocity=100,time=240));m.save(p)
            with self.assertRaises(ValueError):read_midi(p,[4,4],4)
    def test_release_has_no_groove_monkee_sources_and_independent_main_roles(self):
        data=json.loads((Path(__file__).resolve().parents[1]/'src/data/drumDiscs.json').read_text())
        patterns=set()
        for g in data['styles']:
            for d in g['discs']:
                signature=(tuple(d['ts']),tuple(tuple(n) for n in d['sections']['verse']['notes']))
                self.assertNotIn(signature,patterns)
                patterns.add(signature)
                sources=[d['sections'][r]['src'] for r in ['verse','chorus','bridge']]
                self.assertEqual(len(set(sources)),3)
                for s in d['sections'].values():self.assertTrue(s['src'].startswith('EZdrummer/'))

    def test_feel_is_measured_from_where_the_hits_fall(self):
        bar=lambda offs:[b*480+o for b in range(4) for o in offs]
        self.assertEqual(measure_feel(bar([0,240]),(4,4)),'straight')
        self.assertEqual(measure_feel(bar([0,120,240,360]),(4,4)),'straight')
        self.assertEqual(measure_feel(bar([0,320]),(4,4)),'swing')
        self.assertEqual(measure_feel(bar([0,160,240,400]),(4,4)),'swing16')
        self.assertEqual(measure_feel(bar([0]),(4,4)),'neutral')
        self.assertEqual(measure_feel([e*240+o for e in range(6) for o in (0,160)],(6,8)),'swing16')
        self.assertEqual(measure_feel([e*240+o for e in range(6) for o in (0,120)],(6,8)),'straight')
        self.assertTrue(same_feel('neutral','swing'));self.assertFalse(same_feel('straight','swing'));self.assertFalse(same_feel('swing','swing16'))
    def test_plain_eighths_sit_inside_swung_sixteenths_but_triplets_do_not(self):
        eighths=[b*480+o for b in range(4) for o in (0,240)]
        self.assertEqual(feel_clash(eighths,(4,4),'swing16'),0)
        self.assertEqual(feel_clash(eighths,(4,4),'swing'),.5)
        self.assertEqual(feel_clash([b*480+o for b in range(4) for o in (0,320)],(4,4),'straight'),.5)
    def test_every_part_of_a_disc_shares_one_feel(self):
        data=json.loads((DATA/'drumDiscs.json').read_text())
        for g in data['styles']:
            for d in g['discs']:
                self.assertIn(d['feel'],('straight','swing','swing16'))
                for role,s in d['sections'].items():
                    # The approved bar-two closing pair has no groove to classify; measure the preserved first bar.
                    bar=round(d['ts'][0]*4/d['ts'][1]*480)
                    measured=measure_feel([n[0]+s['sourceStart'] for n in s['notes'] if role!='outro' or n[0]<bar],tuple(d['ts']))
                    if role!='outro':self.assertTrue(same_feel(measured,d['feel']),(g['style'],d['name'],role,measured,d['feel']))
                    else:
                        # One fill bar plus a single ending cannot prove swing; enforce the new finish instead.
                        tail=[n for n in s['notes'] if n[0]>=bar]
                        self.assertEqual(len(tail),2)
                        self.assertTrue(all(n[0]==bar for n in tail))
                        self.assertTrue(any(n[1] in (35,36) for n in tail))
                        self.assertTrue(any(n[1] in (42,46,49,52,55,57) for n in tail))
                    folder=s['src'].upper()
                    if '@SWING_' in folder:self.assertNotEqual(d['feel'],'straight',(d['name'],role))
                    if '@STRAIGHT_' in folder:self.assertEqual(d['feel'],'straight',(d['name'],role))
    def test_no_source_or_loop_pattern_serves_two_discs(self):
        data=json.loads((DATA/'drumDiscs.json').read_text());sources=set();rhythms=set()
        for g in data['styles']:
            for d in g['discs']:
                for role,s in d['sections'].items():
                    if role=='introB':self.assertEqual(s['src'],d['sections']['introA']['src']);continue
                    self.assertNotIn(s['src'],sources,(g['style'],d['name'],role));sources.add(s['src'])
                    if role in ('verse','chorus','bridge'):
                        pattern=frozenset((round(t/120),n) for t,n,_ in s['notes'])
                        self.assertNotIn(pattern,rhythms,(g['style'],d['name'],role));rhythms.add(pattern)
        self.assertEqual(len(sources),6*sum(len(g['discs']) for g in data['styles']))
    def test_one_original_song_feeds_at_most_three_discs_and_jazz_swings(self):
        import collections
        report=json.loads((DATA/'drumSources.json').read_text());data=json.loads((DATA/'drumDiscs.json').read_text())
        songs=collections.Counter(d['song'] for d in report['discs'])
        self.assertLessEqual(max(songs.values()),3)
        whole=sum(all(v for k,v in d['sameSong'].items()) for d in report['discs'])
        self.assertGreaterEqual(whole,.8*len(report['discs']))
        jazz=data['styles'][3]
        for d in jazz['discs']:self.assertNotEqual(d['feel'],'straight',d['name'])
    def test_bass_lines_never_fight_the_disc_feel_and_are_not_recycled(self):
        import collections
        drums=json.loads((DATA/'drumDiscs.json').read_text());tracks=json.loads((DATA/'bassTracks.json').read_text());sources=json.loads((DATA/'bassSources.json').read_text())
        used=collections.Counter()
        for x in sources:
            d=drums['styles'][x['style']]['discs'][x['disc']]
            ids=[x['sources'][k]['id'] for k in ('verse','chorus','bridge')]
            self.assertEqual(len(set(ids)),3,(x['style'],x['disc']))
            for k in ('verse','chorus','bridge'):
                used[x['sources'][k]['id']]+=1
                notes=tracks[x['style']][x['disc']]['sections'][k]['notes']
                self.assertLessEqual(feel_clash([n[0] for n in notes],tuple(d['ts']),d['feel']),.15,(x['style'],x['disc'],k))
                self.assertLessEqual(x['sources'][k]['selection']['tempoDifference'],30.01)
            for k in ('introA','introB','fill','outro'):self.assertEqual(x['sources'][k]['id'],ids[0])
        # Sustain-only set (2026-12-26): the owner allows a line on several discs, never twice on one disc.
        self.assertLessEqual(max(used.values()),4)
        self.assertGreaterEqual(len(used),.9*3*len(sources))

if __name__=='__main__':unittest.main()
