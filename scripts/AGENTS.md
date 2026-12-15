# Material conversion
- Original Toontrack drum curation and verified GM mapping live in build-drum-discs.py and ezdrummer.py; preserve source velocities and microtiming, retain distinct snare 38/40, and exclude unsupported articulations rather than inventing choke events. Runtime and serial transport stay unchanged.

- Bass selection reads original MIDI Set Tempo (not note-derived or half/double guesses), ranks near-tempo same-metre/feel material by role density and reuse, and records exceptions; disc BPM averages explicit participating drum/bass source tempos without editing notes.

- Fusion/Funk selection adds a measured slap-share scoring preference only after existing eligibility filters; other styles remain unchanged, preserving original technique velocities and source MIDI tempi.

- Tail cuts (INTRO/FILL/OUTRO) pull hits within LEAD ticks before the cut onto tick 0, the one allowed microtiming change, because drummers place downbeats early and a bar-line cut dropped them; restore-drum-entries.py re-cuts delivered discs without reselecting.
