import sys, unittest
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parents[1] / 'scripts'))
from drum_tail import clean_outro
class TailTests(unittest.TestCase):
 def test_ghost_foot_removed(self):
  self.assertEqual(clean_outro([[0,38,80],[1920,36,100],[1923,49,110],[3360,44,1]],1920),[[0,38,80],[1920,36,100],[1923,49,110]])
 def test_late_stick_removed_and_missing_final_hits_added(self):
  self.assertEqual(clean_outro([[0,38,80],[2400,37,90]],1920),[[0,38,80],[1920,36,90],[1920,49,90]])
if __name__ == '__main__': unittest.main()
