- Guitar scenes and pedal templates use separate validated offline libraries; scenes never contain FX slots.
- Scene and raw writes share the FX/STORE queue, await ACK plus pacing, stop on error and cancel on disconnect; raw delivery is not hardware confirmation.
- Curve view mode belongs to the scene to preserve edits across panel mounts.
- Normalize pedal controls to one action, force F tempo, and share runtime readouts between both boards.
- Measure DeviceFace fit with clientWidth/clientHeight, not transformed rectangles, because FLIP scales the opening window without changing its layout.
- Tone-slot UUID queries are explicit 0x12/0x1C requests only; never substitute built-in tone names or current preset name for unread slot names.
- Documented notifications (including OP11 BPM and OP12 drum) and acknowledged pedal writes merge into shared guitar state; ACK device REQ_ACK independently of pending GETs, and coalesce tone-change readback outside the initial slot scan so all displays stay synchronized.
- One-click chords use App-captured absolute MIDI notes (strings 1→6), a 14-entry 0x80 table then 0x84; preserve raw unreadable voicings and device key, mirror k/k+7 only in basic mode. Mode switches queue 0x82→0x83→0x81 and advanced edits preserve the other half.
- ProtocolClient consumes only the exact awaited reply; every other device frame goes to onNotify regardless of flags, and notificationPatch decides by OP/CMD, because firmware reports may carry 0x80/0xC0 flags. Unrecognised reports are logged as raw HEX, never silently dropped.

- Accompaniment uses one beat-domain transport with optional channel tracks and due-only note dispatch; keep tempo/section mutations on that clock so future queued MIDI cannot survive a control change.

- Pedal configs carry version 2 for six accompaniment IDs; migrate legacy 0/1/2 to 0/2/3 only once so saved verse/chorus actions do not become toggle controls.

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

- HardwareStatus is read-only from shared guitar settings; decode fixed 32-byte report names separately, preserve live reports over stale GETs and never invent report IDs from SET/GET numbering.

- USB CDC defaults to TEST_PC identity in xmos.ts after the hardware trial; accept TEST_PC and APP destinations with exact OP/CMD/sequence to retain compatible replies and reports.
- Do not schedule USB OP05/CMD09 probes: the owner ruled out heartbeat; keep RX parsing and device REQ_ACK unchanged to isolate identity testing.
- Pedal and editor tone selection send one 0xEB; 0xEC supplies names. Coalesce a tone-only timbre/FX refresh with version guards, never ACC/gain/mute/name scans, to preserve slot bypass without unrelated traffic.

- FretMap decodes documented OP11/CMD03 55-byte snapshots (six nine-byte nibble maps, odd frets low nibble, tap last); replace held state on every report and clear on disconnect, never infer from MIDI or add polling.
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
