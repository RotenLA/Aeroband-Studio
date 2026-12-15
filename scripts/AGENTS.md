# Material conversion
- Original Toontrack drum curation and verified GM mapping live in build-drum-discs.py and ezdrummer.py; preserve source velocities and microtiming, retain distinct snare 38/40, and exclude unsupported articulations rather than inventing choke events. Runtime and serial transport stay unchanged.

- Bass selection reads original MIDI Set Tempo (not note-derived or half/double guesses), ranks near-tempo same-metre/feel material by role density and reuse, and records exceptions; disc BPM averages explicit participating drum/bass source tempos without editing notes.

- Keys material (build-keys-tracks.py + ttfs.py) shifts each note only by its EZkeys .midinfo chord root to C and keeps velocity, timing and CC64; songs are chosen whole (verse/chorus/bridge) by metre, feel and MIDI Set Tempo, and disc BPM averages drum, bass and keys tempos.
