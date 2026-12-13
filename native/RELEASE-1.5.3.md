# Aeroband Studio 1.5.3

- Bass defaults to zero-based channel 6 (display channel 7); CC0=0, PG82 and CC126=1 use that channel. Other selectable channels remain available.
- Runtime mapping leaves offline Ax normalization unchanged. After root translation and before chord snapping, an anchor below Note36 and every connected group member lift by exactly twelve semitones. Already sounding notes and the fixed Break Note8 are untouched.
- Only drum OUTRO material is reselected, preferring real two-bar sources whose second bar finishes with first-beat kick/crash hits. Second-bar Note44 is removed regardless of velocity; first-bar Note44 and all other sections are preserved. Original microtiming remains intact; the transport still retains the full two-bar timeline.
- Rich unverified chord progressions remain deferred. Technique/dynamics classification, interface alignment and guitar serial protocol are unchanged.

The package includes the rebuilt offline interface, source, JUCE/WebView2 and one-click build scripts. Windows/macOS native compilation and external sound-source listening require local verification; this is not a signed installer.