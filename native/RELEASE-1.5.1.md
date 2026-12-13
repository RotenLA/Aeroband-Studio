# Aeroband Studio 1.5.1

- Smoke-acrylic chord drawer with shortened inset bar lines, compact metre button and a circular-socket, octagonal-nut metal lever. BASS dock stays accessible when the drawer closes; disconnected/manual only.
- Independent MAIN/CHORUS/BRIDGE chord pages, each 4 or 8 bars. Playback follows the actual bass section; drum FILL continues the old bass/chord clock, target loop entry resets it. INTRO/OUTRO have no bass or chord cursor. Resume from Break waits through FILL for the target loop.
- Default bass CH8 (selectable1–16), CC0=0, PG82, CC126=1. Native MIDI validation explicitly accepts this Mono message.
- Break sends fixed Note8 velocity70 on the bass channel, an eighth-note gate, unaffected by chord mapping.
- Default pedal A toggleA, B main, L chorus, R bridge, C break, F tempo. Existing saved user templates remain unchanged.

## Verification boundaries
Automated transport/MIDI tests and browser capture are not a substitute for the owner's sound source. Full Windows/macOS compile and live synthesizer listening remain local checks. No guitar protocol changes.
