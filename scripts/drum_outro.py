"""Owner-approved outro exception: first bar unchanged, one kick/cymbal finish on bar two."""
CRASHES = {49, 52, 55, 57}
CYMBALS = CRASHES | {42, 46}


def clean_outro(notes, bar):
    first = [n[:] for n in notes if n[0] < bar]
    def choose(pitches, fallback, velocity):
        candidates = [n for n in notes if n[1] in pitches]
        near = [n for n in candidates if bar - 20 <= n[0] < bar + 120]
        picked = min(near or candidates, key=lambda n: (abs(n[0] - bar), -n[2])) if candidates else None
        return [bar, picked[1] if picked else fallback, picked[2] if picked else velocity]
    kick = choose({35, 36}, 36, 100)
    # Prefer a crash/open hat; a closed hat remains a valid finish when it is all the source has.
    cym = choose(CRASHES | {46} if any(n[1] in CRASHES | {46} for n in notes) else CYMBALS, 49, 90)
    return first + [kick, cym]


def outro_score(notes, bar, unit, source_length):
    second = [n for n in notes if n[0] >= bar and n[1] != 44]
    first_beat = [n for n in second if n[0] < bar + unit]
    pitches = {n[1] for n in first_beat}
    clean_finish = bool(first_beat) and len(second) == len(first_beat)
    kick_crash = bool(pitches & {35, 36}) and bool(pitches & CRASHES)
    return (not (clean_finish and kick_crash), not clean_finish,
            abs(source_length - 2 * bar), len(second) - len(first_beat))