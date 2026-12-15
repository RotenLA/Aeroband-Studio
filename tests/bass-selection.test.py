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
if __name__=='__main__':unittest.main()
