import sys, unittest, tempfile, json
from pathlib import Path
import mido
sys.path.insert(0,str(Path(__file__).resolve().parents[1]/'scripts'))
from ezdrummer import gm_note, read_midi, slice_section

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
