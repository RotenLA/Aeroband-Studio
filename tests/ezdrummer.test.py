import sys, unittest, tempfile, json
from pathlib import Path
import mido
sys.path.insert(0,str(Path(__file__).resolve().parents[1]/'scripts'))
from ezdrummer import gm_note, read_midi, slice_section, trim_loop_tail, intro_cut, LEAD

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

if __name__=='__main__':unittest.main()
