- Guitar scenes and pedal templates use separate validated offline libraries; scenes never contain FX slots.
- Scene and raw writes share the FX/STORE queue, await ACK plus pacing, stop on error and cancel on disconnect; raw delivery is not hardware confirmation.
- Curve view mode belongs to the scene to preserve edits across panel mounts.
- Normalize pedal controls to one action, force F tempo, and share runtime readouts between both boards.
- Measure DeviceFace fit with clientWidth/clientHeight, not transformed rectangles, because FLIP scales the opening window without changing its layout.

- Accompaniment uses one beat-domain transport with optional channel tracks and due-only note dispatch; keep tempo/section mutations on that clock so future queued MIDI cannot survive a control change.

- Pedal configs carry version 3: A defaults to the hardware drum toggle, B/C/D/L/R to none; migrate old software segment actions once, preserve other actions and force F tempo, because hardware has no segment controls.

- DrumEngine owns tempo lock, material/manual tempo and the LED phase epoch; pedal rings align animation startTime to the same epoch to prevent remount drift.

- Bass material uses finite bassTracks.json plus a source manifest; rich EZbass progressions are opt-in and carry explicit estimated bar roots because the database has no verified timed harmony. Offline conversion shifts each span to Ax without snapping; runtime alone snaps to the selected chord.
- Bass notes carry duration and technique anchor pitch; bassMapping shifts roots, snaps ordinary notes once, and applies a stable anchor correction to gestures before validating each member against pitch-class sets; legal pitches take priority over chromatic group intervals. DrumEngine owns bass channel, note-offs and the chord clock so there is no second transport.

- Chord pages are per-loop with 4/8-bar lengths; DrumTransport owns the bass source and section origin across drum fills, resetting only on explicit section transitions/restarts, not automatic drum repetitions, so notes and chord cursor never start during INTRO.

- Classify EZbass annotations before scaling original velocity once into the target technique band; connected gestures override to Sustain, so source dynamics cannot be flattened or double-mapped.
- Track harmonic anticipation changes lookup only within one sixteenth note (0.25 quarter-note beats) of the next cell; held serial chords, sounding notes and the visual clock remain real-time. Boundary comparisons sample outside that window so chord-tone protection survives anticipation. Automatic loop entries reset only splice phase; the independent bass/chord origin keeps long chord cycles continuous while muted.

- Runtime bass pitch mapping lifts a low anchor and its entire technique group by one octave before chord snapping; this leaves offline Ax normalization unchanged.

- OUTRO uses the source loop until its second-bar boundary, then emits an explicit first-chord root event; an INTRO without a loop source stays bass silent. This keeps spliced tails and full tails on the same timeline.
- Material selection measures density and explicit slap/derived walking features before matching chorus/bridge to verse, retaining the same source as a valid fallback rather than relaxing technique constraints.

- Break mutes output but preserves the beat grid and source chord origin; resume uses a remaining-bar FILL and preserves origin only for the held section, so silent bars still count.
- Splices start at the strictly next denominator beat; a zero-remaining FILL enters the target directly, while OUTRO retains a full two-bar start at that boundary.
- Clear MIDI channels with tracked Note Off plus CC64/123 (never CC120); always include the configured bass channel at transport finish because the release queue cannot prove a synth is silent.
- MIDI expression channel groups and defaults live in midiExpression.ts; all channel IDs are zero-based so labels cannot offset routing.


- Expression mute is an effective CC11 mix in midiExpression.ts; keep fader values separate and initialize reconnect from that mix so muted strips never resume unexpectedly.
- Vinyl favorites use validated style/disc identities and the existing transport; native desktop saves a dedicated JSON file, while browser preview keeps session state without changing protocol or adding a Cloud dependency.

- Songbook schemas/timeline live in songbook.ts and run on DrumTransport's existing beat clock, so song sections never create a competing transport; Songbook code remains dormant while the compact ChordTrack has no song or library entry points.
- Track playback respects each loop category's independent 4/8-bar length; song playback reads per-section chords with explicit section origins, so repeat sections reset without changing legacy Fill/Break timing.
- Song BPM overrides material only when tempo is unlocked; the manual lock wins. Song scale pitch classes extend bass snapping only, without changing the beat clock.

- Accompaniment has drum and bass tracks only; no generated guitar channel is set up or dispatched, because the owner removed that voice.
- Chord-scale defaults live in bassMapping.ts and follow chord attribute names, never firmware IDs; ordinary ties use previous sounding pitch then 80/20 lower/upper; gesture ties ignore previous pitch and use a stable anchor correction, so every member is legal without per-member anchor randomness.
- Vinyl style swaps use transient old-record snapshots plus CSS entrance/exit paths, separate from the existing musical-boundary disc swap so animation cannot alter transport.

- DrumTransport derives gesture membership from anchor pitch/tick for all members, including the anchor itself; DrumEngine owns previous sounding bass context and clears it on silence/restart so slides never inherit ordinary-note direction.

- Serial-held OCC selects DrumEngine liveChord on its existing clock; released/unknown chords suppress new bass notes, leaving note releases and drum timing unchanged.

- Chord-track and one-touch chords are stored as C-relative degrees and spelled through musicKey.ts (inKey/toDegree); the key never rewrites stored degrees, so key changes stay lossless.
- Bass allowed notes come from keyAllowedPitches (key scale with same-degree replacement; out-of-key roots fall back to chord-scale); guitar transpose is added after mapping and releases keep the sounding pitch.
- Disc material is selection only (notes never edited): each disc carries a measured `feel` shared by all its parts and bass loops, and sources are exclusive across discs; the rules live in scripts/AGENTS.md.

- Playback initialization resends the current effective mixer via onBeforeStart before notes, because reconnect/start must respect live faders and mute.
- Vinyl filtering resolves an empty selection as disc -1 in DrumEngine, blocking every playback entry including pedals; transient snapshots animate empty/load transitions independently.

- MIDI preferences and safe optional-clear cleanup live in midiPort.ts; selection and active connection are separate, scans never open devices, and switching/closing MIDI is serialized to avoid port races.
- Drum output scales source velocities once by 0.9 and expands contrast 5% about MIDI64 before existing cymbal attenuation; fixed Break hits bypass processing so source data and structural timing stay unchanged.

- Bass release lives in bassRelease.ts: unrelated notes end BASS_RELEASE_GAP ticks before the next onset and DrumEngine releases other-gesture notes before each attack, because the mono bass voice turns any overlap into legato; bassTracks.json durations stay original.
- A splice entering mid-section replays hits within ENTRY_LEAD ticks before the entry beat (deduplicated per drum), matching the offline LEAD cut rule.

- Protocol, reply-matching and report-decoding rules live in src/lib/protocol/AGENTS.md.

- The creation window's document lives in creation.ts as pure functions (drum lanes per step; a FRET track holds one technique per step in rows fn/fv/fm/fu/fa0-5: technique, velocity 22–108, mute bar, arpeggio); the window only renders it, so writers and players never read component state. Guitar parts hold pick/strum patterns (own 2/4 bars) instead of drum-machine sections; tempo and metre are app-wide values passed in by the route, never owned by the draft, so the window, pedals, chord track and guitar cannot disagree.

- Creation timing follows the firmware-verified AerobandStrummer in creationRhythm.ts (pick noise 18 at 80% under strums 0/2, written technique duration of a 32nd (open-string audition ignores it), mute note 10 at 100 released 10 ticks early with techniques inside 5 ticks late, arpeggio 14±3 ms per string); derived notes are computed on output and never stored in a draft.
- Creation generation (creationGenerate.ts) is material first: disc drums with their paired bass moved A→C root, the reference generators copied unmodified into src/lib/muse only for a metre the style has no disc in, and the 206-pattern library (src/data/fretPresets.json) for FRET parts; drum-machine bass always stays in the sustain layer.
- Creation audition (creationPlayer.ts) is MIDI OUT only with zero-based channels (drums 9, bass 10, part 2 open/other 11/12, part 1 effects 14/mute10 on 15, open strings 0–5 or KEY7, part2 open strings on 11 with chord pitches, chord tap on 15 from note 108); it dispatches only due messages, tracks held notes by voice and resolved string even on shared KEY/part2 channels, invalidates delayed attacks on chord/voice clears, halts the vinyl engine on start and never touches serial. Open strings ignore file note-offs; effect/mute/drum/bass notes retain releases. What plays (fixed C/G/C whole audition, single strips) is built in creationAudition.ts; every start and stop releases note 10 on both parts, because a mute left pressed keeps the guitar in its muted tone.
