import importlib.util,unittest
from pathlib import Path
spec=importlib.util.spec_from_file_location('bass',Path(__file__).resolve().parents[1]/'scripts/build-bass-tracks.py');bass=importlib.util.module_from_spec(spec);spec.loader.exec_module(bass)
def note(p,v=80):return 0x90|(p<<8)|(v<<16)
class Extraction(unittest.TestCase):
 def test_variable_events_keep_note_indices(self):
  ns,end=bass.parse(f'EndTime 4\nEvents {note(45)} 0 1 16560 1 {note(47)} 1 2\nLegatoSeq 0 1\n')
  self.assertEqual(len(ns),2);self.assertEqual(ns[0]['anchor'],1);self.assertGreater(ns[0]['e'],ns[1]['s']);self.assertEqual(end,4)
 def test_whole_chord_moves_d_to_a_before_snap(self):
  ns,_=bass.parse(f'EndTime 4\nEvents {note(50)} 0 1 {note(54)} 1 2 {note(57)} 2 3')
  self.assertEqual([n[1] for n in bass.normalize(ns,2)],[45,49,52])
 def test_slide_group_target_preserves_interval(self):
  ns,_=bass.parse(f'EndTime 4\nEvents {note(48)} 0 .5 {note(49)} .5 1\nSlideSeq 0 1 1 kTypeSlideIn')
  notes=bass.normalize(ns,9);self.assertEqual([n[1] for n in notes],[48,49]);self.assertEqual(notes[0][4],49)
 def test_slide_out_anchors_first(self):
  ns,_=bass.parse(f'EndTime 4\nEvents {note(48)} 0 .5 {note(47)} .5 1\nSlideSeq 0 1 1 kTypeSlideOut')
  notes=bass.normalize(ns,9);self.assertEqual([n[1] for n in notes],[47,46])
 def test_nonlegato_does_not_force_overlap(self):
  ns,_=bass.parse(f'EndTime 4\nEvents {note(48)} 0 .4 {note(49)} .5 1\nSlideSeq 0 1 1 kTypeNonLegato')
  self.assertNotIn('anchor',ns[0]);self.assertEqual(ns[0]['e'],.4)
 def test_grace_rendition_overlaps_target_in_sustain(self):
  ns,_=bass.parse(f'EndTime 4\nEvents {note(45)} 1 2\nGraceUp 0');notes=bass.normalize(ns,9);self.assertEqual(len(notes),2);self.assertEqual(notes[1][1],44);self.assertGreater(notes[1][0]+notes[1][3],notes[0][0]);self.assertEqual(notes[1][4],45)
 def test_intro_rest_preserved(self):
  notes=bass.fit([[1,45,80,1,45,1]],4,4,'introA',4);self.assertEqual(notes[0][0],480)
if __name__=='__main__':unittest.main()
