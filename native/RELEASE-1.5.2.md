# Aeroband Studio 1.5.2

- EZbass annotations are classified before one linear dynamics mapping: Ghost 1–16, Slap Ghost 17–32, Palm Mute 33–48, Sustain 49–110, Slap/Pop 111–127. All rendered connected gestures use Sustain. Note-index lists retain source order; Damp is not interpreted as a note-index list.
- Rich progression extraction is prepared as an opt-in script option (--estimated-progressions), NOT enabled in this release without owner confirmation. The embedded library retains Single Chord sources. Offline conversion only shifts each estimated harmony span's root into nearest Ax, preserving intervals and source chord qualities. Runtime chord snapping still preserves a connected gesture's anchor-relative intervals; chromatic approaches are intentional, not individually snapped.
- Root inference is explicitly labelled in bassSources.json, with per-span roots, confidence and evidence counts. This database does not provide timed chord labels: these estimates are NOT verified original progressions. Heavily ambiguous progression sources are skipped.
- Upcoming notes anticipate the next chord cell by at most 30 ticks at PPQ480 (1/16 of a quarter-note beat), without changing note-on timing or retuning sounding notes.
- Exact final-beat FILL/OUTRO requests now wait for the following full bar. Two-bar OUTRO retains the remaining first-bar portion plus the entire second bar; it is not shortened. Loop entry resets the shared splice/bass origin, avoiding divergent bar phases, and MIDI/LED epochs stay on that transport.
- The BASS switch now uses the owner's actual locally bundled reference photo with an alpha mask instead of a gradient approximation. It scales with the dock, and its on-state is a reflected depiction, not a second photograph of the hardware.

## Verification boundaries
Transport/unit tests, MIDI browser simulation, offline bundle checks and source-package verification are included in VERIFICATION.txt. Actual sound-source listening and complete Windows/macOS native compilation still require the owner's local system. The package is desktop build source with an embedded offline UI, not a signed installer. No guitar serial protocol changes.

- Alignment follow-up: BASS text, LED, photo switch, ON/OFF and metre share a common vertical centre; the photo has no negative inset offset or implicit max-width shrink. Browser geometry checks cover the centre alignment.
