import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / 'scripts'))
from drum_outro import clean_outro, outro_score


class OutroRules(unittest.TestCase):
    def test_only_one_kick_cymbal_finish_preserving_first_bar_and_velocities(self):
        notes = [[0, 44, 1], [1919, 38, 127], [1925, 36, 101], [1930, 49, 107], [2200, 38, 1]]
        self.assertEqual(clean_outro(notes, 1920), [notes[0], notes[1], [1920, 36, 101], [1920, 49, 107]])
        self.assertEqual(clean_outro(clean_outro(notes, 1920), 1920), clean_outro(notes, 1920))

    def test_missing_instruments_are_filled(self):
        self.assertEqual(clean_outro([[0, 38, 70]], 960), [[0, 38, 70], [960, 36, 100], [960, 49, 90]])

    def test_two_bar_kick_crash_finish_preferred_over_late_hits_or_short_source(self):
        finish = [[0, 38, 90], [1925, 36, 100], [1930, 49, 110], [3360, 44, 1]]
        good = outro_score(finish, 1920, 480, 3840)
        self.assertLess(good, outro_score(finish + [[2800, 38, 90]], 1920, 480, 3840))
        self.assertLess(good, outro_score(finish, 1920, 480, 5760))
        self.assertFalse(good[0])

    def test_other_meters_use_denominator_beat_without_moving_source_hits(self):
        for bar, unit in [(1440, 480), (960, 480), (1440, 240)]:
            notes = [[0, 38, 70], [bar + 8, 36, 90], [bar + 20, 57, 100]]
            self.assertFalse(outro_score(notes, bar, unit, 2 * bar)[0])
            self.assertEqual(clean_outro(notes, bar), [notes[0], [bar, 36, 90], [bar, 57, 100]])


if __name__ == '__main__':
    unittest.main()