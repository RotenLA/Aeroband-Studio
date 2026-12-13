# Aeroband Studio 1.5.0

- 195 finite offline bass accompaniments extracted from EZbass Single Chord material, matched by metre, style, tempo and section; reusable source manifest included.
- Two-stage A9 normalization and runtime chord mapping; overlap notes preserve anchor-group pitch intervals and duration. Grace annotations receive a short overlap rendition, not a replica of Toontrack synthesis.
- Bass default channel11, selectable1–16; bank CC0=0, program82. Bass and drum share due-only transport, tempo, fills, Break and Outro.
- Bass enabled only disconnected or confirmed manual; eight-bar chord editing and playback indicator.
- Wider two-row chord track, uniformly sized chalk chord labels, recessed nickel switch, warm lamp; left guitar/right player adjusted inside visible wall; four vertical metre choices; disc/style windows mutually exclusive.

## Important accuracy boundaries
The EZbass database has no timed chord-root track. Only Single Chord records were selected; their roots are duration/onset-weighted estimates, explicitly marked in bassSources.json, not guaranteed official harmony. Non-legato markers do not force overlap. Other undocumented control/curve fields are not used to synthesize articulations. Sustain velocity for constructed overlap groups is49–110 based on the previously discussed mapping; actual sound-layer behaviour still requires the owner's sound source.

## Verification
See VERIFICATION.txt. Native Windows/macOS compilation and external synthesizer listening remain local checks, not established by browser MIDI capture. No guitar firmware commands changed.
