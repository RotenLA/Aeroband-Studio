import importlib.util,unittest
from pathlib import Path
spec=importlib.util.spec_from_file_location('bass',Path(__file__).resolve().parents[1]/'scripts/build-bass-tracks.py');bass=importlib.util.module_from_spec(spec);spec.loader.exec_module(bass)
def note(p,v=80):return 0x90|(p<<8)|(v<<16)
class Extraction(unittest.TestCase):
 def test_variable_events_keep_note_indices(self):
  ns,end=bass.parse(f'EndTime 4\nEvents {note(45)} 0 1 16560 1 {note(47)} 1 2\nLegatoSeq 0 1\n')
  self.assertEqual(len(ns),2);self.assertEqual(ns[0]['anchor'],1);self.assertGreater(ns[0]['e'],ns[1]['s']);self.assertEqual(end,4)
 def test_whole_chord_moves_d_to_a_without_snap(self):
  ns,_=bass.parse(f'EndTime 4\nEvents {note(50)} 0 1 {note(54)} 1 2 {note(57)} 2 3')
  self.assertEqual([n[1] for n in bass.normalize(ns,2)],[45,49,52])
 def test_slide_group_target_preserves_interval(self):
  ns,_=bass.parse(f'EndTime 4\nEvents {note(48)} 0 .5 {note(49)} .5 1\nSlideSeq 0 1 1 kTypeSlideIn')
  notes=bass.normalize(ns,9);self.assertEqual([n[1] for n in notes],[48,49]);self.assertEqual(notes[0][4],49)
 def test_slide_out_anchors_first(self):
  ns,_=bass.parse(f'EndTime 4\nEvents {note(48)} 0 .5 {note(47)} .5 1\nSlideSeq 0 1 1 kTypeSlideOut')
  notes=bass.normalize(ns,9);self.assertEqual([n[1] for n in notes],[48,47])
 def test_nonlegato_does_not_force_overlap(self):
  ns,_=bass.parse(f'EndTime 4\nEvents {note(48)} 0 .4 {note(49)} .5 1\nSlideSeq 0 1 1 kTypeNonLegato')
  self.assertNotIn('anchor',ns[0]);self.assertEqual(ns[0]['e'],.4)
 def test_grace_rendition_overlaps_target_in_sustain(self):
  ns,_=bass.parse(f'EndTime 4\nEvents {note(45)} 1 2\nGraceUp 0');notes=bass.normalize(ns,9);self.assertEqual(len(notes),2);self.assertEqual(notes[1][1],44);self.assertGreater(notes[1][0]+notes[1][3],notes[0][0]);self.assertEqual(notes[1][4],45)
 def test_intro_rest_preserved(self):
  notes=bass.fit([[1,45,80,1,45,1]],4,4,'introA',4);self.assertEqual(notes[0][0],480)
 def test_all_five_layers_scale_endpoints_and_midpoint(self):
  for kind,(lo,hi) in bass.VELOCITY_LAYERS.items():
   self.assertEqual(bass.layer_velocity(1,kind),lo);self.assertEqual(bass.layer_velocity(127,kind),hi)
   self.assertEqual(bass.layer_velocity(64,kind),lo+(hi-lo+1)//2)
 def test_flags_classify_before_scaling_independent_of_line_order(self):
  text=f'EndTime 8\nEvents {note(45,64)} 0 .2 {note(47,64)} 1 1.2 {note(48,64)} 2 2.2 {note(49,64)} 3 3.2 {note(50,64)} 4 4.2\nGhost 0 1\nSlap 1 4\nLoudMute 2'
  ns,_=bass.parse(text);self.assertEqual([n['technique'] for n in ns],['ghost','slapGhost','mute','sustain','slap'])
  self.assertEqual([n['v'] for n in ns],[9,25,41,80,119])
  reverse=text.replace('Ghost 0 1\nSlap 1 4','Slap 1 4\nGhost 0 1')
  self.assertEqual([n['v'] for n in bass.parse(reverse)[0]],[9,25,41,80,119])
 def test_legato_overrides_slap_and_preserves_original_dynamic(self):
  ns,_=bass.parse(f'EndTime 4\nEvents {note(45,1)} 0 .4 {note(46,127)} .5 1\nSlap 0 1\nLegatoSeq 0 1')
  self.assertEqual([n['v'] for n in ns],[49,110]);self.assertEqual([n['originalVelocity'] for n in ns],[1,127])
 def test_rich_progression_only_transposes_each_span_as_a_whole(self):
  ns,_=bass.parse(f'EndTime 12\nEvents {note(48)} 0 .5 {note(51)} 1 1.5 {note(50)} 4 4.5 {note(54)} 5 5.5 {note(47)} 8 8.5 {note(50)} 9 9.5')
  spans=[{'start':0,'end':4,'root':0},{'start':4,'end':8,'root':2},{'start':8,'end':12,'root':11}]
  self.assertEqual([n[1] for n in bass.normalize(ns,spans)],[45,48,45,49,45,48])
 def test_offline_preserves_non_a9_tones(self):
  ns,_=bass.parse(f'EndTime 4\nEvents {note(48)} 0 .5 {note(50)} 1 1.5')
  self.assertEqual([n[1] for n in bass.normalize(ns,9)],[48,50])
 def test_simultaneous_and_lingering_notes_do_not_form_one_long_slide(self):
  ns,_=bass.parse(f'EndTime 4\nEvents {note(45)} 0 2 {note(52)} 0 2 {note(50)} 1 2')
  self.assertTrue(all('anchor' not in n for n in ns))
 def test_material_profile_prefers_active_not_long_sparse(self):
  rich=[dict(s=i*.5,e=i*.5+.2,p=45+i%3,technique='sustain') for i in range(32)]
  sparse=[dict(s=i*4,e=i*4+3,p=45,technique='sustain') for i in range(4)]
  a=bass.material_profile(rich,16,4);b=bass.material_profile(sparse,16,4)
  self.assertGreater(a['density'],b['density']);self.assertLess(a['longRatio'],b['longRatio'])
 def test_walking_requires_quarter_step_motion_not_density_alone(self):
  walking=[dict(s=i,e=i+.5,p=45+i%4,technique='sustain') for i in range(16)]
  dense=[dict(s=i*.5,e=i*.5+.2,p=45,technique='sustain') for i in range(32)]
  self.assertTrue(bass.material_profile(walking,16,4)['walking']);self.assertFalse(bass.material_profile(dense,16,4)['walking'])
 def test_heavy_verse_requires_same_techniques_otherwise_free(self):
  plain=dict(heavySlap=False,walking=False);slap=dict(heavySlap=True,walking=False);walk=dict(heavySlap=False,walking=True)
  self.assertTrue(bass.compatible_material(slap,plain));self.assertTrue(bass.compatible_material(walk,plain))
  self.assertFalse(bass.compatible_material(plain,slap));self.assertFalse(bass.compatible_material(slap,walk));self.assertTrue(bass.compatible_material(slap,slap))
 def test_delivered_sections_match_heavy_verse_features(self):
  import json
  sources=json.loads((Path(__file__).resolve().parents[1]/'src/data/bassSources.json').read_text())
  self.assertGreater(len(sources),0)
  # Curated discs use sustain-only lines: no other technique layer may be delivered.
  for x in sources:
   for section in ('verse','chorus','bridge'):self.assertEqual(set(x['sources'][section]['layerCounts']),{'sustain'})
  for x in sources:
   for section in ('chorus','bridge'):self.assertTrue(bass.compatible_material(x['sources'][section],x['sources']['verse']))
if __name__=='__main__':unittest.main()
