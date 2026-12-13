"""Keep source timing; prefer a two-bar tail with a kick/crash first-beat ending."""
CRASHES = {49, 52, 55, 57}


def clean_outro(notes, bar):
    return [n for n in notes if not (n[0] >= bar and n[1] == 44)]


def outro_score(notes, bar, unit, source_length):
    second = [n for n in clean_outro(notes, bar) if n[0] >= bar]
    first_beat = [n for n in second if n[0] < bar + unit]
    pitches = {n[1] for n in first_beat}
    clean_finish = bool(first_beat) and len(second) == len(first_beat)
    kick_crash = bool(pitches & {35, 36}) and bool(pitches & CRASHES)
    return (not (clean_finish and kick_crash), not clean_finish,
            abs(source_length - 2 * bar), len(second) - len(first_beat))