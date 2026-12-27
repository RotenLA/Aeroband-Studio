# Material conversion
- Original Toontrack drum curation and verified GM mapping live in build-drum-discs.py and ezdrummer.py; preserve source velocities and microtiming, retain distinct snare 38/40, and exclude unsupported articulations rather than inventing choke events. Runtime and serial transport stay unchanged.

- Bass selection reads original MIDI Set Tempo (not note-derived or half/double guesses), ranks near-tempo same-metre/feel material by role density and reuse, and records exceptions; disc BPM averages explicit participating drum/bass source tempos without editing notes.

- Fusion/Funk selection adds a measured slap-share scoring preference only after existing eligibility filters; other styles remain unchanged, preserving original technique velocities and source MIDI tempi.

- Tail cuts (INTRO/FILL/OUTRO) pull hits within LEAD ticks before the cut onto tick 0, the one allowed microtiming change, because drummers place downbeats early and a bar-line cut dropped them; restore-drum-entries.py re-cuts delivered discs without reselecting.

- A disc has one feel, measured from onsets (measure_feel: straight / swing / swing16) and cross-checked against the STRAIGHT/SWING folder; every part and every bass loop must match it, because labels alone let fallbacks mix feels.
- Drum selection is song-first (family = pack + header), style packs in tiers, and globally exclusive: no source file, identical cut or loop rhythm serves two discs; a missing native metre changes the disc's metre rather than borrowing another style.
- Bass reuse is a filter, not a score: an unplayed line always wins, loops only (other parts stay on the verse line), and progression sources enter only with bar-aligned roots stated in .midchordinfo that the notes confirm.

- The delivered set is curated: build-drum-discs.py makes spare candidates from a strictMeter template (no 4/4 substitute for a missing metre), then build-bass-tracks.py --sustain-only keeps at most 5 discs in 4/4 and 3 each in 2/4, 3/4, 6/8 per style, drops any disc without three different all-sustain bass lines within 30 BPM, and renumbers the drum manifests; bass lines may repeat across discs because the owner allows reuse.

- Run fit-disc-rows.py after any disc rebuild: it keeps each disc within the 500-row hardware limit (shorter loops first, then thinning cymbal/percussion/ghost voices), because the guitar rejects a longer drum file.

- Outro is the owner-approved exception to untouched material: drum_outro.clean_outro preserves bar one and replaces bar two with one source-velocity kick/cymbal pair at its downbeat (fallback 36/49), because a continuous source ending is not the required finish. Creation normalises generated drum tails before row fitting and protects the finish; manual edits and serial transport stay unchanged.
