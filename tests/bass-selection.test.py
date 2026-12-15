import sys,unittest,collections
from pathlib import Path
sys.path.insert(0,str(Path(__file__).resolve().parents[1]/'scripts'))
from bass_selection import choose

def source(id,bpm,density=5,genre='Funk',name='Verse 01',feel='straight'):
 return dict(id=id,bpm=bpm,density=density,genre=genre,name=name,feel=feel,header='family',heavySlap=False,walking=False,tags=set())
class Selection(unittest.TestCase):
 def test_speed_does_not_get_overridden_by_density_or_section_name(self):
  s,report=choose([source(1,63,name='Chorus 01'),source(2,112)],100,['Funk'],'straight','chorus',collections.Counter())
  self.assertEqual(s['id'],2);self.assertLessEqual(report['tempoDifference'],25)
 def test_feel_stays_compatible_when_available(self):
  s,_=choose([source(1,100,feel='swing'),source(2,110)],100,['Funk'],'straight','verse',collections.Counter());self.assertEqual(s['id'],2)
 def test_chorus_grows_without_extreme_density_jump(self):
  v=source(1,100,5);s,_=choose([source(2,100,16,name='Chorus'),source(3,100,7,name='Chorus')],100,['Funk'],'straight','chorus',collections.Counter(),v,[1]);self.assertEqual(s['id'],3)
 def test_no_half_time_guess_and_missing_window_is_reported(self):
  s,r=choose([source(1,80)],160,['Funk'],'straight','verse',collections.Counter());self.assertEqual(s['bpm'],80);self.assertEqual(r['tempoDifference'],80)
 def test_verse_type_remains_compatible(self):
  v=source(1,100);v['heavySlap']=True;s,_=choose([v,source(2,110,name='Chorus')],100,['Funk'],'straight','chorus',collections.Counter(),v,[1]);self.assertEqual(s['id'],1)
 def test_slap_preference_only_after_speed_feel_and_density_rules(self):
  plain=source(1,100);slap=source(2,100);slap['slapRatio']=.6
  s,_=choose([plain,slap],100,['Funk'],'straight','verse',collections.Counter(),slap_preference=24);self.assertEqual(s['id'],2)
  wrong=source(3,150);wrong['slapRatio']=1
  s,_=choose([plain,wrong],100,['Funk'],'straight','verse',collections.Counter(),slap_preference=24);self.assertEqual(s['id'],1)
  wrong=source(3,100,feel='swing');wrong['slapRatio']=1
  s,_=choose([plain,wrong],100,['Funk'],'straight','verse',collections.Counter(),slap_preference=24);self.assertEqual(s['id'],1)
  dense=source(3,100,20,name='Chorus');dense['slapRatio']=1
  s,_=choose([source(2,100,7,name='Chorus'),dense],100,['Funk'],'straight','chorus',collections.Counter(),plain,[1],slap_preference=24);self.assertEqual(s['id'],2)
 def test_a_line_another_disc_plays_is_the_last_resort(self):
  used=collections.Counter({1:1})
  s,r=choose([source(1,100),source(2,118,density=9,name='Intro 01')],100,['Funk'],'straight','verse',used);self.assertEqual(s['id'],2);self.assertEqual(r['reused'],0)
  s,r=choose([source(1,100)],100,['Funk'],'straight','verse',used);self.assertEqual(s['id'],1);self.assertEqual(r['reused'],1)
 def test_style_keeps_its_own_lines_until_they_are_all_played(self):
  own=source(1,100);other=source(2,100,genre='Soul/R&B');metal=source(3,100,genre='Metal')
  s,_=choose([own,other],100,['Funk'],'straight','verse',collections.Counter());self.assertEqual(s['id'],1)
  s,_=choose([own,other,metal],100,['Funk'],'straight','verse',collections.Counter({1:1}),avoid=('Metal',));self.assertEqual(s['id'],2)
  s,_=choose([own,other],100,['Funk'],'straight','verse',collections.Counter({1:1}),borrow=False);self.assertEqual(s['id'],1)
  s,_=choose([own,other],100,['Funk'],'straight','bridge',collections.Counter({1:1}),own,[1],borrow=False);self.assertEqual(s['id'],2)
 def test_feel_is_decided_before_tempo_and_non_clashing_lines_wait_their_turn(self):
  fits=lambda r:r['fit']
  same=source(1,128);same['fit']=2;plain=source(2,100);plain['fit']=1;clash=source(3,100);clash['fit']=0
  s,r=choose([same,plain,clash],100,['Funk'],'swing16','verse',collections.Counter(),fits=fits);self.assertEqual(s['id'],1);self.assertFalse(r['feelFallback'])
  s,r=choose([same,plain,clash],100,['Funk'],'swing16','verse',collections.Counter({1:1}),fits=fits);self.assertEqual(s['id'],2);self.assertTrue(r['feelFallback'])
  s,_=choose([plain,clash],100,['Funk'],'swing16','verse',collections.Counter({2:3}),fits=fits);self.assertEqual(s['id'],2)
 def test_window_widens_to_thirty_only_for_an_unplayed_line(self):
  s,r=choose([source(1,100),source(2,128)],100,['Funk'],'straight','verse',collections.Counter({1:1}));self.assertEqual(s['id'],2);self.assertEqual(r['window'],30)
  s,r=choose([source(1,100),source(2,140)],100,['Funk'],'straight','verse',collections.Counter({1:1}));self.assertEqual(s['id'],1)
if __name__=='__main__':unittest.main()
